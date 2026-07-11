import assert from "node:assert/strict";
import { test } from "node:test";

import {
  normalizeSeq,
  reverseComplement,
} from "../../src/features/analysis/codonTable.js";

test("normalizeSeq: uppercase, U->T, drop non-ACGTN", () => {
  assert.equal(normalizeSeq("aug-c9 "), "ATGC");
  assert.equal(normalizeSeq("ACGTN"), "ACGTN");
  assert.equal(normalizeSeq("ryswkm"), ""); // ambiguity codes other than N dropped
  assert.equal(normalizeSeq(""), "");
  assert.equal(normalizeSeq(null), "");
});

test("reverseComplement: A<->T, C<->G, reversed", () => {
  // ATGC -> complement TACG -> reverse GCAT
  assert.equal(reverseComplement("ATGC"), "GCAT");
  // AATTCCGG -> complement TTAAGGCC -> reverse CCGGAATT
  assert.equal(reverseComplement("AATTCCGG"), "CCGGAATT");
});

test("reverseComplement: N is its own complement", () => {
  // ATGCN -> complement TACGN -> reverse NGCAT
  assert.equal(reverseComplement("ATGCN"), "NGCAT");
});

test("reverseComplement: normalizes RNA/lowercase/junk first", () => {
  assert.equal(reverseComplement("augc"), "GCAT"); // U->T -> ATGC -> GCAT
  assert.equal(reverseComplement("a-t g c"), "GCAT");
  assert.equal(reverseComplement(""), "");
});

test("reverseComplement is an involution on the normalized alphabet", () => {
  const s = "ATGCGGATTACANNGC";
  assert.equal(reverseComplement(reverseComplement(s)), normalizeSeq(s));
});
