import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("release bundles use asset URLs relative to the Tauri app protocol", async () => {
  const vite = await read("../../vite.config.js");

  assert.match(vite, /base:\s*["']\.\/["']/);
});
