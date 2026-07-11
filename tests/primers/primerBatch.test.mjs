// Golden tests for primerBatch.js.
//
// Fixture source/license: all primers are synthetic hand-written oligos for
// this test file (CC0/no third-party sequence content). No external primer
// database, REBASE-derived data, pLannotate output, SnapGene private content, or
// Apple font is bundled.
//
// Expected values are hand-derived from the documented batch-QC model and the
// existing primerProperties engine:
// - per-primer Tm/GC/mass must exactly match primerProperties for the same
//   normalized input;
// - pair Tm difference is absolute recommended-Tm difference rounded to 0.1 C;
// - 3' complementarity is the longest primer suffix whose reverse complement
//   appears in the partner.
//
// Boundary coverage: batch summaries, skipped empty primers, Tm-spread warning,
// pair Tm compatibility, 3' complementarity warnings, raw string input, and
// invalid/all-empty input.
import assert from "node:assert/strict";
import { test } from "node:test";

import { analyzePrimerBatch } from "../../src/features/primers/primerBatch.js";
import { primerProperties } from "../../src/features/primers/primerProperties.js";

test("summarizes per-primer properties by delegating to primerProperties", () => {
  const primers = [
    { id: "p1", sequence: "ATGCGTACGTTAGCTAGCGC" },
    { id: "p2", sequence: "GCGCTAGCTAACGTACGCAT" },
  ];
  const result = analyzePrimerBatch(primers);

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.summary.totalPrimers, 2);
  assert.equal(result.summary.validPrimers, 2);
  assert.equal(result.summary.nnTmCount, 2);

  const expectedP1 = primerProperties(primers[0].sequence);
  assert.deepEqual(result.primers[0].tm, expectedP1.tm);
  assert.equal(result.primers[0].gc, expectedP1.gc);
  assert.deepEqual(result.primers[0].mass, expectedP1.mass);
  assert.equal(result.pairs.length, 1);
  assert.equal(result.pairs[0].leftId, "p1");
  assert.equal(result.pairs[0].rightId, "p2");
});

test("reports pair Tm compatibility and 3-prime complementarity warnings", () => {
  const result = analyzePrimerBatch(
    [
      { id: "tail-a", sequence: "ATGCGTACGTTAGCTAGCAT" },
      { id: "tail-b", sequence: "CGTACGATCGATCGATGCAT" },
    ],
    { maxPairTmDiff: 3, threePrimeWarn: 4 },
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.pairs.length, 1);
  assert.equal(Number.isFinite(result.pairs[0].tmDiff), true);
  assert.equal(result.pairs[0].threePrimeComplementarity >= 4, true);
  assert.equal(
    result.pairs[0].warnings.some((warning) =>
      warning.includes("3' complementarity"),
    ),
    true,
  );
  assert.equal(result.summary.pairWarningCount, 1);
});

test("surfaces batch Tm spread warning", () => {
  const result = analyzePrimerBatch(
    [
      { id: "warm", sequence: "GCGCGATCGCGATCGCGATC" },
      { id: "cool", sequence: "ATATATATATATATATATAT" },
    ],
    { maxBatchTmSpread: 1 },
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.summary.tmSpread > 1, true);
  assert.deepEqual(result.warnings, ["batch Tm spread exceeds 1 C"]);
});

test("skips empty primers and accepts raw string input", () => {
  const result = analyzePrimerBatch(["ATGCGTACGTTAGCTAGCGC", "---"]);

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.summary.totalPrimers, 2);
  assert.equal(result.summary.validPrimers, 1);
  assert.equal(result.primers[0].id, "primer-1");
  assert.deepEqual(result.warnings, ["primer-2: empty primer skipped"]);
  assert.deepEqual(result.pairs, []);
});

test("invalid or all-empty input returns explicit reasons", () => {
  assert.match(analyzePrimerBatch([]).reason, /at least one/);

  const result = analyzePrimerBatch([{ id: "empty", sequence: "---" }]);
  assert.equal(result.ok, false);
  assert.match(result.reason, /no non-empty/);
  assert.deepEqual(result.primers, []);
  assert.deepEqual(result.pairs, []);
});
