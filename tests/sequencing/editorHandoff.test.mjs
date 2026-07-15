// Session handoff contract; project-authored synthetic metadata only (CC0).

import assert from "node:assert/strict";
import test from "node:test";

import {
  clearSequencingEditorHandoffs,
  consumeSequencingEditorHandoff,
  peekSequencingEditorHandoff,
  singleReadResultForEditor,
  stageSequencingEditorHandoff,
} from "../../src/features/sequencing/editorHandoff.js";

const payload = () => ({
  inputFiles: [
    { bytes: 1200, content: "must-not-cross", name: "read.ab1", role: "raw" },
  ],
  referenceChecksum: "sha256:design",
  referenceCircular: true,
  referenceSequence: "ACGTACGT",
  result: { evidence: { referenceLength: 8 }, reads: [], variants: [] },
  sequenceId: "design-1",
  sequenceVersion: 3,
  source: {
    artifactId: "artifact-1",
    fileName: "read.ab1",
    privateSequence: "must-not-cross",
    returnPath: "/tasks?taskId=task-1",
    sampleId: "sample-1",
    sampleName: "A01",
    taskId: "task-1",
  },
});

test("sequencing handoff is one-shot and scoped to the exact design", () => {
  clearSequencingEditorHandoffs();
  const token = stageSequencingEditorHandoff(payload());
  assert.equal(peekSequencingEditorHandoff(token, "other-design"), null);
  assert.equal(
    peekSequencingEditorHandoff(token, "design-1")?.referenceSequence,
    "ACGTACGT",
  );
  assert.equal(
    consumeSequencingEditorHandoff(token, "design-1")?.sequenceVersion,
    3,
  );
  assert.equal(consumeSequencingEditorHandoff(token, "design-1"), null);
});

test("handoff keeps sanitized metadata instead of raw file content", () => {
  clearSequencingEditorHandoffs();
  const token = stageSequencingEditorHandoff(payload());
  const handoff = consumeSequencingEditorHandoff(token, "design-1");
  assert.deepEqual(handoff?.inputFiles, [
    { bytes: 1200, name: "read.ab1", role: "read" },
  ]);
  assert.equal("content" in handoff.inputFiles[0], false);
  assert.deepEqual(handoff.source, {
    artifactId: "artifact-1",
    fileName: "read.ab1",
    returnPath: "/tasks?taskId=task-1",
    sampleId: "sample-1",
    sampleName: "A01",
    taskId: "task-1",
  });
  assert.equal("privateSequence" in handoff.source, false);
});

test("handoff rejects non-task return routes from source metadata", () => {
  clearSequencingEditorHandoffs();
  const token = stageSequencingEditorHandoff({
    ...payload(),
    source: { returnPath: "/taskspoof?taskId=task-1", taskId: "task-1" },
  });
  assert.equal(consumeSequencingEditorHandoff(token, "design-1")?.source, null);
});

test("handoff rejects an unversioned or sequence-less reference", () => {
  assert.throws(
    () => stageSequencingEditorHandoff({ ...payload(), sequenceVersion: 0 }),
    /sequenceVersion/,
  );
  assert.throws(
    () => stageSequencingEditorHandoff({ ...payload(), referenceSequence: "" }),
    /referenceSequence/,
  );
});

test("editor projection contains exactly the selected aligned sequence", () => {
  const result = {
    evidence: {
      alignedReads: 2,
      circular: true,
      coverage: 0.75,
      referenceLength: 20,
      totalReads: 2,
      unalignedReads: [],
      variantCount: 1,
      variantsByType: { deletion: 0, insertion: 0, snv: 1 },
    },
    importReport: {
      anyLossy: false,
      blocked: false,
      reads: [
        { id: "clean", lossy: false },
        { id: "variant", lossy: true },
      ],
      reference: { ok: true },
    },
    reads: [
      {
        aligned: true,
        id: "clean",
        refEnd: 10,
        refStart: 0,
        variants: [],
      },
      {
        aligned: true,
        id: "variant",
        refEnd: 18,
        refStart: 8,
        variants: [{ read: "A", ref: "G", refPos: 12, type: "snv" }],
      },
    ],
    variants: [{ readId: "variant", refPos: 12, type: "snv" }],
    verdict: "FAIL",
  };
  const projected = singleReadResultForEditor(result, 1);
  assert.equal(projected.reads.length, 1);
  assert.equal(projected.reads[0].id, "variant");
  assert.equal(projected.evidence.totalReads, 1);
  assert.equal(projected.evidence.coverage, 0.5);
  assert.equal(projected.evidence.variantCount, 1);
  assert.equal(projected.variants[0].readId, "variant");
  assert.equal(projected.importReport.reads[0].lossy, true);
  assert.equal(projected.verdict, "FAIL");
});

test("unaligned reads cannot be projected into the editor", () => {
  const result = {
    evidence: { referenceLength: 20 },
    importReport: { reads: [] },
    reads: [{ aligned: false, id: "off-target", variants: [] }],
  };
  assert.throws(() => singleReadResultForEditor(result, 0), /aligned sequence/);
});
