// Sequencing/editor routing contract; project-authored source assertions (CC0).

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) =>
  readFile(new URL(path, import.meta.url), { encoding: "utf8" });

test("legacy verification links enter the sequencing workspace", async () => {
  const router = await read("../../src/router/index.tsx");
  assert.match(
    router,
    /<Redirect exact from="\/verify" to="\/sequencing-results" \/>/,
  );
});

test("results workspace projects one selected sequence through a private handoff", async () => {
  const [results, editor, handoff] = await Promise.all([
    read("../../src/pages/SequencingResults/index.tsx"),
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/features/sequencing/editorHandoff.js"),
  ]);
  assert.match(results, /singleReadResultForEditor\(result, readIndex\)/);
  assert.match(results, /stageSequencingEditorHandoff/);
  assert.match(editor, /consumeSequencingEditorHandoff/);
  assert.match(editor, /sequencingToAlignmentTracks/);
  assert.doesNotMatch(
    handoff,
    /(localStorage|sessionStorage)\.(setItem|getItem)/,
  );
});
