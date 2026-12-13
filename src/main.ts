import { MarkdownView, Menu, Notice, Plugin, PluginSettingTab, Setting, TFile } from "obsidian";
import { PROPERTY, WIDTH_PROPERTY, OPTIONS, DEFAULT_SETTINGS, isAlignment, readOverride, isNoteWidth, readWidthOverride, effectiveWidth, loadSettings, effectiveAlignment, writeOverride } from "./alignment.ts";
import { NativeFullWidth } from "./native-full-width.ts";

const SPECIAL_MENU_TARGET = '.cm-content, .cm-gutters, .metadata-container, .internal-embed, .markdown-embed, a, img, video, audio, button, input, textarea, select, [contenteditable="true"]';
export default class NoteAlignmentPlugin extends Plugin {
  constructor() {
    super(...arguments);
    this.settings = { ...DEFAULT_SETTINGS };
    this.bindings = new Map();
    this.pending = new Map();
    this.pendingWidth = new Map();
    this.writes = new Map();
    this.settingsWrite = Promise.resolve();
    this.menus = new WeakMap();
    this.menuWindows = new Set();
    this.stopped = false;
    this.rememberReadingClick = (event) => {
      this.readingClick = this.getReadingClick(event);
    };
  }
  async onload() {
    this.stopped = false;
    this.settings = loadSettings(await this.loadData());
    this.addSettingTab(new AlignmentSettingTab(this.app, this));
    this.extendReadingMenus();
    this.registerEvent(this.app.workspace.on("editor-menu", (menu, _editor, info) => {
      if (info.file) this.addAlignmentMenu(menu, info.file);
    }));
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
      if (file instanceof TFile && file.extension === "md") this.addAlignmentMenu(menu, file);
    }));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.syncViews()));
    this.registerEvent(this.app.workspace.on("file-open", () => this.syncViews()));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.syncViews()));
    this.registerEvent(this.app.metadataCache.on("changed", (file, _data, cache) => {
      if (this.pending.has(file) && this.pending.get(file) === readOverride(cache.frontmatter)) {
        this.pending.delete(file);
      }
      if (this.pendingWidth.has(file) && this.pendingWidth.get(file) === readWidthOverride(cache.frontmatter)) {
        this.pendingWidth.delete(file);
      }
      this.refreshViews();
    }));
    this.registerEvent(this.app.vault.on("rename", () => this.syncViews()));
    this.registerEvent(this.app.metadataCache.on("resolved", () => this.refreshViews()));
    for (const option of OPTIONS) {
      this.addCommand({
        id: `align-${option.value}`,
        name: `Align this note: ${option.label}`,
        icon: option.icon,
        checkCallback: (checking) => {
          const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
          if (!file) return false;
          if (!checking) void this.setNoteAlignment(file, option.value);
          return true;
        }
      });
    }
    this.addCommand({
      id: "use-global-default",
      name: "Use default alignment for this note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
        if (!file) return false;
        if (!checking) void this.setNoteAlignment(file, null);
        return true;
      }
    });
    this.addCommand({
      id: "toggle-full-width",
      name: "Toggle full width for this note",
      icon: "expand",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
        if (!file) return false;
        if (!checking) void this.toggleFullWidth(file);
        return true;
      }
    });
    this.addCommand({
      id: "use-default-width",
      name: "Use default width for this note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
        if (!file) return false;
        if (!checking) void this.setNoteWidth(file, null);
        return true;
      }
    });
    this.addCommand({
      id: "use-obsidian-width",
      name: "Use Obsidian width for this note",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
        if (!file) return false;
        if (!checking) void this.setNoteWidth(file, "default");
        return true;
      }
    });
    this.app.workspace.onLayoutReady(() => {
      if (!this.stopped) this.syncViews();
    });
  }
  onunload() {
    this.stopped = true;
    this.readingClick = undefined;
    for (const [view, binding] of this.bindings) this.unbindView(view, binding);
    this.bindings.clear();
    this.syncReadingMenuWindows();
    this.pending.clear();
    this.pendingWidth.clear();
  }
  getNoteOverride(file) {
    if (this.pending.has(file)) return this.pending.get(file) ?? null;
    return readOverride(this.app.metadataCache.getFileCache(file)?.frontmatter);
  }
  async setNoteAlignment(file, alignment) {
    if (alignment !== null && !isAlignment(alignment)) return;
    await this.setNoteProperty(file, PROPERTY, alignment, this.pending);
  }
  getNoteWidthOverride(file) {
    if (this.pendingWidth.has(file)) return this.pendingWidth.get(file) ?? null;
    return readWidthOverride(this.app.metadataCache.getFileCache(file)?.frontmatter);
  }
  async setNoteWidth(file, width) {
    if (width !== null && !isNoteWidth(width)) return;
    await this.setNoteProperty(file, WIDTH_PROPERTY, width, this.pendingWidth);
  }
  async toggleFullWidth(file) {
    await this.setNoteProperty(
      file,
      WIDTH_PROPERTY,
      () => effectiveWidth(this.getNoteWidthOverride(file), this.settings) === "full" ? "default" : "full",
      this.pendingWidth
    );
  }
  async setNoteProperty(file, property, requested, pending) {
    const previous = this.writes.get(file) ?? Promise.resolve();
    const task = previous.then(async () => {
      if (this.stopped) return;
      const value = typeof requested === "function" ? requested() : requested;
      const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (value === null && !pending.has(file) && !Object.prototype.hasOwnProperty.call(frontmatter ?? {}, property)) return;
      pending.set(file, value);
      this.refreshViews();
      try {
        await this.app.fileManager.processFrontMatter(file, (frontmatter2) => {
          writeOverride(frontmatter2, value, property);
        });
      } catch (error) {
        pending.delete(file);
        if (!this.stopped) {
          this.refreshViews();
          new Notice("Could not save page layout. Check that the note is writable and its properties are valid.");
        }
        console.error("Note Alignment: could not update note properties.", error);
      }
    });
    this.writes.set(file, task);
    try {
      await task;
    } finally {
      if (this.writes.get(file) === task) this.writes.delete(file);
    }
  }
  async updateSettings(update) {
    this.settings = loadSettings({ ...this.settings, ...update });
    this.refreshViews();
    const snapshot = { ...this.settings };
    this.settingsWrite = this.settingsWrite.then(async () => {
      try {
        await this.saveData(snapshot);
      } catch (error) {
        new Notice("Could not save default settings. Please try again.");
        console.error("Note Alignment: could not save settings.", error);
      }
    });
    await this.settingsWrite;
  }
  syncViews() {
    if (this.stopped) return;
    const openViews = new Set();
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (!(view instanceof MarkdownView)) continue;
      openViews.add(view);
      const previous = this.bindings.get(view);
      const widthScope = (view.containerEl?.contains(view.contentEl)) ? view.containerEl : view.contentEl;
      if ((previous?.element) === view.contentEl && previous.width.scope === widthScope) continue;
      if (previous) this.unbindView(view, previous);
      const binding = {
        element: view.contentEl,
        width: new NativeFullWidth(widthScope, () => this.readNativeLineLength())
      };
      this.bindings.set(view, binding);
    }
    for (const [view, binding] of this.bindings) {
      if (!openViews.has(view)) {
        this.unbindView(view, binding);
        this.bindings.delete(view);
      }
    }
    this.syncReadingMenuWindows();
    this.refreshViews();
  }
  readNativeLineLength() {
    const vault = this.app.vault;
    try {
      const value = vault.getConfig?.("readableLineLength");
      return typeof value === "boolean" ? value : undefined;
    } catch (e) {
      return undefined;
    }
  }
  unbindView(view, binding) {
    if ((this.readingClick?.view) === view) this.readingClick = undefined;
    binding.element.classList.remove("note-alignment-view");
    binding.element.classList.remove("note-alignment-full-width");
    binding.element.removeAttribute("data-note-alignment");
    if (binding.width.setEnabled(false)) view.editor?.refresh();
  }
  refreshViews() {
    if (this.stopped) return;
    for (const [view, binding] of this.bindings) {
      const alignment = view.file ? effectiveAlignment(this.getNoteOverride(view.file), this.settings) : null;
      binding.element.classList.toggle("note-alignment-view", alignment !== null);
      if (alignment) binding.element.setAttribute("data-note-alignment", alignment);
      else binding.element.removeAttribute("data-note-alignment");
      const fullWidth = view.file ? effectiveWidth(this.getNoteWidthOverride(view.file), this.settings) === "full" : false;
      binding.element.classList.toggle("note-alignment-full-width", fullWidth);
      if (binding.width.setEnabled(fullWidth)) view.editor?.refresh();
    }
  }
  syncReadingMenuWindows() {
    const openWindows = new Set();
    for (const { element } of this.bindings.values()) {
      const win = element.ownerDocument.defaultView;
      if (win) openWindows.add(win);
    }
    for (const win of this.menuWindows) {
      if (openWindows.has(win)) continue;
      win.removeEventListener("contextmenu", this.rememberReadingClick, true);
      this.menuWindows.delete(win);
    }
    for (const win of openWindows) {
      if (this.menuWindows.has(win)) continue;
      win.addEventListener("contextmenu", this.rememberReadingClick, true);
      this.menuWindows.add(win);
    }
  }
  getReadingClick(event) {
    if (this.stopped || event.type !== "contextmenu" || (event.target?.nodeType) !== 1) return;
    const element = event.target;
    if (element.closest(SPECIAL_MENU_TARGET)) return;
    const leaf = element.closest(".workspace-leaf-content");
    const readingArea = element.closest(".markdown-reading-view, .markdown-preview-view");
    for (const [view, binding] of this.bindings) {
      if (!binding.element.contains(element) || leaf !== binding.element.closest(".workspace-leaf-content")) continue;
      if (!view.file || view.getMode() !== "preview") continue;
      if (element !== binding.element && !readingArea) continue;
      return { event, view, file: view.file };
    }
    return undefined;
  }
  extendReadingMenus() {
    const plugin = this;
    const { showAtMouseEvent, showAtPosition } = Menu.prototype;
    function withMouseEvent(...args) {
      const [event] = args;
      if ((event?.type) === "contextmenu") {
        plugin.addReadingLayout(this, () => {
          const click = plugin.readingClick;
          return (click?.event) === event ? click : plugin.getReadingClick(event);
        });
      }
      return showAtMouseEvent.apply(this, args);
    }
    function withPosition(...args) {
      const [, doc] = args;
      const click = plugin.readingClick;
      if (click && click.event.eventPhase !== 0 && (!doc || doc === click.view.contentEl.ownerDocument)) {
        plugin.addReadingLayout(this, () => click);
      }
      return showAtPosition.apply(this, args);
    }
    Menu.prototype.showAtMouseEvent = withMouseEvent;
    Menu.prototype.showAtPosition = withPosition;
    this.register(() => {
      if (Menu.prototype.showAtMouseEvent === withMouseEvent) Menu.prototype.showAtMouseEvent = showAtMouseEvent;
      if (Menu.prototype.showAtPosition === withPosition) Menu.prototype.showAtPosition = showAtPosition;
    });
  }
  addReadingLayout(menu, getClick) {
    if (this.stopped) return;
    try {
      const click = getClick();
      if (!click || !this.bindings.has(click.view) || click.view.file !== click.file) return;
      this.addAlignmentMenu(menu, click.file);
    } catch (error) {
      console.error("Note Alignment could not add Page layout to the Reading view menu.", error);
    }
  }
  addAlignmentMenu(menu, file) {
    let files = this.menus.get(menu);
    if (!files) {
      files = new Set();
      this.menus.set(menu, files);
    }
    if (files.has(file.path)) return;
    files.add(file.path);
    menu.addItem((item) => {
      item.setTitle("Page layout").setIcon("layout");
      const submenuItem = item;
      if (typeof submenuItem.setSubmenu === "function") {
        this.populateChoices(submenuItem.setSubmenu(), file);
      } else {
        item.onClick((event) => {
          const choices = new Menu();
          this.populateChoices(choices, file);
          const target = event.target;
          if ("clientX" in event) choices.showAtMouseEvent(event);
          else {
            const rect = target?.getBoundingClientRect();
            choices.showAtPosition({ x: rect?.left ?? 100, y: rect?.bottom ?? 100 }, target?.ownerDocument);
          }
        });
      }
    });
  }
  populateChoices(menu, file) {
    const current = this.getNoteOverride(file);
    for (const option of OPTIONS) {
      menu.addItem((item) => item.setTitle(option.label).setIcon(option.icon).setChecked(current === option.value).onClick(() => {
        void this.setNoteAlignment(file, option.value);
      }));
    }
    menu.addSeparator();
    const global = this.settings.globalEnabled ? OPTIONS.find((option) => option.value === this.settings.defaultAlignment)?.label : "Obsidian / theme";
    menu.addItem((item) => item.setTitle(`Use default alignment (${global})`).setIcon("reset").setChecked(current === null).onClick(() => {
      void this.setNoteAlignment(file, null);
    }));
    menu.addSeparator();
    const widthOverride = this.getNoteWidthOverride(file);
    const fullWidth = effectiveWidth(widthOverride, this.settings) === "full";
    menu.addItem((item) => item.setTitle("Full width").setIcon("expand").setChecked(fullWidth).onClick(() => {
      void this.toggleFullWidth(file);
    }));
    menu.addItem((item) => item.setTitle("Use Obsidian width").setIcon("layout").setChecked(!fullWidth).onClick(() => {
      void this.setNoteWidth(file, "default");
    }));
    const widthDefault = this.settings.fullWidthByDefault ? "Full width" : "Obsidian / theme";
    menu.addItem((item) => item.setTitle(`Use default width (${widthDefault})`).setIcon("reset").setChecked(widthOverride === null).onClick(() => {
      void this.setNoteWidth(file, null);
    }));
  }
}

class AlignmentSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName("Text alignment").setHeading();
    new Setting(containerEl).setName("Enable default alignment").setDesc("Apply the alignment below to notes without their own alignment setting.").addToggle((toggle) => toggle.setValue(this.plugin.settings.globalEnabled).onChange(async (value) => {
      await this.plugin.updateSettings({ globalEnabled: value });
    }));
    new Setting(containerEl).setName("Default text alignment").setDesc("Used when default alignment is enabled. Open notes update immediately.").addDropdown((dropdown) => {
      for (const option of OPTIONS) dropdown.addOption(option.value, option.label);
      dropdown.setValue(this.plugin.settings.defaultAlignment).onChange(async (value) => {
        if (isAlignment(value)) await this.plugin.updateSettings({ defaultAlignment: value });
      });
    });
    new Setting(containerEl).setName("Page width").setHeading();
    new Setting(containerEl).setName("Full width by default").setDesc("Use Obsidian’s native full-width layout for notes without a width choice. Leave this off to choose Full width only on individual notes.").addToggle((toggle) => toggle.setValue(this.plugin.settings.fullWidthByDefault).onChange(async (value) => {
      await this.plugin.updateSettings({ fullWidthByDefault: value });
    }));
    containerEl.createEl("p", {
      text: "Keep Obsidian’s Readable line length ON. Right-click a note and choose Page layout → Full width to use its native wide layout without changing the vault setting. All alignment choices work at either width.",
      cls: "setting-item-description"
    });
    containerEl.createEl("p", {
      text: `For one note, right-click and choose Page layout → Use Obsidian width to bypass the plugin’s default width override. Alignment is preserved. Note choices are saved in “${PROPERTY}” and “${WIDTH_PROPERTY}”.`,
      cls: "setting-item-description"
    });
  }
}
