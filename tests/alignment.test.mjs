import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_SETTINGS, WIDTH_PROPERTY, effectiveAlignment, effectiveWidth,
  loadSettings, readOverride, readWidthOverride, writeOverride
} from "../src/alignment.ts";
import { NativeFullWidth } from "../src/native-full-width.ts";

test("a note can override alignment and width independently", () => {
  const settings = loadSettings({ globalEnabled: true, defaultAlignment: "center", fullWidthByDefault: true });
  const data = { tags: ["work"] };
  assert.equal(effectiveAlignment(readOverride(data), settings), "center");
  assert.equal(effectiveWidth(readWidthOverride(data), settings), "full");
  writeOverride(data, "justify");
  writeOverride(data, "default", WIDTH_PROPERTY);
  assert.equal(effectiveAlignment(readOverride(data), settings), "justify");
  assert.equal(effectiveWidth(readWidthOverride(data), settings), "default");
  writeOverride(data, null);
  assert.equal(readWidthOverride(data), "default");
  writeOverride(data, null, WIDTH_PROPERTY);
  assert.deepEqual(data, { tags: ["work"] });
});

test("invalid property values fall back to the current settings", () => {
  const bad = { "note-alignment": "sideways", "note-width": 20 };
  assert.deepEqual(loadSettings({ defaultAlignment: 42, globalEnabled: "true" }), DEFAULT_SETTINGS);
  assert.equal(effectiveAlignment(readOverride(bad), DEFAULT_SETTINGS), null);
  assert.equal(effectiveWidth(readWidthOverride(bad), DEFAULT_SETTINGS), "default");
  assert.equal(effectiveAlignment("right", DEFAULT_SETTINGS), "right");
});

test("turning full width off restores the current readable line length preference", () => {
  const classes = new Set(["is-readable-line-width"]);
  const scope = {
    contains: node => node === scope, closest: () => null, querySelectorAll: () => [],
    ownerDocument: { defaultView: null },
    classList: { contains: v => classes.has(v), add: v => classes.add(v), remove: v => classes.delete(v) },
  };
  let readable = true;
  const width = new NativeFullWidth(scope, () => readable);
  assert.equal(width.setEnabled(true), true);
  assert.equal(width.setEnabled(true), false);
  assert.equal(classes.size, 0);
  width.setEnabled(false);
  assert.ok(classes.has("is-readable-line-width"));
  width.setEnabled(true);
  readable = false;
  width.setEnabled(false);
  assert.equal(classes.size, 0);
});
