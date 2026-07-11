import assert from "node:assert/strict";
import { test } from "node:test";

import { basicTm } from "../../src/features/analysis/primerTm.js";

test("Wallace rule for N < 14: Tm = 2(A+T) + 4(G+C)", () => {
  // "ATGCAT": A2 T2 G1 C1 -> 2*4 + 4*2 = 16
  assert.equal(basicTm("ATGCAT"), 16);
});

test("basic GC formula for 14 <= N: Tm = 64.9 + 41(GC-16.4)/N", () => {
  // 20-mer "ATGCATGCATGCATGCATGC": A5 T5 G5 C5 -> 64.9 + 41*(10-16.4)/20 = 51.8
  assert.equal(basicTm("ATGCATGCATGCATGCATGC"), 51.8);
  // 14-mer all G/C boundary: 64.9 + 41*(14-16.4)/14 = 57.9
  assert.equal(basicTm("GCGCGCGCGCGCGC"), 57.9);
});

test("N (ambiguous) is excluded from the base counts", () => {
  // "ATGCATN" -> same A2 T2 G1 C1 as the Wallace case -> 16
  assert.equal(basicTm("ATGCATN"), 16);
});

test("returns null outside the primer-length window", () => {
  assert.equal(basicTm("ATG"), null); // N=3 < 6
  assert.equal(basicTm("A".repeat(51)), null); // N=51 > 50
  assert.equal(basicTm(""), null);
  // window is configurable; "ATG" = A1 T1 G1 -> Wallace 2*(A+T)+4*GC = 2*2+4*1 = 8
  assert.equal(basicTm("ATG", { minLen: 3 }), 8);
});

test("RNA/lowercase normalize before counting", () => {
  // "augcau" -> AUGCAU -> ATGCAT -> 16 (Wallace)
  assert.equal(basicTm("augcau"), 16);
});
