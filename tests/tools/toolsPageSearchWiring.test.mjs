// Tools page global-search UI contract.
// Fixture source/license: project-authored UI source (CC0; no sequence data).

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("typing a search query reveals matches outside the previously selected category", async () => {
  const source = await readFile(
    new URL("../../src/pages/Tools/index.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /const nextQuery = event\.currentTarget\.value/);
  assert.match(source, /setQuery\(nextQuery\)/);
  assert.match(source, /if \(nextQuery\.trim\(\)\) setActiveSection\("all"\)/);
});
