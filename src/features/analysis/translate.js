// Codon translation (Roadmap "ORF/翻译"). Pure functions over a DNA/RNA string
// using the standard genetic code. Every codon -> one-letter amino acid; a stop
// codon -> "*"; a codon containing an N (ambiguous) -> "X". A trailing partial
// codon (length not a multiple of 3) is dropped, matching the convention used
// by SnapGene/EMBOSS so frame boundaries stay exact.
import {
  normalizeSeq,
  reverseComplement,
  STANDARD_CODON_TABLE,
} from "./codonTable.js";

// Translate a single codon. Codons with an N (or any base not in the table)
// translate to "X" — never silently to a real amino acid.
const translateCodon = (codon) => STANDARD_CODON_TABLE[codon] ?? "X";

// Translate `seq` starting at `frame` (0, 1, or 2 — an offset in nucleotides).
// Returns the protein string. Handles lowercase / U / junk via normalizeSeq.
export const translate = (seq, { frame = 0 } = {}) => {
  const s = normalizeSeq(seq);
  const offset = ((frame % 3) + 3) % 3; // tolerate any integer frame
  let protein = "";
  for (let i = offset; i + 3 <= s.length; i += 3) {
    protein += translateCodon(s.slice(i, i + 3));
  }
  return protein;
};

// Translate all six reading frames: the three forward frames on the given
// strand and the three frames of its reverse complement. Each entry is
// { frame (0|1|2), strand (1|-1), protein }. The protein for a minus-strand
// frame reads 5'->3' along the reverse-complement strand (standard convention).
export const translateFrames = (seq) => {
  const fwd = normalizeSeq(seq);
  const rev = reverseComplement(fwd);
  const frames = [];
  for (let frame = 0; frame < 3; frame++) {
    frames.push({ frame, strand: 1, protein: translate(fwd, { frame }) });
  }
  for (let frame = 0; frame < 3; frame++) {
    frames.push({ frame, strand: -1, protein: translate(rev, { frame }) });
  }
  return frames;
};
