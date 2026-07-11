// Golden tests for the ORF finder (node --test). Sequences are laid out by hand
// so the expected ORF coordinates, strand, and protein are derivable on paper,
// independent of the implementation.
import assert from "node:assert/strict";
import { test } from "node:test";

import { reverseComplement } from "../../src/features/analysis/codonTable.js";
import { findOrfs } from "../../src/features/analysis/orfFinder.js";

// Plus-strand ORF, hand layout:
//   index: 0  1 | 2 3 4 | 5 6 7 | 8 9 10 | 11 12 13 | 14 15
//   bases: C  C | A T G | G C T | T  G  C | T  A  A  | G  G
//   ATG starts at index 2, the in-frame stop TAA spans 11..13, so the half-open
//   forward coordinates are [2, 14): M A C * -> protein "MAC", 3 aa.
const PLUS = "CCATGGCTTGCTAAGG";

test("plus-strand ORF found at hand-derived coordinates with the right protein", () => {
  const orfs = findOrfs(PLUS, { minAminoAcids: 2 });
  assert.equal(orfs.length, 1);
  assert.deepEqual(orfs[0], {
    start: 2,
    end: 14,
    strand: 1,
    frame: 2,
    lengthNt: 12,
    lengthAa: 3,
    protein: "MAC",
  });
});

test("a too-short ORF is excluded by minAminoAcids", () => {
  // The 3-aa ORF above is below the default minimum of 30.
  assert.deepEqual(findOrfs(PLUS), []);
  // It is also excluded at minAminoAcids: 4, but kept at 3.
  assert.equal(findOrfs(PLUS, { minAminoAcids: 4 }).length, 0);
  assert.equal(findOrfs(PLUS, { minAminoAcids: 3 }).length, 1);
});

test("reverse-strand ORF found, reported in forward-strand coordinates", () => {
  // Minus-strand reading is ATG TTT GGG TGA -> M F G *. We place its reverse
  // complement on the forward strand (with 2 bp pads) so the ORF lives on the
  // minus strand: forward span [2, 14), strand -1, protein "MFG".
  const minusReading = "ATGTTTGGGTGA";
  const fwd = "AA" + reverseComplement(minusReading) + "TT";
  const orfs = findOrfs(fwd, { minAminoAcids: 2 });
  assert.equal(orfs.length, 1);
  assert.deepEqual(orfs[0], {
    start: 2,
    end: 14,
    strand: -1,
    frame: 2,
    lengthNt: 12,
    lengthAa: 3,
    protein: "MFG",
  });
});

test("circular ORF spanning the origin is found only when circular:true", () => {
  // len 18: head "TGCTAA" + filler "AAAAAA" + tail "ATGGCT".
  // The ATG at index 12 has no in-frame stop before the end (linear: nothing),
  // but wrapping the origin continues ATG GCT | TGC TAA = M A C * .
  // Forward coordinates: start 12, wraps to end 6 (end <= start signals a wrap).
  const circ = "TGCTAA" + "AAAAAA" + "ATGGCT";
  assert.deepEqual(findOrfs(circ, { minAminoAcids: 2, circular: false }), []);

  const orfs = findOrfs(circ, { minAminoAcids: 2, circular: true });
  assert.equal(orfs.length, 1);
  assert.deepEqual(orfs[0], {
    start: 12,
    end: 6,
    strand: 1,
    frame: 0,
    lengthNt: 12,
    lengthAa: 3,
    protein: "MAC",
  });
});

test("results are sorted and de-duplicated", () => {
  // Two non-overlapping plus-strand ORFs; expect ascending start order.
  // ORF A: ATG GCT TGC TAA  (M A C) at [0,12)
  // gap, then ORF B: ATG AAA TGC TAA (M K C) further along.
  const seq = "ATGGCTTGCTAA" + "CC" + "ATGAAATGCTAA";
  const orfs = findOrfs(seq, { minAminoAcids: 2 });
  assert.equal(orfs.length, 2);
  assert.deepEqual(
    orfs.map((o) => o.start),
    [0, 14],
  );
  assert.equal(orfs[0].protein, "MAC");
  assert.equal(orfs[1].protein, "MKC");
});
