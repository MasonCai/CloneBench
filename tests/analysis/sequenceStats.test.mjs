// Golden tests for the sequence-analysis engine (node --test). Expected values
// are hand-computed from the documented formulas, independent of the code.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  baseComposition,
  gcContent,
  gcSkew,
  meltingTemp,
  molecularWeightSsDna,
  sequenceStats,
} from "../../src/features/analysis/sequenceStats.js";

test("baseComposition counts exactly and normalizes (lowercase, U->T, junk dropped)", () => {
  assert.deepEqual(baseComposition("atgcATGC"), {
    A: 2,
    C: 2,
    G: 2,
    T: 2,
    N: 0,
    length: 8,
  });
  // U->T, an ambiguous N kept, a stray '-' dropped.
  assert.deepEqual(baseComposition("AUGN-"), {
    A: 1,
    C: 0,
    G: 1,
    T: 1,
    N: 1,
    length: 4,
  });
});

test("gcContent over unambiguous bases; N excluded from denominator", () => {
  assert.equal(gcContent("ATGCATGC"), 0.5); // 4/8
  assert.equal(gcContent("GGGCCC"), 1); // 6/6
  assert.equal(gcContent("ATAT"), 0); // 0/4
  assert.equal(gcContent("ATGCN"), 0.5); // 2/4, N not in denominator
  assert.equal(gcContent("NNNN"), 0); // no A/C/G/T -> 0
});

test("gcSkew is windowed (G-C)/(G+C) per non-overlapping window", () => {
  assert.deepEqual(gcSkew("GGGGCCCC", 4), [
    { start: 0, end: 4, skew: 1 }, // GGGG -> (4-0)/4
    { start: 4, end: 8, skew: -1 }, // CCCC -> (0-4)/4
  ]);
  // A window with no G/C reports 0, not NaN.
  assert.equal(gcSkew("AAAA", 4)[0].skew, 0);
});

test("meltingTemp uses Wallace for short oligos (<14 nt)", () => {
  // AAAATTTTGG: AT=8, GC=2 -> 2*8 + 4*2 = 24
  assert.deepEqual(meltingTemp("AAAATTTTGG"), { tm: 24, method: "wallace" });
});

test("meltingTemp uses the GC% method for >=14 nt", () => {
  // ATGCATGCATGCAT (14 nt): GC=6 -> 64.9 + 41*(6-16.4)/14 = 34.4428...
  const r = meltingTemp("ATGCATGCATGCAT");
  assert.equal(r.method, "gc");
  assert.equal(Math.round(r.tm * 100) / 100, 34.44);
});

test("molecularWeightSsDna matches the documented oligo formula", () => {
  // ACGT: 313.21 + 289.18 + 329.21 + 304.2 - 61.96 = 1173.84
  assert.ok(Math.abs(molecularWeightSsDna("ACGT") - 1173.84) < 1e-6);
  assert.equal(molecularWeightSsDna(""), 0);
  // N is ignored, so ACGTN == ACGT.
  assert.ok(Math.abs(molecularWeightSsDna("ACGTN") - 1173.84) < 1e-6);
});

test("sequenceStats bundles a panel-ready summary", () => {
  const s = sequenceStats("ATGCATGC");
  assert.equal(s.length, 8);
  assert.equal(s.gcContent, 0.5);
  assert.equal(s.meltingTemp.method, "wallace");
  assert.equal(s.composition.G, 2);
  assert.ok(s.molecularWeight > 0);
});
