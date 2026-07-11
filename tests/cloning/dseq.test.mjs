// Golden tests for the Dseq dsDNA model (C cloning engine §1) — node --test.
//
// The §1 hard acceptance is the EcoRI G^AATTC worked example: both fragments
// must render and report exactly a 5' "AATT" overhang. Expected ends, lengths
// and ASCII renders below are hand-derived from the duplex geometry (see the
// CONVENTION block in src/features/cloning/dseq.js), not snapshots.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  circularize,
  fromBlunt,
  fromOverhangs,
  leftEnd,
  length,
  reverseComplement,
  rightEnd,
  toString,
} from "../../src/features/cloning/dseq.js";

test("fromBlunt: complementary strands, blunt both ends, full length", () => {
  const d = fromBlunt("ATGCGT");
  assert.equal(d.watson, "ATGCGT");
  assert.equal(d.crick, "ACGCAT"); // reverseComplement(ATGCGT)
  assert.equal(d.ovhg, 0);
  assert.equal(d.circular, false);
  assert.deepEqual(leftEnd(d), { kind: "blunt", seq: "" });
  assert.deepEqual(rightEnd(d), { kind: "blunt", seq: "" });
  assert.equal(length(d), 6);
  assert.equal(toString(d), "ATGCGT\nTACGCA"); // bottom = reverse(crick)
});

test("fromBlunt normalizes (lowercase / U / whitespace)", () => {
  const d = fromBlunt("aug c");
  assert.equal(d.watson, "ATGC");
  assert.equal(d.crick, "GCAT");
});

// --- EcoRI G^AATTC: the §1 worked example (both ends are 5' "AATT") ---------
// Cutting blunt ...G AATTC... yields:
//   left fragment : watson "G",     crick "AATTC"  -> blunt left, 5' "AATT" right
//   right fragment: watson "AATTC", crick "G"      -> 5' "AATT" left, blunt right
const ecoriLeft = fromOverhangs("G", "AATTC", 0);
const ecoriRight = fromOverhangs("AATTC", "G", 4);

test("EcoRI right fragment: 5' AATT overhang on the left, blunt right", () => {
  assert.deepEqual(leftEnd(ecoriRight), { kind: "5'", seq: "AATT" });
  assert.deepEqual(rightEnd(ecoriRight), { kind: "blunt", seq: "" });
  assert.equal(length(ecoriRight), 5);
  //   AATTC      (watson, 5'->3')
  //       G      (reverse(crick), the G pairs watson's C; AATT unpaired = 5' ovhg)
  assert.equal(toString(ecoriRight), "AATTC\n    G");
});

test("EcoRI left fragment: blunt left, 5' AATT overhang on the right", () => {
  assert.deepEqual(leftEnd(ecoriLeft), { kind: "blunt", seq: "" });
  assert.deepEqual(rightEnd(ecoriLeft), { kind: "5'", seq: "AATT" });
  assert.equal(length(ecoriLeft), 5);
  //   G
  //   CTTAA      (reverse(crick) = reverse("AATTC"); CTTA unpaired on right)
  assert.equal(toString(ecoriLeft), "G\nCTTAA");
});

test("the two EcoRI fragments are reverse complements of each other", () => {
  assert.deepEqual(reverseComplement(ecoriRight), ecoriLeft);
  assert.deepEqual(reverseComplement(ecoriLeft), ecoriRight);
});

// --- KpnI GGTAC^C: a 3' overhang ("GTAC") example --------------------------
// left fragment : watson "GGTAC", crick "C"      -> blunt left, 3' "GTAC" right
// right fragment: watson "C",     crick "GGTAC"  -> 3' "GTAC" left, blunt right
const kpniLeft = fromOverhangs("GGTAC", "C", 0);
const kpniRight = fromOverhangs("C", "GGTAC", -4);

test("KpnI 3' overhangs are reported with the right kind and sequence", () => {
  assert.deepEqual(rightEnd(kpniLeft), { kind: "3'", seq: "GTAC" });
  assert.deepEqual(leftEnd(kpniLeft), { kind: "blunt", seq: "" });
  assert.deepEqual(leftEnd(kpniRight), { kind: "3'", seq: "GTAC" });
  assert.deepEqual(rightEnd(kpniRight), { kind: "blunt", seq: "" });
  //       C         (watson, recessed left)
  //   CATGG         (reverse(crick) = reverse("GGTAC"); CATG = 3' ovhg on left)
  assert.equal(toString(kpniRight), "    C\nCATGG");
  // 3' overhang fragments are also reverse complements of each other.
  assert.deepEqual(reverseComplement(kpniLeft), kpniRight);
});

test("fromOverhangs rejects a non-complementary paired region", () => {
  // watson[1]=T would have to pair crick's A, but crick gives G here.
  assert.throws(() => fromOverhangs("ATG", "CGT", 0), /not complementary/);
});

test("reverseComplement is involutive", () => {
  for (const d of [
    ecoriLeft,
    ecoriRight,
    kpniLeft,
    kpniRight,
    fromBlunt("ACGTACGT"),
  ]) {
    assert.deepEqual(reverseComplement(reverseComplement(d)), d);
  }
});

// --- circularize -----------------------------------------------------------
test("circularize: blunt molecule closes into a circle", () => {
  const lin = fromBlunt("ATGCGTAC");
  const circ = circularize(lin);
  assert.equal(circ.circular, true);
  assert.equal(circ.ovhg, 0);
  assert.equal(circ.watson, "ATGCGTAC");
  assert.equal(circ.crick, "GTACGCAT"); // reverseComplement(watson)
  assert.equal(length(circ), 8);
  assert.equal(leftEnd(circ), null); // circles have no ends
  assert.equal(rightEnd(circ), null);
});

test("circularize: matching cohesive ends close (EcoRI-linearized vector)", () => {
  // 5' "AATT" on the left and 5' "AATT" on the right -> self-compatible.
  // watson "AATTCGCG" (left AATT protrudes), crick "AATTCGCG" (right AATT
  // protrudes); the shared 4-nt overhang is counted once -> 8 bp circle.
  const lin = fromOverhangs("AATTCGCG", "AATTCGCG", 4);
  assert.deepEqual(leftEnd(lin), { kind: "5'", seq: "AATT" });
  assert.deepEqual(rightEnd(lin), { kind: "5'", seq: "AATT" });
  const circ = circularize(lin);
  assert.equal(circ.circular, true);
  assert.equal(circ.watson, "AATTCGCG");
  assert.equal(circ.crick, "CGCGAATT"); // reverseComplement(watson)
  assert.equal(length(circ), 8);
});

test("circularize: incompatible ends throw", () => {
  // 5' overhang on the left but a blunt right end -> cannot self-ligate.
  const lin = fromOverhangs("AATTCG", "CG", 4);
  assert.deepEqual(leftEnd(lin), { kind: "5'", seq: "AATT" });
  assert.deepEqual(rightEnd(lin), { kind: "blunt", seq: "" });
  assert.throws(() => circularize(lin), /not self-compatible/);
});

test("circularize on an already-circular molecule is a no-op", () => {
  const circ = circularize(fromBlunt("ATGC"));
  assert.equal(circularize(circ), circ);
});
