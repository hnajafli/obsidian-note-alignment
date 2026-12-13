const READABLE_CLASS = "is-readable-line-width";
const READABLE_SELECTOR = `.${READABLE_CLASS}`;
export class NativeFullWidth {
  constructor(scope, readNativePreference) {
    this.scope = scope;
    this.readNativePreference = readNativePreference;
    this.enabled = false;
    this.suppressed = new Set();
  }
  setEnabled(enabled) {
    if (enabled === this.enabled) return false;
    this.enabled = enabled;
    if (!enabled) {
      this.observer?.disconnect();
      this.observer = undefined;
      const restoreReadable = this.readNativePreference() !== false;
      for (const element of this.suppressed) this.restore(element, restoreReadable);
      return true;
    }
    this.suppressWithin(this.scope);
    const Observer = this.scope.ownerDocument.defaultView?.MutationObserver;
    if (Observer) {
      this.observer = new Observer((records) => this.onMutations(records));
      this.observer.observe(this.scope, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["class"]
      });
    }
    return true;
  }
  owns(element) {
    if (!this.scope.contains(element) || element.closest(".internal-embed, .markdown-embed")) return false;
    const leaf = element.closest(".workspace-leaf-content");
    return !leaf || leaf === this.scope || !this.scope.contains(leaf);
  }
  suppress(element) {
    if (!element.classList.contains(READABLE_CLASS) || !this.owns(element)) return;
    this.suppressed.add(element);
    element.classList.remove(READABLE_CLASS);
  }
  suppressWithin(element) {
    if (!this.owns(element)) return;
    this.suppress(element);
    element.querySelectorAll(READABLE_SELECTOR).forEach((target) => this.suppress(target));
  }
  restore(element, restoreReadable) {
    this.suppressed.delete(element);
    if (restoreReadable && !element.classList.contains(READABLE_CLASS)) {
      element.classList.add(READABLE_CLASS);
    }
  }
  onMutations(records) {
    if (!this.enabled) return;
    let removedNodes = false;
    for (const record of records) {
      if (record.type === "attributes") {
        this.suppress(record.target);
      } else {
        removedNodes ||= record.removedNodes.length > 0;
        record.addedNodes.forEach((node) => {
          if (node.nodeType === 1) this.suppressWithin(node);
        });
      }
    }
    if (removedNodes) {
      const detached = [...this.suppressed].filter((element) => !this.owns(element));
      if (detached.length) {
        const restoreReadable = this.readNativePreference() !== false;
        for (const element of detached) this.restore(element, restoreReadable);
      }
    }
  }
}
