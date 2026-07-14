import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const sourcePath = new URL(
  "../../src/pages/Library/BatchImportDialog.tsx",
  import.meta.url,
);

test("batch import dialog wires preflight, conflict policy, and sequential persistence", async () => {
  const source = await readFile(sourcePath, "utf8");

  assert.match(source, /runPreflight\(files\)/);
  assert.match(source, /buildImportPlan\(preflight\.records/);
  assert.match(source, /DUPLICATE_NAME_STRATEGIES\.KEEP_BOTH/);
  assert.match(source, /DUPLICATE_NAME_STRATEGIES\.SKIP/);
  assert.match(
    source,
    /for \(const \[index, entry\] of pendingEntries\.entries\(\)\)/,
  );
  assert.match(source, /await libraryClient\.create\(/);
  assert.match(source, /sequenceDataJson: JSON\.stringify\(parsedSequence\)/);
  assert.match(source, /folderId,/);
  assert.match(source, /tags,/);
});

test("batch import dialog guards repeat submission and retains partial failures", async () => {
  const source = await readFile(sourcePath, "utf8");

  assert.match(source, /importingRef\.current/);
  assert.match(source, /!successfulSet\.has\(entry\.id\)/);
  assert.match(source, /setImportErrors\(nextErrors\)/);
  assert.match(source, /Object\.keys\(importErrors\)\.length > 0/);
  assert.match(source, /await onImported\(createdInSourceOrder\)/);
  assert.doesNotMatch(source, /console\.(?:log|debug|info|warn|error)/);
});

test("Library accepts multi-file picker and HTML5 file drops in the desktop webview", async () => {
  const [librarySource, configText] = await Promise.all([
    readFile(
      new URL("../../src/pages/Library/index.tsx", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../../src-tauri/tauri.conf.json", import.meta.url),
      "utf8",
    ),
  ]);
  const config = JSON.parse(configText);

  assert.match(librarySource, /type="file"/);
  assert.match(librarySource, /multiple/);
  assert.match(librarySource, /accept="[^"]*\.gp[^"]*\.txt/);
  assert.match(librarySource, /onDrop=\{dropImportFiles\}/);
  assert.match(librarySource, /Array\.from\(event\.dataTransfer\.files\)/);
  assert.match(librarySource, /<BatchImportDialog/);
  assert.equal(config.app.windows[0].dragDropEnabled, false);
});
