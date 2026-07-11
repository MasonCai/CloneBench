// Golden tests for formatPercent boundary honesty in evidenceDisplay.js.
//
// Fixture source/license: all values are synthetic ratios written for this test
// (CC0/no third-party content). No external database, REBASE, pLannotate,
// SnapGene private content, or Apple font is bundled.
//
// Contract: formatPercent projects a 0..1 ratio to an integer-percent string for
// the verification evidence UI (read identity, coverage). Because those numbers
// are trust-critical evidence, the helper must never *overstate* an incomplete
// value as a perfect "100%": a read with one mismatch (499/500 = 99.8%) or a
// coverage of 99.6% must not display as 100%, or it would hide the very variant
// or gap the panel exists to surface. Only an exact 1.0 ratio reads "100%".
import assert from "node:assert/strict";
import { test } from "node:test";

import { formatPercent } from "../../src/features/sequencing/ui/evidenceDisplay.js";

test("exact 1.0 is the only ratio that reads 100%", () => {
  assert.equal(formatPercent(1), "100%");
});

test("an incomplete ratio never rounds up to a perfect 100%", () => {
  // 499/500 = 0.998 -> Math.round(99.8) would be 100 and hide the mismatch.
  assert.equal(formatPercent(499 / 500), "99%");
  assert.equal(formatPercent(0.996), "99%");
  assert.equal(formatPercent(0.9951), "99%");
  // Just below the rounding threshold is unaffected.
  assert.equal(formatPercent(0.994), "99%");
});

test("ordinary percentages still round to the nearest integer", () => {
  // Coverage of two reads over pUC19: (600+500)/2686 = 0.4095 -> 41%.
  assert.equal(formatPercent(1100 / 2686), "41%");
  assert.equal(formatPercent(0.5), "50%");
  assert.equal(formatPercent(0.005), "1%");
  assert.equal(formatPercent(0), "0%");
});

test("non-finite input degrades to 0% instead of NaN%", () => {
  assert.equal(formatPercent(Number.NaN), "0%");
  assert.equal(formatPercent(undefined), "0%");
  assert.equal(formatPercent(null), "0%");
});
