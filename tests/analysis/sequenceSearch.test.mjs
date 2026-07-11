// Golden tests for sequence/motif search (node --test). Expected match ranges
// are hand-derived from the input strings, independent of the code.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  countMatches,
  findMatches,
} from "../../src/features/analysis/sequenceSearch.js";

test("forward exact match (single strand)", () => {
  // GAATTC sits at index 2 of AAGAATTCAA
  assert.deepEqual(
    findMatches("AAGAATTCAA", "GAATTC", { bothStrands: false }),
    [{ start: 2, end: 8, strand: 1 }],
  );
  assert.deepEqual(findMatches("AAAAAA", "GAATTC"), []);
  // a query longer than a linear sequence cannot match
  assert.deepEqual(findMatches("AAA", "GAATTC"), []);
});

test("non-palindromic query is found on both strands", () => {
  // ATGC at [0,4) forward; its rev-comp GCAT at [4,8) -> reverse strand
  assert.deepEqual(findMatches("ATGCGCAT", "ATGC"), [
    { start: 0, end: 4, strand: 1 },
    { start: 4, end: 8, strand: -1 },
  ]);
});

test("IUPAC ambiguity codes in the query match the right bases", () => {
  // GANTC (N = any) matches GAATC at index 2 of TTGAATCTT
  assert.deepEqual(findMatches("TTGAATCTT", "GANTC", { bothStrands: false }), [
    { start: 2, end: 7, strand: 1 },
  ]);
  // case / U normalization: lowercase rna query still matches
  assert.equal(countMatches("TTGAATCTT", "gaNuc", { bothStrands: false }), 1);
});

test("circular: a query spanning the origin is found", () => {
  // ATTCAAAAGA (len 10): GAATTC starts at 8 and wraps (8,9,0,1,2,3)
  assert.deepEqual(
    findMatches("ATTCAAAAGA", "GAATTC", { circular: true, bothStrands: false }),
    [{ start: 8, end: 4, strand: 1 }],
  );
  // linear: the same wrapping occurrence is NOT a match
  assert.deepEqual(
    findMatches("ATTCAAAAGA", "GAATTC", { circular: false }),
    [],
  );
});

test("a query longer than the molecule never matches (linear OR circular)", () => {
  // L (6) > n (4): no discrete occurrence, both topologies, both strands.
  assert.deepEqual(findMatches("ATAT", "ATATAT", { circular: true }), []);
  assert.deepEqual(findMatches("ATAT", "ATATAT", { circular: false }), []);
  assert.deepEqual(
    findMatches("ATAT", "ATATAT", { circular: true, bothStrands: true }),
    [],
  );
  // L == n is still allowed (the whole circle as a motif).
  assert.equal(
    countMatches("ATAT", "ATAT", { circular: true, bothStrands: false }) > 0,
    true,
  );
});
