// Golden tests for sequenceComplexity.js.
//
// Fixture source/license: all sequences are synthetic hand-written examples for
// this file (CC0/no third-party sequence content). No external biological
// database, REBASE-derived data, pLannotate output, SnapGene private content, or
// Apple font is bundled.
//
// Expected values are hand-derived from the documented deterministic model:
// - homopolymers are maximal A/C/G/T runs of length >= threshold;
// - tandem repeats are exact non-overlapping motif copies, shortest motif first;
// - entropy is Shannon entropy over A/C/G/T in bits, so A-only windows have 0
//   and balanced A/C/G/T windows have 2.
//
// Boundary coverage: homopolymers, tandem repeats, low-complexity windows, GC
// extremes, RNA/junk cleanup, N-heavy windows, short sequences, empty input, and
// deterministic non-overlap behavior.
import assert from "node:assert/strict";
import { test } from "node:test";

import { sequenceComplexity } from "../../src/features/analysis/sequenceComplexity.js";

const approx = (actual, expected, tolerance = 1e-9) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} ~= ${expected}`,
  );
};

test("detects maximal homopolymers and exact tandem repeats", () => {
  const result = sequenceComplexity("AAAACCCCCCCATATATATGGGG", {
    homopolymerMin: 6,
    repeatCopiesMin: 4,
    windowSize: 24,
  });

  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(result.homopolymers, [
    { base: "C", start: 4, end: 11, length: 7 },
  ]);
  assert.deepEqual(result.tandemRepeats, [
    {
      motif: "AT",
      start: 11,
      end: 19,
      motifLength: 2,
      copies: 4,
      length: 8,
    },
  ]);
});

test("reports low-complexity and GC-extreme windows", () => {
  const result = sequenceComplexity("AAAAAAAACCCCCCCCACGTACGT", {
    windowSize: 8,
    windowStep: 8,
    entropyThreshold: 1.1,
    gcLow: 0.25,
    gcHigh: 0.75,
  });

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.windows.length, 3);
  assert.deepEqual(
    result.windows.map((window) => ({
      start: window.start,
      end: window.end,
      lowComplexity: window.lowComplexity,
      gcExtreme: window.gcExtreme,
    })),
    [
      { start: 0, end: 8, lowComplexity: true, gcExtreme: true },
      { start: 8, end: 16, lowComplexity: true, gcExtreme: true },
      { start: 16, end: 24, lowComplexity: false, gcExtreme: false },
    ],
  );
  approx(result.windows[0].entropy, 0);
  approx(result.windows[1].entropy, 0);
  approx(result.windows[2].entropy, 2);
  approx(result.windows[0].gc, 0);
  approx(result.windows[1].gc, 1);
  approx(result.windows[2].gc, 0.5);
});

test("normalizes RNA and junk while preserving N in window stats", () => {
  const result = sequenceComplexity("aaauu-nnxx", {
    windowSize: 8,
    entropyThreshold: 2,
  });

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.length, 7);
  assert.deepEqual(result.homopolymers, []);
  assert.equal(result.windows.length, 1);
  assert.equal(result.windows[0].start, 0);
  assert.equal(result.windows[0].end, 7);
  approx(result.windows[0].nFraction, 2 / 7);
  assert.equal(
    result.warnings.includes(
      "removed non-DNA characters before complexity scan",
    ),
    true,
  );
  assert.equal(
    result.warnings.includes(
      "sequence shorter than windowSize; one partial window was scanned",
    ),
    true,
  );
});

test("keeps tandem repeats non-overlapping and shortest motif first", () => {
  const result = sequenceComplexity("ATATATATATCGTCGTCGT", {
    repeatCopiesMin: 3,
    windowSize: 64,
  });

  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(result.tandemRepeats, [
    {
      motif: "AT",
      start: 0,
      end: 10,
      motifLength: 2,
      copies: 5,
      length: 10,
    },
    {
      motif: "CGT",
      start: 10,
      end: 19,
      motifLength: 3,
      copies: 3,
      length: 9,
    },
  ]);
});

test("empty input returns an explicit reason and zero result arrays", () => {
  const result = sequenceComplexity("---xxx");

  assert.equal(result.ok, false);
  assert.match(result.reason, /empty/);
  assert.equal(result.length, 0);
  assert.deepEqual(result.homopolymers, []);
  assert.deepEqual(result.tandemRepeats, []);
  assert.deepEqual(result.windows, []);
});
