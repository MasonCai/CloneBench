// Golden tests for restrictionClone.js (C cloning engine §3).
//
// Fixture source/license: synthetic, hand-written textbook cloning constructs.
// They only use canonical EcoRI/BamHI/SmaI cut geometry already present in this
// repository's self-built enzyme fixtures. No REBASE-derived table, pLannotate
// output, SnapGene private content, Apple font, or private sequence is bundled.
//
// Expected values:
// - EcoRI/BamHI directional cloning removes the short vector stuffer and inserts
//   the EcoRI/BamHI insert fragment in exactly one orientation.
// - EcoRI single-enzyme cloning is non-directional and must expose both insert
//   orientations.
// - Incompatible EcoRI/BamHI ends return an explicit reason instead of a product.
import assert from "node:assert/strict";
import { test } from "node:test";

import { length } from "../../src/features/cloning/dseq.js";
import { restrictionClone } from "../../src/features/cloning/restrictionClone.js";

const ENZ = {
  EcoRI: {
    name: "EcoRI",
    site: "GAATTC",
    cutTop: 1,
    cutBottom: 5,
    overhang: "5'",
  },
  BamHI: {
    name: "BamHI",
    site: "GGATCC",
    cutTop: 1,
    cutBottom: 5,
    overhang: "5'",
  },
  SmaI: {
    name: "SmaI",
    site: "CCCGGG",
    cutTop: 3,
    cutBottom: 3,
    overhang: "blunt",
  },
};

const COMPLEMENT = { A: "T", T: "A", G: "C", C: "G" };
const rc = (seq) =>
  seq
    .split("")
    .reverse()
    .map((base) => COMPLEMENT[base])
    .join("");

test("EcoRI/BamHI double digest gives one directional product with hand-traced junctions", () => {
  // vector circle = EcoRI + short AA stuffer + BamHI + 16 bp backbone.
  // The largest vector digest fragment is BamHI -> EcoRI:
  //   GATCC TTTTCCCCAAAAGGGG G   (22 nt watson)
  // insert = EcoRI + 15 bp cargo + BamHI; the insert fragment is:
  //   AATTC ATGAAACCCGGGTTT G     (21 nt watson)
  const vector = {
    sequence: "GAATTCAA" + "GGATCC" + "TTTTCCCCAAAAGGGG",
    circular: true,
  };
  const insert = "GAATTC" + "ATGAAACCCGGGTTT" + "GGATCC";

  const clone = restrictionClone({
    vector,
    insert,
    enzymes: [ENZ.EcoRI, ENZ.BamHI],
  });

  assert.equal(clone.reason, undefined);
  assert.equal(clone.products.length, 1);
  assert.equal(clone.product.circular, true);
  assert.equal(length(clone.product), 43);
  assert.equal(
    clone.product.watson,
    "GATCCTTTTCCCCAAAAGGGGGAATTCATGAAACCCGGGTTTG",
  );
  assert.deepEqual(clone.junctions, [
    { pos: 22, leftEnzyme: "EcoRI", rightEnzyme: "EcoRI" },
    { pos: 0, leftEnzyme: "BamHI", rightEnzyme: "BamHI" },
  ]);
  assert.equal(clone.product.watson.slice(17, 28), "GGGGGAATTCA");
});

test("single EcoRI cloning is non-directional and exposes both insert orientations", () => {
  const cargo = "ATGCCCAAATTT";
  const vector = {
    sequence: "GAATTC" + "CCCCAAAAGGGGTTTT",
    circular: true,
  };
  const insert = "GAATTC" + cargo + "GAATTC";

  const clone = restrictionClone({
    vector,
    insert,
    enzymes: [ENZ.EcoRI],
  });

  assert.equal(clone.reason, undefined);
  assert.equal(clone.products.length, 2);
  assert.deepEqual(
    clone.products.map((entry) => length(entry.product)),
    [40, 40],
  );
  const productSequences = clone.products.map((entry) => entry.product.watson);
  assert.ok(productSequences.some((seq) => seq.includes(cargo)));
  assert.ok(productSequences.some((seq) => seq.includes(rc(cargo))));
  for (const entry of clone.products) {
    assert.deepEqual(entry.junctions, [
      { pos: 22, leftEnzyme: "EcoRI", rightEnzyme: "EcoRI" },
      { pos: 0, leftEnzyme: "EcoRI", rightEnzyme: "EcoRI" },
    ]);
  }
});

test("SmaI blunt-end restriction cloning accepts blunt insert connection", () => {
  const vector = {
    sequence: "CCCGGG" + "AAAACCCCAAAGTTTT",
    circular: true,
  };
  const insert = "CCCGGG" + "ATGCGT" + "CCCGGG";

  const clone = restrictionClone({
    vector,
    insert,
    enzymes: [ENZ.SmaI],
  });

  assert.equal(clone.reason, undefined);
  assert.equal(clone.products.length, 2);
  assert.equal(clone.product.circular, true);
  // The blunt insert fragment keeps the half-sites: GGG + cargo + CCC (12 bp).
  assert.equal(length(clone.product), 34);
  assert.ok(
    clone.products.some((entry) => entry.product.watson.includes("ATGCGT")),
  );
  assert.ok(
    clone.products.some((entry) => entry.product.watson.includes(rc("ATGCGT"))),
  );
});

test("incompatible vector/insert ends return a clear failure reason", () => {
  const vector = { sequence: "GAATTC" + "AAAACCCC", circular: true };
  const insert = "GGATCC" + "TTTTGGGG" + "GGATCC";

  const clone = restrictionClone({
    vector,
    insert,
    enzymes: [ENZ.EcoRI, ENZ.BamHI],
  });

  assert.equal(clone.product, null);
  assert.deepEqual(clone.junctions, []);
  assert.match(clone.reason, /no compatible vector\/insert ligation product/);
});
