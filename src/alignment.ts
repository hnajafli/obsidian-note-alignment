const ALIGNMENTS = ["left", "center", "right", "justify"];
export const PROPERTY = "note-alignment";
export const WIDTH_PROPERTY = "note-width";
export const OPTIONS = [
  { value: "left", label: "Left", icon: "align-left" },
  { value: "center", label: "Center", icon: "align-center" },
  { value: "right", label: "Right", icon: "align-right" },
  { value: "justify", label: "Justify", icon: "align-justify" }
];
export const DEFAULT_SETTINGS = {
  globalEnabled: false,
  defaultAlignment: "left",
  fullWidthByDefault: false
};
export function isAlignment(value) {
  return typeof value === "string" && ALIGNMENTS.includes(value);
}
export function readOverride(frontmatter) {
  if (!frontmatter || typeof frontmatter !== "object") return null;
  const value = frontmatter[PROPERTY];
  return isAlignment(value) ? value : null;
}
export function isNoteWidth(value) {
  return value === "default" || value === "full";
}
export function readWidthOverride(frontmatter) {
  if (!frontmatter || typeof frontmatter !== "object") return null;
  const value = frontmatter[WIDTH_PROPERTY];
  return isNoteWidth(value) ? value : null;
}
export function effectiveWidth(override, settings) {
  return override ?? (settings.fullWidthByDefault ? "full" : "default");
}
export function loadSettings(data) {
  const raw = data && typeof data === "object" ? data : {};
  return {
    globalEnabled: typeof raw.globalEnabled === "boolean" ? raw.globalEnabled : DEFAULT_SETTINGS.globalEnabled,
    defaultAlignment: isAlignment(raw.defaultAlignment) ? raw.defaultAlignment : DEFAULT_SETTINGS.defaultAlignment,
    fullWidthByDefault: typeof raw.fullWidthByDefault === "boolean" ? raw.fullWidthByDefault : DEFAULT_SETTINGS.fullWidthByDefault
  };
}
export function effectiveAlignment(override, settings) {
  return override ?? (settings.globalEnabled ? settings.defaultAlignment : null);
}
export function writeOverride(frontmatter, value, property = PROPERTY) {
  if (value === null) delete frontmatter[property];
  else frontmatter[property] = value;
}
