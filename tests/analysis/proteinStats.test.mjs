// Golden tests for protein property analysis (node --test). Expected values are
// hand-derived from the documented constants, independent of the code.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  aaComposition,
  gravy,
  isoelectricPoint,
  molecularWeight,
  proteinStats,
} from "../../src/features/analysis/proteinStats.js";

const close = (a, b, eps = 0.01) => Math.abs(a - b) < eps;

test("aaComposition counts the 20 standard residues; */X excluded", () => {
  const { counts, length } = aaComposition("MAGIC");
  assert.equal(length, 5);
  assert.equal(counts.M, 1);
  assert.equal(counts.A, 1);
  assert.equal(counts.G, 1);
  assert.equal(counts.I, 1);
  assert.equal(counts.C, 1);
  // stop / unknown are not residues
  assert.equal(aaComposition("GA*X").length, 2);
});

test("molecularWeight matches residue masses + one water", () => {
  // free glycine: 57.0519 + 18.01528 = 75.06718
  assert.ok(close(molecularWeight("G"), 75.067));
  // GA: 57.0519 + 71.0788 + 18.01528 = 146.14598
  assert.ok(close(molecularWeight("GA"), 146.146));
  assert.equal(molecularWeight(""), 0);
  // */X carry no mass
  assert.ok(close(molecularWeight("GA*X"), molecularWeight("GA")));
});

test("GRAVY is the mean Kyte-Doolittle hydropathy", () => {
  assert.ok(close(gravy("IIII"), 4.5)); // Ile = 4.5
  assert.ok(close(gravy("GGGG"), -0.4)); // Gly = -0.4
  // AILV: (1.8 + 4.5 + 3.8 + 4.2) / 4 = 3.575
  assert.ok(close(gravy("AILV"), 3.575));
  assert.equal(gravy(""), 0);
});

test("isoelectric point: termini symmetry, basic high, acidic low", () => {
  // no charged side chains -> pI = mean of the two terminal pKa = (8.6+3.6)/2
  assert.ok(close(isoelectricPoint("GG"), 6.1, 0.05));
  // poly-Lys is strongly basic, poly-Asp strongly acidic
  assert.ok(isoelectricPoint("KKKKK") > 9.5);
  assert.ok(isoelectricPoint("DDDDD") < 4);
  assert.equal(isoelectricPoint(""), 0);
});

test("proteinStats bundles a panel-ready summary", () => {
  const s = proteinStats("MAGIC");
  assert.equal(s.length, 5);
  assert.ok(s.molecularWeight > 0);
  assert.equal(s.composition.M, 1);
  assert.ok(typeof s.gravy === "number");
  assert.ok(s.isoelectricPoint > 0 && s.isoelectricPoint < 14);
});
