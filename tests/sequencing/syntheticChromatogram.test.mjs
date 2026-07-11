// Golden tests for the explicitly synthetic editor-demo chromatogram.
// Project-authored fixture logic only; no instrument or vendor data.
import assert from "node:assert/strict";
import { test } from "node:test";

import { chromatogramQc } from "../../src/features/sequencing/chromatogramQc.js";
import { syntheticChromatogram } from "../../src/features/sequencing/syntheticChromatogram.js";

test("creates one clear primary trace and quality value per normalized base", () => {
  const chromatogramData = syntheticChromatogram("acgu");
  assert.equal(chromatogramData.baseCalls.join(""), "ACGT");
  assert.deepEqual(chromatogramData.qualNums, [36, 36, 36, 36]);
  assert.equal(chromatogramData.baseTraces.length, 4);
  for (let index = 0; index < chromatogramData.baseCalls.length; index++) {
    const base = chromatogramData.baseCalls[index].toLowerCase();
    const trace = chromatogramData.baseTraces[index];
    assert.equal(Math.max(...trace[`${base}Trace`]), 1200);
  }
  assert.equal(chromatogramQc({ chromatogramData }).status, "pass");
});

test("adds a bounded mixed peak without changing the called sequence", () => {
  const chromatogramData = syntheticChromatogram("ACGT", {
    quality: [10, 20, 30, 40],
    mixedPeaks: { 1: { base: "a", ratio: 0.5 } },
  });
  assert.equal(chromatogramData.baseCalls.join(""), "ACGT");
  assert.deepEqual(chromatogramData.qualNums, [10, 20, 30, 40]);
  assert.equal(Math.max(...chromatogramData.baseTraces[1].aTrace), 600);
  const qc = chromatogramQc({ chromatogramData });
  assert.equal(qc.summary.mixedPeakCount, 1);
  assert.equal(qc.status, "warn");
});
