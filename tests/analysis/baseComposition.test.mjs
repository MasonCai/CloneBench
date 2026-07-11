import assert from "node:assert/strict";
import { test } from "node:test";

import { baseComposition } from "../../src/features/analysis/baseComposition.js";

const approx = (a, b) => Math.abs(a - b) < 1e-9;

test("counts each base over A/C/G/T/N with correct fractions", () => {
  // "AACGTN": A:2, C:1, G:1, T:1, N:1, total 6
  const r = baseComposition("AACGTN");
  assert.equal(r.total, 6);
  assert.deepEqual(r.counts, { A: 2, C: 1, G: 1, T: 1, N: 1 });
  assert.ok(approx(r.fractions.A, 2 / 6));
  assert.ok(approx(r.fractions.C, 1 / 6));
  assert.ok(approx(r.fractions.N, 1 / 6));
  const sum = Object.values(r.fractions).reduce((a, b) => a + b, 0);
  assert.ok(approx(sum, 1));
});

test("normalizes RNA U -> T and lowercase before counting", () => {
  // "aauu" -> uppercase -> U->T -> "AATT": A:2, T:2, total 4
  const r = baseComposition("aauu");
  assert.equal(r.total, 4);
  assert.deepEqual(r.counts, { A: 2, C: 0, G: 0, T: 2, N: 0 });
  assert.ok(approx(r.fractions.A, 0.5));
  assert.ok(approx(r.fractions.T, 0.5));
});

test("drops gaps/whitespace/digits and non-ACGTN IUPAC codes", () => {
  // "a c-g\nt9" -> "ACGT": one of each, total 4
  const r = baseComposition("a c-g\nt9");
  assert.equal(r.total, 4);
  assert.deepEqual(r.counts, { A: 1, C: 1, G: 1, T: 1, N: 0 });
});

test("empty / nullish sequence yields zeroes, never NaN", () => {
  for (const input of ["", null, undefined]) {
    const r = baseComposition(input);
    assert.equal(r.total, 0);
    assert.deepEqual(r.counts, { A: 0, C: 0, G: 0, T: 0, N: 0 });
    for (const f of Object.values(r.fractions)) assert.equal(f, 0);
  }
});
