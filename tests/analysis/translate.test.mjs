// Golden tests for the translation engine (node --test). Expected proteins are
// hand-derived from the NCBI standard genetic code (transl_table=1),
// independent of the implementation.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  normalizeSeq,
  reverseComplement,
  STANDARD_CODON_TABLE,
  START_CODONS,
  STOP_CODONS,
} from "../../src/features/analysis/codonTable.js";
import {
  translate,
  translateFrames,
} from "../../src/features/analysis/translate.js";

test("the standard codon table has all 64 codons", () => {
  assert.equal(Object.keys(STANDARD_CODON_TABLE).length, 64);
  // Every codon is a 3-letter A/C/G/T string mapping to a single character.
  for (const [codon, aa] of Object.entries(STANDARD_CODON_TABLE)) {
    assert.match(codon, /^[ACGT]{3}$/);
    assert.equal(aa.length, 1);
  }
});

test("hand-checked codon assignments (start, stops, a few sense codons)", () => {
  assert.equal(STANDARD_CODON_TABLE.ATG, "M");
  assert.equal(STANDARD_CODON_TABLE.TGG, "W");
  assert.equal(STANDARD_CODON_TABLE.GGG, "G");
  assert.equal(STANDARD_CODON_TABLE.TAA, "*");
  assert.equal(STANDARD_CODON_TABLE.TAG, "*");
  assert.equal(STANDARD_CODON_TABLE.TGA, "*");
  // Start / stop sets.
  assert.deepEqual(START_CODONS, ["ATG"]);
  assert.deepEqual(STOP_CODONS, ["TAA", "TAG", "TGA"]);
});

test("translate: ATG ACG TAA -> MT* (hand-derived)", () => {
  assert.equal(translate("ATGACGTAA"), "MT*");
});

test("translate is robust to lowercase, RNA (U), and junk", () => {
  // lowercase + U->T must give the same protein as the DNA form.
  assert.equal(translate("augacguaa"), "MT*");
  assert.equal(translate("AUGACGUAA"), "MT*");
  // Whitespace / gaps are stripped before framing.
  assert.equal(translate("ATG ACG TAA"), "MT*");
});

test("translate drops an incomplete trailing codon", () => {
  // ATG GC  -> only ATG is a full codon; the trailing "GC" is dropped.
  assert.equal(translate("ATGGC"), "M");
  assert.equal(translate("ATGGCA" + "TT"), "MA");
});

test("translate respects the reading frame offset", () => {
  // CC | ATG GCT TGC TAA | GG  -> frame 2 reads ATG GCT TGC TAA = MAC*
  assert.equal(translate("CCATGGCTTGCTAAGG", { frame: 2 }), "MAC*");
  assert.equal(
    translate("CCATGGCTTGCTAAGG", { frame: 0 }),
    translate("CCATGGCTTGCTAAGG"),
  );
});

test("codons containing N translate to X (never a silent amino acid)", () => {
  assert.equal(translate("ATGNNNTAA"), "MX*");
});

test("translateFrames returns 3 forward + 3 reverse frames", () => {
  const seq = "ATGACGTAA";
  const frames = translateFrames(seq);
  assert.equal(frames.length, 6);
  const fwd = frames.filter((f) => f.strand === 1);
  const rev = frames.filter((f) => f.strand === -1);
  assert.equal(fwd.length, 3);
  assert.equal(rev.length, 3);
  // Forward frame 0 is the straight translation.
  assert.equal(fwd.find((f) => f.frame === 0).protein, "MT*");
  // Reverse frame 0 translates the reverse complement from its 5' end.
  assert.equal(
    rev.find((f) => f.frame === 0).protein,
    translate(reverseComplement(seq)),
  );
});

test("normalizeSeq / reverseComplement helpers are self-contained and correct", () => {
  // uppercase, U->T, then drop only non-ACGTN chars (space and '-' here).
  assert.equal(normalizeSeq("aug c-N"), "ATGCN");
  assert.equal(reverseComplement("ATGC"), "GCAT");
  // U->T and junk stripping happen before complementing.
  assert.equal(reverseComplement("aug c"), "GCAT");
  // N is its own complement.
  assert.equal(reverseComplement("AANTT"), "AANTT");
});
