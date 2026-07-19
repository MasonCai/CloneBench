// UI contract for Primer batch QC warning visibility.
//
// Fixture source/license: project-authored source assertions only (CC0/no
// biological sequence data). The deterministic engine is covered separately by
// primerBatch.test.mjs; this guard prevents its structured warnings from being
// counted but hidden by the dialog again.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("Primer batch QC renders every counted warning with context", async () => {
  const source = await readFile(
    new URL("../../src/pages/Editor/PrimerToolsDialog.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /const primerBatchWarningDetails/);
  assert.match(source, /result\.primers\.flatMap/);
  assert.match(source, /result\.pairs\.flatMap/);
  assert.match(source, /value: warningDetails\.length/);
  assert.match(source, /primerTools\.col\.notes/);
  assert.match(source, /<WarningList warnings=\{warningDetails\} \/>/);
});
