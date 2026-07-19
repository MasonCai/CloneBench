// Golden tests for the verification record payload builder.
//
// Fixtures are synthetic and hand-derivable. The important storage boundary is
// privacy: durable records keep summary evidence and file metadata, not raw
// private sequence strings, quality arrays, or gapped alignment strings.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildVerificationEvidence,
  coveredRangesFromVerificationEvidence,
  createVerificationRecordInput,
  createVerificationRecordPayload,
  normalizeInputFileMetadata,
  VERIFICATION_RECORD_SOURCE_SURFACE,
  VERIFICATION_RECORD_VERDICT,
} from "../../src/features/sequencing/verificationRecord.js";
import { verifyFromParsedFiles } from "../../src/features/sequencing/verifyFromParsedFiles.js";
import { verifySequencing } from "../../src/features/sequencing/verifySequencing.js";

const REF = "TGCAGTACCGTTAGCATGGCCAATTGGACCTAGCGTAATCGGATCCAA"; // 48 bp
const CREATED_AT = "2026-06-28T00:00:00.000Z";
const REF_SHA = "sha256:synthetic-reference";

const parsed = (overrides = {}) => ({
  name: "synthetic",
  sequence: "",
  circular: true,
  features: [],
  messages: [],
  success: true,
  ...overrides,
});

test("Editor and batch surfaces serialize the same durable command shape", () => {
  const result = verifySequencing(REF, REF, { circular: true });
  const common = {
    sequenceId: "seq-shared",
    sequenceVersion: 3,
    referenceName: "pShared",
    referenceChecksum: REF_SHA,
    result,
    inputFiles: [{ role: "read", name: "shared.ab1", bytes: 1200 }],
    createdAt: CREATED_AT,
  };
  const editor = createVerificationRecordInput({
    ...common,
    sourceSurface: VERIFICATION_RECORD_SOURCE_SURFACE.EDITOR,
  });
  const batch = createVerificationRecordInput({
    ...common,
    sourceSurface: VERIFICATION_RECORD_SOURCE_SURFACE.RESULTS_WORKSPACE,
  });
  assert.deepEqual(
    { ...editor, sourceSurface: "shared" },
    { ...batch, sourceSurface: "shared" },
  );
  assert.equal(editor.expectedSequenceVersion, 3);
  assert.equal(JSON.parse(editor.evidenceJson).engine, "verifySequencing");
  assert.equal(JSON.parse(editor.inputFilesJson)[0].name, "shared.ab1");
});

test("creates a PASS payload tied to the exact sequence version", () => {
  const result = verifySequencing(REF, REF, { circular: true });

  const payload = createVerificationRecordPayload({
    sequenceId: "seq-local-1",
    sequenceVersion: 7,
    sourceSurface: VERIFICATION_RECORD_SOURCE_SURFACE.EDITOR,
    referenceName: "pSynthetic",
    referenceChecksum: REF_SHA,
    result,
    inputFiles: [
      {
        role: "read",
        name: "sanger-1.ab1",
        size: 38192,
        sha256: "sha256:read-1",
      },
    ],
    createdAt: CREATED_AT,
  });

  assert.equal(payload.sequenceId, "seq-local-1");
  assert.equal(payload.sequenceVersion, 7);
  assert.equal(payload.sourceSurface, "editor");
  assert.equal(payload.referenceChecksum, REF_SHA);
  assert.equal(payload.verdict, VERIFICATION_RECORD_VERDICT.PASS);
  assert.equal(payload.referenceLength, REF.length);
  assert.equal(payload.referenceCircular, true);
  assert.equal(payload.coverage, 1);
  assert.equal(payload.totalReads, 1);
  assert.equal(payload.alignedReads, 1);
  assert.equal(payload.variantCount, 0);
  assert.deepEqual(payload.inputFiles, [
    {
      role: "read",
      name: "sanger-1.ab1",
      bytes: 38192,
      sha256: "sha256:read-1",
    },
  ]);
});

test("FAIL evidence keeps variant facts but strips raw alignment data", () => {
  const read = REF.slice(0, 24);
  const mutant =
    read.slice(0, 10) + (read[10] === "A" ? "C" : "A") + read.slice(11);
  const result = verifySequencing(REF, [{ id: "snv-read", sequence: mutant }], {
    circular: true,
  });

  assert.equal(result.reads[0].alignedRef.length > 0, true);
  assert.equal(result.reads[0].alignedRead.length > 0, true);

  const evidence = buildVerificationEvidence(result);
  assert.equal(evidence.variantCount, 1);
  assert.deepEqual(evidence.variants, [
    {
      type: "snv",
      refPos: result.variants[0].refPos,
      ref: result.variants[0].ref,
      read: result.variants[0].read,
      readId: "snv-read",
    },
  ]);
  assert.equal("sequence" in evidence.reads[0], false);
  assert.equal("quality" in evidence.reads[0], false);
  assert.equal("alignedRef" in evidence.reads[0], false);
  assert.equal("alignedRead" in evidence.reads[0], false);
});

test("Sanger trim evidence keeps audit parameters but strips extra data", () => {
  const result = verifySequencing(REF, REF.slice(4, 44), { circular: true });
  result.analysisParameters = {
    method: "sanger",
    sangerTrims: [
      {
        readId: "trace-1",
        policyVersion: "clonebench-sanger-trim-v1",
        selectionSource: "user",
        coordinateConvention: "zero-based-half-open",
        range: { start: 4, end: 44, length: 40 },
        sourceBaseCount: 48,
        retainedBaseCount: 40,
        minimumRetainedBases: 20,
        baseCallsChanged: false,
        rawQuality: [30, 31, 32],
      },
    ],
  };

  const evidence = buildVerificationEvidence(result);
  assert.equal(evidence.analysisParameters.method, "sanger");
  assert.deepEqual(evidence.analysisParameters.sangerTrims, [
    {
      readId: "trace-1",
      policyVersion: "clonebench-sanger-trim-v1",
      selectionSource: "user",
      coordinateConvention: "zero-based-half-open",
      range: { start: 4, end: 44, length: 40 },
      sourceBaseCount: 48,
      retainedBaseCount: 40,
      minimumRetainedBases: 20,
      baseCallsChanged: false,
    },
  ]);
  assert.equal(
    "rawQuality" in evidence.analysisParameters.sangerTrims[0],
    false,
  );

  result.analysisParameters.sangerTrims[0].baseCallsChanged = true;
  assert.throws(() => buildVerificationEvidence(result), /preserve base calls/);
});

test("verification evidence keeps only an explicit supported sequencing method", () => {
  const result = verifySequencing(REF, REF, { circular: true });
  result.analysisParameters = { method: "long_read" };
  assert.deepEqual(buildVerificationEvidence(result).analysisParameters, {
    method: "long_read",
  });

  result.analysisParameters.method = "guessed-platform";
  assert.throws(
    () => buildVerificationEvidence(result),
    /unsupported sequencing method/,
  );
});

test("blocked import becomes a BLOCKED record with warnings preserved", () => {
  const result = verifyFromParsedFiles(
    parsed({ name: "empty-reference", sequence: "" }),
    [parsed({ name: "read-1", sequence: REF })],
    { circular: true },
  );

  const payload = createVerificationRecordPayload({
    sequenceId: "seq-local-2",
    sequenceVersion: 1,
    sourceSurface: VERIFICATION_RECORD_SOURCE_SURFACE.RESULTS_WORKSPACE,
    referenceName: "empty-reference",
    referenceChecksum: "sha256:empty-reference",
    result,
    createdAt: CREATED_AT,
  });

  assert.equal(payload.sourceSurface, "results_workspace");
  assert.equal(payload.verdict, VERIFICATION_RECORD_VERDICT.BLOCKED);
  assert.equal(payload.importReport.blocked, true);
  assert.equal(payload.importReport.reference.ok, false);
  assert.ok(
    payload.importReport.reference.blockingErrors.some((message) =>
      /empty/i.test(message),
    ),
  );
  assert.deepEqual(payload.evidence.unalignedReads, ["read-1"]);
});

test("input file metadata strips raw sequence, content, and binary handles", () => {
  const metadata = normalizeInputFileMetadata([
    {
      role: "read",
      fileName: "nanopore.fastq",
      bytes: 1234,
      checksum: "sha256:nanopore-fastq",
      content: "@read\nACGT\n+\n!!!!",
      sequence: REF,
      raw: new Uint8Array([1, 2, 3]),
      arrayBuffer: () => new ArrayBuffer(4),
      text: () => "@read\nACGT",
    },
  ]);

  assert.deepEqual(metadata, [
    {
      role: "read",
      name: "nanopore.fastq",
      bytes: 1234,
      sha256: "sha256:nanopore-fastq",
    },
  ]);
  assert.equal("content" in metadata[0], false);
  assert.equal("sequence" in metadata[0], false);
  assert.equal("raw" in metadata[0], false);
  assert.equal("arrayBuffer" in metadata[0], false);
  assert.equal("text" in metadata[0], false);
});

test("invalid record identity or source surface is rejected", () => {
  const result = verifySequencing(REF, REF, { circular: true });

  assert.throws(
    () =>
      createVerificationRecordPayload({
        sequenceId: "",
        sequenceVersion: 1,
        sourceSurface: VERIFICATION_RECORD_SOURCE_SURFACE.EDITOR,
        referenceName: "pSynthetic",
        referenceChecksum: REF_SHA,
        result,
      }),
    /sequenceId/,
  );

  assert.throws(
    () =>
      createVerificationRecordPayload({
        sequenceId: "seq-local-1",
        sequenceVersion: 0,
        sourceSurface: VERIFICATION_RECORD_SOURCE_SURFACE.EDITOR,
        referenceName: "pSynthetic",
        referenceChecksum: REF_SHA,
        result,
      }),
    /sequenceVersion/,
  );

  assert.throws(
    () =>
      createVerificationRecordPayload({
        sequenceId: "seq-local-1",
        sequenceVersion: 1,
        sourceSurface: "mixed_editor_and_results",
        referenceName: "pSynthetic",
        referenceChecksum: REF_SHA,
        result,
      }),
    /source surface/,
  );
});

test("saved read summaries rebuild deterministic coverage ranges without raw alignments", () => {
  assert.deepEqual(
    coveredRangesFromVerificationEvidence({
      circular: false,
      referenceLength: 20,
      reads: [
        { aligned: true, refStart: 2, refEnd: 8 },
        { aligned: false, refStart: 0, refEnd: 19 },
      ],
    }),
    [{ start: 2, end: 7 }],
  );
  assert.deepEqual(
    coveredRangesFromVerificationEvidence({
      circular: false,
      referenceLength: 20,
      reads: [
        { aligned: true, refStart: 2, refEnd: 8 },
        { aligned: true, refStart: 8, refEnd: 12 },
      ],
    }),
    [{ start: 2, end: 11 }],
  );
  assert.deepEqual(
    coveredRangesFromVerificationEvidence({
      circular: true,
      referenceLength: 20,
      reads: [{ aligned: true, crossesOrigin: true, refStart: 17, refEnd: 23 }],
    }),
    [
      { start: 0, end: 2 },
      { start: 17, end: 19 },
    ],
  );
  assert.deepEqual(
    coveredRangesFromVerificationEvidence({
      circular: true,
      referenceLength: 20,
      reads: [{ aligned: true, crossesOrigin: true, refStart: 17, refEnd: 3 }],
    }),
    [
      { start: 0, end: 2 },
      { start: 17, end: 19 },
    ],
  );
  assert.deepEqual(
    coveredRangesFromVerificationEvidence({
      circular: true,
      referenceLength: 20,
      reads: [{ aligned: true, refStart: 7, refEnd: 27 }],
    }),
    [{ start: 0, end: 19 }],
  );
});
