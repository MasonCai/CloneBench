// Golden tests for the restriction digest engine (C cloning engine §2).
// node --test. Expected fragments / ends / renders are hand-derived from the
// cut geometry (see src/features/cloning/digest.js), not snapshots.
//
// Enzyme entries are inlined (mirroring the canonical src/features/enzymes
// table) so this test is decoupled from that dataset file: findCutSites only
// reads { site, cutTop, cutBottom }.
import assert from "node:assert/strict";
import { test } from "node:test";

import { digest } from "../../src/features/cloning/digest.js";
import {
  circularize,
  leftEnd,
  length,
  rightEnd,
  toString,
} from "../../src/features/cloning/dseq.js";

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
  KpnI: {
    name: "KpnI",
    site: "GGTACC",
    cutTop: 5,
    cutBottom: 1,
    overhang: "3'",
  },
  SmaI: {
    name: "SmaI",
    site: "CCCGGG",
    cutTop: 3,
    cutBottom: 3,
    overhang: "blunt",
  },
};

test("EcoRI on linear GAATTC -> the §1 worked-example fragments", () => {
  const frags = digest("GAATTC", ENZ.EcoRI);
  assert.equal(frags.length, 2);

  // left fragment "G" / "AATTC": blunt left, 5' AATT right.
  assert.equal(toString(frags[0]), "G\nCTTAA");
  assert.deepEqual(leftEnd(frags[0]), { kind: "blunt", seq: "" });
  assert.deepEqual(rightEnd(frags[0]), { kind: "5'", seq: "AATT" });
  assert.equal(frags[0].ends.left, null);
  assert.deepEqual(frags[0].ends.right, { enzyme: "EcoRI", pos: 1 });

  // right fragment "AATTC" / "G": 5' AATT left, blunt right.
  assert.equal(toString(frags[1]), "AATTC\n    G");
  assert.deepEqual(leftEnd(frags[1]), { kind: "5'", seq: "AATT" });
  assert.deepEqual(rightEnd(frags[1]), { kind: "blunt", seq: "" });
  assert.deepEqual(frags[1].ends.left, { enzyme: "EcoRI", pos: 1 });
  assert.equal(frags[1].ends.right, null);
});

test("blunt cutter (SmaI) on CCCGGG -> two blunt fragments", () => {
  const frags = digest("CCCGGG", ENZ.SmaI);
  assert.equal(frags.length, 2);
  assert.equal(toString(frags[0]), "CCC\nGGG");
  assert.equal(toString(frags[1]), "GGG\nCCC");
  for (const f of frags) {
    assert.equal(leftEnd(f).kind, "blunt");
    assert.equal(rightEnd(f).kind, "blunt");
  }
});

test("3' overhang cutter (KpnI) on GGTACC -> 3' GTAC ends", () => {
  const frags = digest("GGTACC", ENZ.KpnI);
  assert.equal(frags.length, 2);
  // "GGTAC" / "C": blunt left, 3' GTAC right.
  assert.deepEqual(rightEnd(frags[0]), { kind: "3'", seq: "GTAC" });
  assert.equal(toString(frags[0]), "GGTAC\nC");
  // "C" / "GGTAC": 3' GTAC left, blunt right.
  assert.deepEqual(leftEnd(frags[1]), { kind: "3'", seq: "GTAC" });
  assert.equal(toString(frags[1]), "    C\nCATGG");
});

test("single cutter linearizes a circle into one re-closable fragment", () => {
  // 15 bp circle with exactly one EcoRI site.
  const circ = { sequence: "GAATTCGGGCCCAAA", circular: true };
  const frags = digest(circ, ENZ.EcoRI);
  assert.equal(frags.length, 1);
  const lin = frags[0];
  assert.equal(lin.circular, false);
  assert.equal(length(lin), 15);
  // Both ends are the same EcoRI 5' AATT overhang -> the cut is reversible.
  assert.deepEqual(leftEnd(lin), { kind: "5'", seq: "AATT" });
  assert.deepEqual(rightEnd(lin), { kind: "5'", seq: "AATT" });
  // Round-trip: re-circularize the linearized molecule.
  const reclosed = circularize(lin);
  assert.equal(reclosed.circular, true);
  assert.equal(length(reclosed), 15);
});

test("double digest of a circle -> 2 fragments with cohesive EcoRI/BamHI ends", () => {
  //  0      6   9      15
  //  GAATTC AAA GGATCC AAA   (18 bp circle)
  const circ = { sequence: "GAATTCAAAGGATCCAAA", circular: true };
  const frags = digest(circ, [ENZ.EcoRI, ENZ.BamHI]);
  assert.equal(frags.length, 2);

  // fragment 0: EcoRI cut (top 1) .. BamHI cut (top 10), start 1.
  assert.equal(frags[0].start, 1);
  assert.deepEqual(leftEnd(frags[0]), { kind: "5'", seq: "AATT" });
  assert.deepEqual(rightEnd(frags[0]), { kind: "5'", seq: "GATC" });
  assert.equal(frags[0].ends.left.enzyme, "EcoRI");
  assert.equal(frags[0].ends.right.enzyme, "BamHI");

  // fragment 1: BamHI cut (top 10) .. EcoRI cut (origin-crossing), start 10.
  assert.equal(frags[1].start, 10);
  // watson wraps the origin: seq[10..17] + seq[0].
  assert.equal(frags[1].watson, "GATCCAAAG");
  assert.deepEqual(leftEnd(frags[1]), { kind: "5'", seq: "GATC" });
  assert.deepEqual(rightEnd(frags[1]), { kind: "5'", seq: "AATT" });
});

test("no recognition site -> the molecule is returned uncut", () => {
  const linear = digest("ATGCGTACGT", ENZ.EcoRI);
  assert.equal(linear.length, 1);
  assert.equal(linear[0].watson, "ATGCGTACGT");
  assert.equal(linear[0].circular, false);
  assert.deepEqual(linear[0].ends, { left: null, right: null });

  const circular = digest({ sequence: "ATGCGTAC", circular: true }, ENZ.EcoRI);
  assert.equal(circular.length, 1);
  assert.equal(circular[0].circular, true); // circularity preserved
});

test("digesting a linear molecule with existing overhangs is refused, not faked", () => {
  // A Dseq with a left 5' overhang (ovhg !== 0) is not a clean cut substrate.
  const overhung = { watson: "AATTC", crick: "G", ovhg: 4, circular: false };
  assert.throws(() => digest(overhung, ENZ.EcoRI), /already has overhangs/);
});
