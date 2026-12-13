import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const { version } = JSON.parse(await readFile("manifest.json", "utf8"));
await build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian"],
  format: "cjs",
  target: "es2019",
  banner: { js: '/* Note Alignment v' + version + ' | MIT License */\n"use strict";' },
  outfile: "main.js",
});
