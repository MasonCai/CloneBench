// Golden tests for chromatogramQc.js.
//
// Fixture source/license: all chromatogramData objects are synthetic traces
// authored for this test file (CC0/no third-party sequence content). No real
// patient/vendor AB1 files, public database records, SnapGene private content,
// REBASE-derived data, pLannotate output, or Apple font is bundled.
//
// Expected values are hand-derived from the documented QC model:
// - Phred-style quality metrics use caller-provided qualNums only;
// - Q20/Q30 fractions are descriptive metrics, not external kit acceptance
//   rules;
// - mixed peaks are called when highest non-called channel / called-channel
//   height is >= maxSecondaryRatio;
// - clearRange trims only ambiguous, mixed, or below-trim-quality end bases;
// - this engine does not re-call sequence bases or parse AB1 binaries.
//
// Boundary coverage: clean high-quality trace, low-quality leading run, mixed
// peaks, irregular spacing, ambiguous bases, missing quality/trace data,
// mismatched quality length, empty input, and bare chromatogramData input.
import assert from "node:assert/strict";
import { test } from "node:test";

import { chromatogramQc } from "../../src/features/sequencing/chromatogramQc.js";

const TRACE_KEYS = {
  A: "aTrace",
  C: "cTrace",
  G: "gTrace",
  T: "tTrace",
};

const trace = (
  base,
  { primary = 120, secondary = 10, secondaryBase = "A" } = {},
) => {
  const item = {
    aTrace: [0, 0, 0],
    cTrace: [0, 0, 0],
    gTrace: [0, 0, 0],
    tTrace: [0, 0, 0],
  };
  if (!TRACE_KEYS[base]) return item;
  item[TRACE_KEYS[base]][1] = primary;
  const other = secondaryBase === base ? "C" : secondaryBase;
  item[TRACE_KEYS[other]][1] = secondary;
  return item;
};

const makeChromatogram = (
  sequence,
  {
    qual = Array(sequence.length).fill(35),
    basePos = Array.from({ length: sequence.length }, (_, i) => 10 + i * 10),
    mixed = new Set(),
  } = {},
) => ({
  sequence,
  chromatogramData: {
    baseCalls: sequence.split(""),
    qualNums: qual,
    basePos,
    baseTraces: sequence
      .split("")
      .map((base, index) =>
        trace(base, mixed.has(index) ? { primary: 100, secondary: 60 } : {}),
      ),
  },
});

test("passes a clean high-quality parsed chromatogram", () => {
  const input = makeChromatogram("ACGT".repeat(8));
  const qc = chromatogramQc(input);

  assert.equal(qc.ok, true, qc.failures.join("; "));
  assert.equal(qc.status, "pass");
  assert.deepEqual(qc.warnings, []);
  assert.deepEqual(qc.failures, []);
  assert.equal(qc.summary.baseCount, 32);
  assert.equal(qc.summary.calledBaseCount, 32);
  assert.equal(qc.summary.meanQuality, 35);
  assert.equal(qc.summary.medianQuality, 35);
  assert.equal(qc.summary.minQuality, 35);
  assert.equal(qc.summary.q20Fraction, 1);
  assert.equal(qc.summary.q30Fraction, 1);
  assert.equal(qc.summary.mixedPeakCount, 0);
  assert.equal(qc.summary.spacingMedian, 10);
  assert.equal(qc.summary.spacingCv, 0);
  assert.deepEqual(qc.summary.clearRange, { start: 0, end: 32, length: 32 });
  assert.deepEqual(qc.perBase[0], {
    index: 0,
    base: "A",
    quality: 35,
    position: 10,
    spacing: null,
    primaryHeight: 120,
    secondaryHeight: 10,
    secondaryRatio: 10 / 120,
    lowQuality: false,
    ambiguous: false,
    mixedPeak: false,
  });
});

test("warns on a low-Q20 leading run and trims clearRange start", () => {
  const input = makeChromatogram("ACGTACGTACGT", {
    qual: [12, 14, 18, 22, 28, 31, 31, 31, 31, 31, 31, 31],
  });
  const qc = chromatogramQc(input);

  assert.equal(qc.ok, true, qc.failures.join("; "));
  assert.equal(qc.status, "warn");
  assert.deepEqual(qc.warnings, ["Q20 fraction is below warning threshold"]);
  assert.equal(qc.summary.lowQualityCount, 3);
  assert.deepEqual(qc.summary.lowQualityRuns, [
    { start: 0, end: 3, length: 3 },
  ]);
  assert.equal(qc.summary.meanQuality, 311 / 12);
  assert.equal(qc.summary.q20Fraction, 9 / 12);
  assert.deepEqual(qc.summary.clearRange, { start: 3, end: 12, length: 9 });
});

test("warns on mixed peaks without re-calling the sequence", () => {
  const input = makeChromatogram("ACGTACGT", { mixed: new Set([2]) });
  const qc = chromatogramQc(input);

  assert.equal(qc.ok, true, qc.failures.join("; "));
  assert.equal(qc.status, "warn");
  assert.deepEqual(qc.warnings, ["mixed peaks detected"]);
  assert.equal(qc.summary.mixedPeakCount, 1);
  assert.equal(qc.summary.mixedPeakFraction, 1 / 8);
  assert.equal(qc.perBase[2].base, "G");
  assert.equal(qc.perBase[2].secondaryRatio, 0.6);
  assert.equal(qc.perBase[2].mixedPeak, true);
});

test("warns on irregular base spacing from parsed basePos", () => {
  const input = makeChromatogram("ACGTA", {
    basePos: [0, 10, 20, 90, 100],
  });
  const qc = chromatogramQc(input);

  assert.equal(qc.ok, true, qc.failures.join("; "));
  assert.equal(qc.status, "warn");
  assert.deepEqual(qc.warnings, ["base spacing is irregular"]);
  assert.equal(qc.summary.spacingMedian, 10);
  assert.ok(qc.summary.spacingCv > 2.5);
  assert.equal(qc.perBase[3].spacing, 70);
});

test("fails when ambiguous base fraction is too high", () => {
  const input = makeChromatogram("ACNTNN");
  const qc = chromatogramQc(input);

  assert.equal(qc.ok, false);
  assert.equal(qc.status, "fail");
  assert.deepEqual(qc.failures, [
    "ambiguous base fraction is above fail threshold",
  ]);
  assert.equal(qc.reason, "ambiguous base fraction is above fail threshold");
  assert.equal(qc.summary.nCount, 3);
  assert.equal(qc.summary.nFraction, 0.5);
  assert.equal(qc.perBase[2].ambiguous, true);
});

test("warns but stays usable when quality and trace data are missing", () => {
  const qc = chromatogramQc({ sequence: "ACGT" });

  assert.equal(qc.ok, true, qc.failures.join("; "));
  assert.equal(qc.status, "warn");
  assert.deepEqual(qc.warnings, [
    "quality values are missing",
    "trace peak data is missing",
  ]);
  assert.equal(qc.summary.hasQualNums, false);
  assert.equal(qc.summary.hasTraceData, false);
  assert.equal(qc.summary.meanQuality, null);
  assert.equal(qc.perBase[0].quality, null);
  assert.equal(qc.perBase[0].primaryHeight, null);
});

test("fails explicit structural problems instead of silently scoring them", () => {
  const mismatch = chromatogramQc(makeChromatogram("ACGT", { qual: [30, 30] }));
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.status, "fail");
  assert.match(mismatch.reason, /quality length/);

  const empty = chromatogramQc({ chromatogramData: { baseCalls: [] } });
  assert.equal(empty.ok, false);
  assert.match(empty.reason, /no base calls/);

  const bad = chromatogramQc(null);
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /input must be an object/);
});

test("accepts bare chromatogramData objects with raw channel traces", () => {
  const qc = chromatogramQc({
    baseCalls: ["A", "C"],
    qualNums: [32, 33],
    basePos: [1, 3],
    aTrace: [0, 100, 0, 2],
    cTrace: [0, 5, 0, 110],
    gTrace: [0, 0, 0, 4],
    tTrace: [0, 0, 0, 3],
  });

  assert.equal(qc.ok, true, qc.failures.join("; "));
  assert.equal(qc.status, "pass");
  assert.equal(qc.summary.baseCount, 2);
  assert.equal(qc.summary.hasTraceData, true);
  assert.equal(qc.perBase[0].primaryHeight, 100);
  assert.equal(qc.perBase[0].secondaryHeight, 5);
  assert.equal(qc.perBase[1].primaryHeight, 110);
  assert.equal(qc.perBase[1].secondaryHeight, 4);
});
