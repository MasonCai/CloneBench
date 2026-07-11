// Golden tests for gibsonAssembly.js.
//
// Fixture source/license: all sequences are synthetic, hand-written textbook
// Gibson/In-Fusion/SLIC-style constructs for this file (CC0/no third-party
// sequence content). No REBASE, pLannotate, SnapGene private content, Apple
// fonts, or external parameter table is bundled.
//
// Expected values are hand-derived:
// - terminal homology overlaps are exact suffix/prefix strings;
// - circular product length = sum(fragment lengths) - sum(junction overlaps);
// - reverse-complement orientation is accepted only when it produces the same
//   exact terminal overlap geometry.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  fromBlunt,
  length,
  reverseComplement,
} from "../../src/features/cloning/dseq.js";
import { gibsonAssembly } from "../../src/features/cloning/gibsonAssembly.js";

const make = (seq) => fromBlunt(seq);

test("three-fragment circular Gibson assembly with 20 bp overlaps", () => {
  const o12 = "AAAACCCCGGGGTTTTAAAC";
  const o23 = "CCCGGGTTTAAACCCGGGTT";
  const o31 = "TTTAAACCCCGGGGAAAACC";
  const u1 = "GATCGATCGATC";
  const u2 = "TACGTACGTA";
  const u3 = "CGTTCGAACTAG";

  const fragments = [
    make(o31 + u1 + o12),
    make(o12 + u2 + o23),
    make(o23 + u3 + o31),
  ];

  const result = gibsonAssembly(fragments, { minOverlap: 20 });

  assert.equal(result.reason, undefined);
  assert.deepEqual(result.order, [0, 1, 2]);
  assert.deepEqual(result.orientations, [1, 1, 1]);
  assert.deepEqual(result.overlaps, [
    { len: 20, seq: o12 },
    { len: 20, seq: o23 },
    { len: 20, seq: o31 },
  ]);
  assert.equal(result.product.circular, true);
  assert.equal(
    length(result.product),
    fragments.reduce((sum, fragment) => sum + length(fragment), 0) - 60,
  );
  assert.equal(result.product.watson, o31 + u1 + o12 + u2 + o23 + u3);
  assert.equal(
    reverseComplement(reverseComplement(result.product)).watson,
    result.product.watson,
  );
});

test("two-fragment circular assembly can use a reverse-complemented input", () => {
  const oAB = "AACCGGTTAACCGGT";
  const oBA = "TTGGCCAATTGGCCA";
  const aUnique = "GATCTAGC";
  const bUnique = "CGATGCTA";

  const fragmentA = make(oBA + aUnique + oAB);
  const fragmentBStoredReverse = reverseComplement(make(oAB + bUnique + oBA));

  const result = gibsonAssembly([fragmentA, fragmentBStoredReverse], {
    minOverlap: 15,
  });

  assert.equal(result.reason, undefined);
  assert.deepEqual(result.order, [0, 1]);
  assert.deepEqual(result.orientations, [1, -1]);
  assert.deepEqual(result.overlaps, [
    { len: 15, seq: oAB },
    { len: 15, seq: oBA },
  ]);
  assert.equal(result.product.circular, true);
  assert.equal(result.product.watson, oBA + aUnique + oAB + bUnique);
  assert.equal(length(result.product), 46);
});

test("ordered fragments that lack a closing overlap return a clear reason", () => {
  const overlap = "AAAACCCCGGGGTTT";
  const fragmentA = make("GGGGAAAACCCCTTT" + "ATGCATGC" + overlap);
  const fragmentB = make(overlap + "CGTACGTA" + "TTTTGGGGCCCCAAA");

  const result = gibsonAssembly([fragmentA, fragmentB], { minOverlap: 15 });

  assert.equal(result.product, null);
  assert.deepEqual(result.order, []);
  assert.deepEqual(result.overlaps, []);
  assert.match(result.reason, /cannot close/);
});

test("duplicate fragment geometry is rejected instead of guessed", () => {
  const fragment = make("GGGGAAAACCCCTTT" + "ATGCATGC" + "AAAACCCCGGGGTTT");

  const result = gibsonAssembly([fragment, fragment], { minOverlap: 15 });

  assert.equal(result.product, null);
  assert.match(result.reason, /duplicate fragment geometry/);
});

test("terminal self-overlap is rejected before ordering", () => {
  const repeated = "AAAACCCCGGGGTTT";
  const selfOverlapping = make(repeated + "ATGCATGC" + repeated);
  const partner = make("TTTGGGGCCCCAAAA" + "CGTACGTA" + "GGGTTTAAACCCGGA");

  const result = gibsonAssembly([selfOverlapping, partner], {
    minOverlap: 15,
  });

  assert.equal(result.product, null);
  assert.match(result.reason, /self-overlap/);
});

test("linear two-fragment assembly joins on a single terminal overlap", () => {
  // Regression: a linear chain and the same chain read from the other end are
  // one molecule, but the enumerator counted both, so EVERY valid linear
  // assembly was wrongly reported as ambiguous. A single shared overlap must
  // yield one linear product.
  const overlap = "AAAACCCCGGGGTTT";
  const a = make("GATCGATCGATC" + overlap);
  const b = make(overlap + "TACGTACGTA");

  const result = gibsonAssembly([a, b], { circular: false, minOverlap: 15 });

  assert.equal(result.reason, undefined);
  assert.equal(result.product.circular, false);
  assert.deepEqual(result.order, [0, 1]);
  assert.deepEqual(result.orientations, [1, 1]);
  assert.deepEqual(result.overlaps, [{ len: 15, seq: overlap }]);
  assert.equal(result.product.watson, "GATCGATCGATC" + overlap + "TACGTACGTA");
  assert.equal(length(result.product), 37);
});

test("linear three-fragment chain assembles in order", () => {
  const o12 = "AAAACCCCGGGGTTT";
  const o23 = "CCCGGGTTTAAACGG";
  const a = make("GATCGATC" + o12);
  const b = make(o12 + "TACG" + o23);
  const c = make(o23 + "CGTTCGAA");

  const result = gibsonAssembly([a, b, c], { circular: false, minOverlap: 15 });

  assert.equal(result.reason, undefined);
  assert.equal(result.product.circular, false);
  assert.deepEqual(result.order, [0, 1, 2]);
  assert.equal(
    result.product.watson,
    "GATCGATC" + o12 + "TACG" + o23 + "CGTTCGAA",
  );
  assert.equal(length(result.product), 50);
});
