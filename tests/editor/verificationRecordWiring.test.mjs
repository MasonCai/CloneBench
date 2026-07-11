// T9-D durable verification record UI wiring.
// Fixture source/license: project-authored UI/storage contract (CC0).

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) =>
  readFile(new URL(path, import.meta.url), { encoding: "utf8" });

test("Editor Verify and batch results share one command payload builder", async () => {
  const [editor, results, builder] = await Promise.all([
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/pages/SequencingResults/index.tsx"),
    read("../../src/features/sequencing/verificationRecord.js"),
  ]);
  assert.match(builder, /createVerificationRecordInput/);
  assert.match(editor, /createVerificationRecordInput/);
  assert.match(results, /createVerificationRecordInput/);
  assert.match(editor, /sourceSurface: "editor"/);
  assert.match(results, /sourceSurface: "results_workspace"/);
});

test("Editor binds save to run-time sequence version and shows records in history", async () => {
  const [editor, verifyTab, builder] = await Promise.all([
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/pages/Editor/VerifyTab.tsx"),
    read("../../src/features/sequencing/verificationRecord.js"),
  ]);
  assert.match(editor, /sequenceVersion:[\s\S]*recordRef\.current\.version/);
  assert.match(builder, /expectedSequenceVersion: payload\.sequenceVersion/);
  assert.match(editor, /libraryClient\.createVerificationRecord/);
  assert.match(editor, /libraryClient\.listVerificationRecords/);
  assert.match(editor, /verify\.record\.historyRow/);
  assert.match(editor, /isConflictError\(error\)/);
  assert.match(editor, /libraryClient\.getVerificationRecord/);
  assert.match(editor, /coveredRangesFromVerificationEvidence/);
  assert.match(
    editor,
    /record\.referenceChecksum === documentContext\.checksum/,
  );
  assert.match(
    editor,
    /current\.filter\(\(track\) => track\.group !== "sequencing"\)/,
  );
  assert.match(verifyTab, /verify\.record\.save/);
  assert.match(verifyTab, /savedRecords\.slice\(0, 4\)/);
});

test("verification trust copy is explicit and bilingual", async () => {
  const [english, chinese, verifyTab, results, demo] = await Promise.all([
    read("../../src/lang/en-US/index.js"),
    read("../../src/lang/zh-CN/index.js"),
    read("../../src/pages/Editor/VerifyTab.tsx"),
    read("../../src/pages/SequencingResults/index.tsx"),
    read("../../src/pages/Library/demoLibrary.ts"),
  ]);
  for (const key of [
    "verify.workspace.title",
    "verify.synthetic.notice",
    "verify.record.save",
    "verify.record.saved",
    "verify.record.conflict",
    "verify.record.stale",
    "verify.record.history",
    "verify.record.source.editor",
    "verify.record.source.batch",
    "verify.record.historyRow",
    "verify.record.detail",
    "verify.record.oldVersion",
    "verify.record.activeTracks",
    "verify.record.oldNoTracks",
    "verify.record.invalid",
    "verify.record.inputFiles",
    "verify.record.noRawFiles",
  ]) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(english, new RegExp(`["']${escaped}["']\\s*:`), key);
    assert.match(chinese, new RegExp(`["']${escaped}["']\\s*:`), key);
  }
  assert.match(verifyTab, /verify\.synthetic\.notice/);
  assert.match(results, /verify\.synthetic\.notice/);
  assert.match(
    english,
    /["']sequencingResults\.title["']:\s*["']Batch sequencing results["']/,
  );
  assert.match(
    chinese,
    /["']sequencingResults\.title["']:\s*["']批量测序结果["']/,
  );
  assert.doesNotMatch(demo, /name: "pET-28a\(\+\)"/);
  assert.doesNotMatch(demo, /name: "pcDNA3\.1\(\+\)"/);
  assert.match(demo, /name: "Synthetic expression-vector layout"/);
});
