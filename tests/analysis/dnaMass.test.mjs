import assert from "node:assert/strict";
import { test } from "node:test";

import { dnaMass } from "../../src/features/analysis/dnaMass.js";

const approx = (a, b) => Math.abs(a - b) < 1e-6;

// Residue masses used by the engine: A 313.21, C 289.18, G 329.21, T 304.20.
test("ssDa is the residue-mass sum; dsDa adds the complement strand", () => {
  // "ATGC": one of each. ss = 313.21+289.18+329.21+304.20 = 1235.80.
  // complement of {A,C,G,T} counts is the same multiset -> same mass.
  const r = dnaMass("ATGC");
  assert.ok(approx(r.ssDa, 1235.8), `ssDa=${r.ssDa}`);
  assert.ok(approx(r.dsDa, 2471.6), `dsDa=${r.dsDa}`);
});

test("complement strand uses A<->T, C<->G counts", () => {
  // "AAAA": ss = 4*313.21 = 1252.84; complement strand is "TTTT" = 4*304.20 =
  // 1216.80; dsDa = 2469.64.
  const r = dnaMass("AAAA");
  assert.ok(approx(r.ssDa, 1252.84), `ssDa=${r.ssDa}`);
  assert.ok(approx(r.dsDa, 2469.64), `dsDa=${r.dsDa}`);
});

test("N is counted at the mean residue mass (308.95)", () => {
  // "ATGCN": ss = 1235.80 + 308.95 = 1544.75; both strands equal -> ds=3089.50.
  const r = dnaMass("ATGCN");
  assert.ok(approx(r.ssDa, 1544.75), `ssDa=${r.ssDa}`);
  assert.ok(approx(r.dsDa, 3089.5), `dsDa=${r.dsDa}`);
});

test("RNA/lowercase/junk normalize, empty yields zero", () => {
  // "atgc" normalizes to ATGC -> same as the first case.
  assert.ok(approx(dnaMass("atgc").dsDa, 2471.6));
  // "aug" -> AUG -> ATG.
  const atg = dnaMass("AUG");
  assert.ok(approx(atg.ssDa, 313.21 + 304.2 + 329.21));
  for (const empty of ["", null, undefined]) {
    assert.deepEqual(dnaMass(empty), { ssDa: 0, dsDa: 0 });
  }
});
