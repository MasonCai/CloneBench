// Golden tests for taOverhangClone.js.
//
// Fixture source/license: all vector/insert sequences are synthetic
// textbook-style A/T single-base overhang examples written for this test file
// (CC0/no third-party sequence content). They do not encode any commercial kit
// workflow or private vendor protocol, and contain no REBASE-derived data,
// SnapGene private content, pLannotate output, or Apple font.
//
// Expected values are hand-derived from the Dseq convention: raw inputs are
// converted to linear fragments with matching 3' overhangs on both ends
// (vector T, insert A by default), ligate() anchors the vector and enumerates
// insert orientations, and both single-base overhangs are represented in the
// final top strand.
//
// Boundary coverage: non-directional forward/reverse insert products,
// reverse-complement symmetric insert collapse, supplied Dseq inputs,
// incompatible overhang rejection, invalid input rejection, and N rejection.
import assert from "node:assert/strict";
import { test } from "node:test";

import { fromOverhangs, length } from "../../src/features/cloning/dseq.js";
import {
  addThreePrimeOverhangs,
  taOverhangClone,
} from "../../src/features/cloning/taOverhangClone.js";

test("raw vector and insert produce two non-directional A/T products", () => {
  const clone = taOverhangClone({
    vector: "CCCCGGGG",
    insert: "ATGCCCAA",
  });

  assert.equal(clone.reason, undefined);
  assert.deepEqual(clone.summary, {
    productCount: 2,
    vectorLength: 9,
    insertLength: 9,
    vectorOverhang: "T",
    insertOverhang: "A",
    nonDirectional: true,
  });
  assert.deepEqual(
    clone.products.map((entry) => [entry.orientation, length(entry.product)]),
    [
      ["forward", 18],
      ["reverse", 18],
    ],
  );
  assert.deepEqual(
    clone.products.map((entry) => entry.product.watson),
    ["CCCCGGGGTATGCCCAAA", "CCCCGGGGTTTGGGCATA"],
  );
  for (const entry of clone.products) {
    assert.equal(entry.product.circular, true);
    assert.deepEqual(entry.junctions, [
      {
        pos: 9,
        leftEnzyme: "3'-T vector",
        rightEnzyme: "3'-A insert",
      },
      {
        pos: 0,
        leftEnzyme: "3'-A insert",
        rightEnzyme: "3'-T vector",
      },
    ]);
  }
  assert.match(clone.warnings[0], /non-directional/);
});

test("reverse-complement symmetric insert collapses to one product", () => {
  const clone = taOverhangClone({ vector: "CCCC", insert: "ATGCAT" });

  assert.equal(clone.reason, undefined);
  assert.equal(clone.summary.productCount, 1);
  assert.equal(clone.summary.nonDirectional, false);
  assert.deepEqual(clone.warnings, []);
  assert.equal(clone.products[0].orientation, "unknown");
  assert.equal(clone.product.watson, "CCCCTATGCATA");
});

test("supplied Dseq fragments are accepted when they already have matching 3' ends", () => {
  const vector = fromOverhangs("GGGGT", "CCCCT", -1);
  const insert = fromOverhangs("AAAACCA", "GGTTTTA", -1);

  const clone = taOverhangClone({ vector, insert });

  assert.equal(clone.reason, undefined);
  assert.equal(clone.summary.productCount, 2);
  assert.deepEqual(
    clone.products.map((entry) => [entry.orientation, entry.product.watson]),
    [
      ["forward", "GGGGTAAAACCA"],
      ["reverse", "GGGGTGGTTTTA"],
    ],
  );
});

test("addThreePrimeOverhangs creates the documented Dseq end geometry", () => {
  const result = addThreePrimeOverhangs("ACGT", "A", "insert");

  assert.equal(result.reason, undefined);
  assert.equal(result.fragment.watson, "ACGTA");
  assert.equal(result.fragment.crick, "ACGTA");
  assert.equal(result.fragment.ovhg, -1);
  assert.equal(length(result.fragment), 5);
});

test("incompatible single-base overhangs are rejected with an explicit reason", () => {
  const clone = taOverhangClone({
    vector: "CCCC",
    insert: "ATGC",
    vectorOverhang: "G",
    insertOverhang: "A",
  });

  assert.equal(clone.product, null);
  assert.deepEqual(clone.products, []);
  assert.match(clone.reason, /not complementary/);
});

test("rejects invalid topology and ambiguous sequences instead of producing products", () => {
  const circularVector = taOverhangClone({
    vector: { sequence: "CCCC", circular: true },
    insert: "ATGC",
  });
  assert.equal(circularVector.product, null);
  assert.match(circularVector.reason, /must be linearized/);

  const ambiguousInsert = taOverhangClone({
    vector: "CCCC",
    insert: "ATGN",
  });
  assert.equal(ambiguousInsert.product, null);
  assert.match(ambiguousInsert.reason, /cannot contain N/);

  const badOverhang = taOverhangClone({
    vector: "CCCC",
    insert: "ATGC",
    vectorOverhang: "TT",
  });
  assert.equal(badOverhang.product, null);
  assert.match(badOverhang.reason, /one A\/C\/G\/T base/);
});

test("supplied Dseq with wrong overhang polarity is rejected", () => {
  const blunt = fromOverhangs("CCCC", "GGGG", 0);
  const clone = taOverhangClone({ vector: blunt, insert: "ATGC" });

  assert.equal(clone.product, null);
  assert.match(clone.reason, /matching 3' T overhangs/);
});
