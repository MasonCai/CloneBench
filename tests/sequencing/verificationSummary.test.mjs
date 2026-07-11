// Golden tests for verificationSummary.js.
//
// Fixture source/license: all references, reads, and verdict objects are
// synthetic hand-written examples for this file (CC0/no third-party sequence
// content). No REBASE-derived data, pLannotate output, SnapGene private content,
// Apple font, or external database content is bundled.
//
// Expected values are hand-derived from the documented summary model:
// - coverage increments each reference position spanned by an aligned read;
// - circular reads wrap by modulo reference length;
// - ranges are 0-based half-open [start, end);
// - variant table entries are normalized, labelled, and sorted but not
//   biologically re-called by this summarizer.
//
// Boundary coverage: PASS full coverage, incomplete coverage, unaligned reads,
// SNV/insertion/deletion variant rows, circular origin crossing, variant
// sorting, empty/invalid inputs, and aligned reads whose coordinates fall
// outside the reference.
import assert from "node:assert/strict";
import { test } from "node:test";

import { summarizeVerification } from "../../src/features/sequencing/verificationSummary.js";

const REF = "AAAACCCCGGGG";

test("summarizes full-coverage PASS verdict", () => {
  const summary = summarizeVerification(
    {
      verdict: "PASS",
      reads: [
        {
          id: "full",
          aligned: true,
          identity: 1,
          refStart: 0,
          refEnd: REF.length,
          strand: 1,
          crossesOrigin: false,
          variants: [],
        },
      ],
      variants: [],
      evidence: { circular: true },
    },
    REF,
  );

  assert.equal(summary.ok, true, summary.reason);
  assert.deepEqual(summary.coverageByPosition, Array(REF.length).fill(1));
  assert.deepEqual(summary.coveredRanges, [{ start: 0, end: 12 }]);
  assert.deepEqual(summary.uncoveredRanges, []);
  assert.deepEqual(summary.variantTable, []);
  assert.deepEqual(summary.summary, {
    referenceLength: 12,
    totalReads: 1,
    alignedReads: 1,
    unalignedReads: [],
    coveredBases: 12,
    coverage: 1,
    coveragePercent: 100,
    minDepth: 1,
    maxDepth: 1,
    meanDepth: 1,
    variantCount: 0,
    variantsByType: { snv: 0, insertion: 0, deletion: 0 },
    failReasons: [],
  });
  assert.deepEqual(summary.readSummaries[0], {
    id: "full",
    aligned: true,
    identity: 1,
    refStart: 0,
    refEnd: 12,
    strand: 1,
    crossesOrigin: false,
    coveredBases: 12,
    variantCount: 0,
    status: "clean",
  });
});

test("reports incomplete coverage and unaligned reads", () => {
  const summary = summarizeVerification(
    {
      verdict: "PASS_WITH_WARNINGS",
      reads: [
        {
          id: "left-half",
          aligned: true,
          identity: 1,
          refStart: 0,
          refEnd: 6,
          strand: 1,
          variants: [],
        },
        { id: "offtarget", aligned: false, identity: 0, variants: [] },
      ],
      evidence: { circular: true },
    },
    REF,
  );

  assert.equal(summary.ok, true, summary.reason);
  assert.deepEqual(
    summary.coverageByPosition,
    [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0],
  );
  assert.deepEqual(summary.coveredRanges, [{ start: 0, end: 6 }]);
  assert.deepEqual(summary.uncoveredRanges, [{ start: 6, end: 12 }]);
  assert.equal(summary.summary.coverage, 0.5);
  assert.deepEqual(summary.summary.unalignedReads, ["offtarget"]);
  assert.deepEqual(summary.summary.failReasons, [
    "unaligned_reads",
    "incomplete_coverage",
  ]);
  assert.deepEqual(
    summary.readSummaries.map((read) => [
      read.id,
      read.status,
      read.coveredBases,
    ]),
    [
      ["left-half", "clean", 6],
      ["offtarget", "unaligned", 0],
    ],
  );
});

test("builds sorted variant table for SNV, insertion, and deletion rows", () => {
  const summary = summarizeVerification(
    {
      verdict: "FAIL",
      reads: [
        {
          id: "mut",
          aligned: true,
          identity: 0.85,
          refStart: 0,
          refEnd: 12,
          strand: 1,
          variants: [
            { type: "deletion", refPos: 8, bases: "GG" },
            { type: "snv", refPos: 2, ref: "A", read: "T" },
            { type: "insertion", refPos: 4, bases: "TT" },
          ],
        },
      ],
      evidence: { circular: true },
    },
    REF,
  );

  assert.equal(summary.ok, true, summary.reason);
  assert.deepEqual(summary.summary.variantsByType, {
    snv: 1,
    insertion: 1,
    deletion: 1,
  });
  assert.deepEqual(summary.variantTable, [
    {
      readId: "mut",
      type: "snv",
      refPos: 2,
      ref: "A",
      read: "T",
      bases: undefined,
      length: 1,
      label: "A>T",
    },
    {
      readId: "mut",
      type: "insertion",
      refPos: 4,
      ref: undefined,
      read: undefined,
      bases: "TT",
      length: 2,
      label: "+TT",
    },
    {
      readId: "mut",
      type: "deletion",
      refPos: 8,
      ref: undefined,
      read: undefined,
      bases: "GG",
      length: 2,
      label: "-GG",
    },
  ]);
  assert.equal(summary.readSummaries[0].variantCount, 3);
  assert.equal(summary.readSummaries[0].status, "variant");
  assert.deepEqual(summary.summary.failReasons, ["variants_detected"]);
});

test("folds circular origin-crossing coverage onto the linear frame", () => {
  const summary = summarizeVerification(
    {
      verdict: "PASS_WITH_WARNINGS",
      reads: [
        {
          id: "wrap",
          aligned: true,
          identity: 1,
          refStart: 9,
          refEnd: 15,
          strand: 1,
          crossesOrigin: true,
          variants: [],
        },
      ],
      evidence: { circular: true },
    },
    REF,
  );

  assert.equal(summary.ok, true, summary.reason);
  assert.deepEqual(
    summary.coverageByPosition,
    [1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1],
  );
  assert.deepEqual(summary.coveredRanges, [
    { start: 0, end: 3 },
    { start: 9, end: 12 },
  ]);
  assert.deepEqual(summary.uncoveredRanges, [{ start: 3, end: 9 }]);
  assert.equal(summary.readSummaries[0].coveredBases, 6);
  assert.equal(summary.readSummaries[0].crossesOrigin, true);
});

test("linear mode ignores out-of-range coordinates and warns", () => {
  const summary = summarizeVerification(
    {
      verdict: "PASS_WITH_WARNINGS",
      reads: [
        {
          id: "bad-coords",
          aligned: true,
          identity: 1,
          refStart: 20,
          refEnd: 24,
          variants: [],
        },
      ],
      evidence: { circular: false },
    },
    REF,
    { circular: false },
  );

  assert.equal(summary.ok, true, summary.reason);
  assert.deepEqual(summary.coverageByPosition, Array(REF.length).fill(0));
  assert.deepEqual(summary.warnings, [
    "bad-coords: aligned read has no in-range covered bases",
  ]);
  assert.deepEqual(summary.summary.failReasons, ["incomplete_coverage"]);
});

test("invalid input returns explicit reasons", () => {
  assert.match(
    summarizeVerification(null, REF).reason,
    /requires a sequencing verdict/,
  );
  assert.match(
    summarizeVerification({ reads: [] }, null).reason,
    /requires a reference sequence/,
  );
  assert.match(summarizeVerification({ reads: [] }, "").reason, /empty/);
});
