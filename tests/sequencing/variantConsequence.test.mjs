// Item 2 golden fixtures: amino-acid consequence of verification variants.
// Hand-verified against the standard genetic code. Covers + and - strand,
// all three codon positions, codonStart offset, indels (frameshift vs in-frame),
// and noncoding. The minus-strand reference is built with the repo's trusted
// reverseComplement so the coding sequence is known by construction.

import assert from "node:assert/strict";
import test from "node:test";

import { reverseComplement } from "../../src/features/analysis/codonTable.js";
import {
  annotateVariantConsequences,
  cdsFeaturesFromSequenceData,
  variantConsequence,
} from "../../src/features/sequencing/variantConsequence.js";

// + strand ORF: ATG AAA CCC GGG TTT TAA  -> M K P G F *
const PLUS = "ATGAAACCCGGGTTTTAA";
const PLUS_CDS = { name: "orf", start: 0, end: 17, strand: 1, codonStart: 0 };
const cq = (ref, cds, v) =>
  variantConsequence(ref, cds, v, { circular: false });

test("SNV missense: AAA->AGA gives K2R", () => {
  const c = cq(PLUS, PLUS_CDS, { type: "snv", refPos: 4, ref: "A", read: "G" });
  assert.equal(c.consequence, "missense");
  assert.equal(c.residue, 2);
  assert.equal(c.refAa, "K");
  assert.equal(c.altAa, "R");
});

test("SNV synonymous: CCC->CCT stays Pro (residue 3)", () => {
  const c = cq(PLUS, PLUS_CDS, { type: "snv", refPos: 8, ref: "C", read: "T" });
  assert.equal(c.consequence, "synonymous");
  assert.equal(c.residue, 3);
  assert.equal(c.refAa, "P");
  assert.equal(c.altAa, "P");
});

test("SNV nonsense: AAA->TAA introduces a stop at residue 2", () => {
  const c = cq(PLUS, PLUS_CDS, { type: "snv", refPos: 3, ref: "A", read: "T" });
  assert.equal(c.consequence, "nonsense");
  assert.equal(c.residue, 2);
  assert.equal(c.altAa, "*");
});

test("SNV at the start codon is start_lost", () => {
  const c = cq(PLUS, PLUS_CDS, { type: "snv", refPos: 0, ref: "A", read: "C" });
  assert.equal(c.consequence, "start_lost");
  assert.equal(c.residue, 1);
});

test("insertion of 1 base is a frameshift", () => {
  const c = cq(PLUS, PLUS_CDS, { type: "insertion", refPos: 6, bases: "A" });
  assert.equal(c.consequence, "frameshift");
  assert.equal(c.residue, 3);
});

test("deletion of 3 bases is an in-frame indel", () => {
  const c = cq(PLUS, PLUS_CDS, { type: "deletion", refPos: 6, bases: "CCC" });
  assert.equal(c.consequence, "inframe_indel");
});

test("variant outside the CDS is noncoding", () => {
  const small = { name: "orf", start: 0, end: 8, strand: 1, codonStart: 0 };
  const c = cq(PLUS, small, { type: "snv", refPos: 12, ref: "T", read: "A" });
  assert.equal(c.region, "noncoding");
});

test("codonStart offset shifts the reading frame", () => {
  // "GG" + ATG AAA TAA ; codonStart 2 skips the GG.
  const ref = `GG${"ATGAAATAA"}`;
  const cds = {
    name: "orf",
    start: 0,
    end: ref.length - 1,
    strand: 1,
    codonStart: 2,
  };
  // refPos 5 is the 1st base of codon 2 (AAA); A->T makes a stop.
  const c = cq(ref, cds, { type: "snv", refPos: 5, ref: "A", read: "T" });
  assert.equal(c.consequence, "nonsense");
  assert.equal(c.residue, 2);
});

test("minus-strand CDS reads the reverse-complement frame (K2R)", () => {
  // Coding (5'->3') is ATG AAA TAA; the + strand is its reverse complement.
  const ref = reverseComplement("ATGAAATAA");
  const cds = {
    name: "orf",
    start: 0,
    end: ref.length - 1,
    strand: -1,
    codonStart: 0,
  };
  // + read C -> coding base G at codon-2 position 1 -> AGA (Arg).
  const c = cq(ref, cds, { type: "snv", refPos: 4, ref: "T", read: "C" });
  assert.equal(c.consequence, "missense");
  assert.equal(c.residue, 2);
  assert.equal(c.refAa, "K");
  assert.equal(c.altAa, "R");
});

test("cdsFeaturesFromSequenceData reads the bio-parsers array shape", () => {
  // 0-based inclusive start/end, strand 1/-1 — verified against bio-parsers.
  const json = JSON.stringify({
    features: [
      { type: "CDS", strand: 1, name: "fwd", start: 0, end: 8 },
      { type: "CDS", strand: -1, name: "rev", start: 9, end: 17 },
      { type: "misc_feature", strand: 1, name: "ori", start: 0, end: 4 },
    ],
  });
  const cds = cdsFeaturesFromSequenceData(json);
  assert.equal(cds.length, 2);
  assert.deepEqual(cds[0], {
    name: "fwd",
    start: 0,
    end: 8,
    strand: 1,
    codonStart: 0,
  });
  assert.equal(cds[1].strand, -1);
});

test("cdsFeaturesFromSequenceData reads OVE's id-keyed object + codon_start", () => {
  const json = JSON.stringify({
    features: {
      a1: {
        type: "CDS",
        strand: 1,
        name: "orf",
        start: 2,
        end: 19,
        notes: { codon_start: ["2"] },
      },
    },
  });
  const cds = cdsFeaturesFromSequenceData(json);
  assert.equal(cds.length, 1);
  assert.equal(cds[0].codonStart, 1); // 1-based "2" -> 0-based 1
});

test("cdsFeaturesFromSequenceData tolerates junk", () => {
  assert.deepEqual(cdsFeaturesFromSequenceData("not json"), []);
  assert.deepEqual(cdsFeaturesFromSequenceData("{}"), []);
});

test("annotateVariantConsequences picks the containing CDS, else noncoding", () => {
  const out = annotateVariantConsequences(
    PLUS,
    [{ name: "orf", start: 0, end: 8, strand: 1, codonStart: 0 }],
    [
      { type: "snv", refPos: 4, ref: "A", read: "G" },
      { type: "snv", refPos: 15, ref: "T", read: "A" },
    ],
    { circular: false },
  );
  assert.equal(out[0].consequence.consequence, "missense");
  assert.equal(out[1].consequence.region, "noncoding");
});
