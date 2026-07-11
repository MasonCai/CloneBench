// Golden tests for ligate.js (C cloning engine §3).
//
// Fixture source/license: all sequences below are synthetic textbook-style
// constructs written for this test file. They use canonical enzyme cut geometry
// already documented in tests/cloning/digest.test.mjs; no REBASE table,
// pLannotate output, SnapGene content, private data, or third-party sequence is
// bundled here.
//
// Expected values are hand-derived from the Dseq geometry:
// - EcoRI G^AATTC gives compatible 5' AATT ends; ligating the two worked-example
//   linear fragments yields 6 bp, because the 4 nt sticky overlap is counted
//   once (5 + 5 - 4).
// - SmaI CCC^GGG gives blunt ends; blunt self-ligation/connection is allowed.
// - EcoRI AATT and BamHI GATC are incompatible sticky ends and must not silently
//   produce a molecule.
import assert from "node:assert/strict";
import { test } from "node:test";

import { digest } from "../../src/features/cloning/digest.js";
import {
  fromBlunt,
  length,
  reverseComplement,
} from "../../src/features/cloning/dseq.js";
import { compatibleEnds, ligate } from "../../src/features/cloning/ligate.js";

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

test("compatibleEnds: same-polarity reverse-complement sticky ends and blunt ends", () => {
  assert.equal(
    compatibleEnds({ kind: "5'", seq: "AATT" }, { kind: "5'", seq: "AATT" }),
    true,
  );
  assert.equal(
    compatibleEnds({ kind: "5'", seq: "AATT" }, { kind: "5'", seq: "GATC" }),
    false,
  );
  assert.equal(
    compatibleEnds({ kind: "5'", seq: "ACTG" }, { kind: "5'", seq: "CAGT" }),
    true,
  );
  assert.equal(
    compatibleEnds({ kind: "blunt", seq: "" }, { kind: "blunt", seq: "" }),
    true,
  );
  assert.equal(
    compatibleEnds({ kind: "5'", seq: "AANN" }, { kind: "5'", seq: "NNTT" }),
    false,
  );
});

test("EcoRI worked-example ligation counts the sticky overlap once", () => {
  const fragments = digest("GAATTC", ENZ.EcoRI);
  const products = ligate(fragments, { circular: false }).products;
  const original = products.find((product) => product.watson === "GAATTC");

  assert.ok(original, "expected one orientation to reconstruct GAATTC");
  assert.equal(length(original), 6);
  assert.equal(
    length(fragments[0]) + length(fragments[1]) - 4,
    length(original),
  );
  assert.equal(original.crick, "GAATTC");
  assert.deepEqual(original.junctions, [
    { pos: 1, leftEnzyme: "EcoRI", rightEnzyme: "EcoRI" },
  ]);
});

test("blunt fragments connect linearly and blunt circular self-ligation works", () => {
  const connected = ligate([fromBlunt("AAA"), fromBlunt("GGG")], {
    circular: false,
  }).products;
  assert.ok(
    connected.some(
      (product) => product.watson === "AAAGGG" && product.crick === "CCCTTT",
    ),
  );

  const [linearized] = digest(
    { sequence: "CCCGGGAAAATTTT", circular: true },
    ENZ.SmaI,
  );
  const selfClosed = ligate([linearized], { circular: true }).products;
  assert.equal(selfClosed.length, 1);
  assert.equal(selfClosed[0].circular, true);
  assert.equal(length(selfClosed[0]), 14);
  assert.equal(selfClosed[0].watson, "GGGAAAATTTTCCC");
  assert.deepEqual(selfClosed[0].junctions, [
    { pos: 0, leftEnzyme: "SmaI", rightEnzyme: "SmaI" },
  ]);
});

test("incompatible EcoRI/BamHI sticky ends are rejected", () => {
  const ecori = digest({ sequence: "GAATTCAAA", circular: true }, ENZ.EcoRI)[0];
  const bamhi = digest({ sequence: "GGATCCCCC", circular: true }, ENZ.BamHI)[0];

  const products = ligate([ecori, bamhi], { circular: true }).products;
  assert.deepEqual(products, []);
});

test("reverse-complement consistency for a circular sticky-end product", () => {
  const [fragment] = digest(
    { sequence: "GAATTCGGGCCCAAA", circular: true },
    ENZ.EcoRI,
  );
  const [product] = ligate([fragment], { circular: true }).products;
  const rc = reverseComplement(product);
  const roundTrip = reverseComplement(rc);

  assert.equal(product.circular, true);
  assert.equal(rc.watson, product.crick);
  assert.equal(roundTrip.watson, product.watson);
  assert.equal(roundTrip.crick, product.crick);
});
