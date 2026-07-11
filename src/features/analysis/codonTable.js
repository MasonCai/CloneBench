// Standard genetic code + self-contained sequence helpers (Roadmap "ORF/翻译").
//
// This is the accuracy-gated analysis layer, so the codon table below is the
// NCBI standard code (transl_table=1) written out explicitly and verified by
// hand against the standard amino-acid assignments — not generated, so the
// golden tests can compare against an independent source of truth.
//
// Self-contained on purpose: `normalizeSeq` and `reverseComplement` are defined
// here (tiny, dependency-free) rather than imported from the sequencing layer,
// so the whole analysis engine can be built and tested in isolation.

// All 64 DNA codons -> one-letter amino acid; "*" marks a stop codon.
// Ordered by first/second/third base (T, C, A, G) — the conventional layout —
// so it is easy to eyeball against a printed codon chart.
export const STANDARD_CODON_TABLE = {
  // TT*           TC* (Ser)      TA*            TG*
  TTT: "F",
  TCT: "S",
  TAT: "Y",
  TGT: "C",
  TTC: "F",
  TCC: "S",
  TAC: "Y",
  TGC: "C",
  TTA: "L",
  TCA: "S",
  TAA: "*",
  TGA: "*",
  TTG: "L",
  TCG: "S",
  TAG: "*",
  TGG: "W",
  // CT* (Leu)     CC* (Pro)      CA*            CG* (Arg)
  CTT: "L",
  CCT: "P",
  CAT: "H",
  CGT: "R",
  CTC: "L",
  CCC: "P",
  CAC: "H",
  CGC: "R",
  CTA: "L",
  CCA: "P",
  CAA: "Q",
  CGA: "R",
  CTG: "L",
  CCG: "P",
  CAG: "Q",
  CGG: "R",
  // AT*           AC* (Thr)      AA*            AG*
  ATT: "I",
  ACT: "T",
  AAT: "N",
  AGT: "S",
  ATC: "I",
  ACC: "T",
  AAC: "N",
  AGC: "S",
  ATA: "I",
  ACA: "T",
  AAA: "K",
  AGA: "R",
  ATG: "M",
  ACG: "T",
  AAG: "K",
  AGG: "R",
  // GT* (Val)     GC* (Ala)      GA*            GG* (Gly)
  GTT: "V",
  GCT: "A",
  GAT: "D",
  GGT: "G",
  GTC: "V",
  GCC: "A",
  GAC: "D",
  GGC: "G",
  GTA: "V",
  GCA: "A",
  GAA: "E",
  GGA: "G",
  GTG: "V",
  GCG: "A",
  GAG: "E",
  GGG: "G",
};

// Initiator and terminator codons for the standard code. Only the canonical
// ATG start is used here; alternative starts (GTG/TTG) are a documented
// follow-up and deliberately NOT included so ORF calls stay unambiguous.
export const START_CODONS = ["ATG"];
export const STOP_CODONS = ["TAA", "TAG", "TGA"];

// Normalize a raw sequence to the analysis alphabet: uppercase, RNA U -> DNA T,
// and drop anything that is not A/C/G/T/U/N (whitespace, gaps, IUPAC ambiguity
// codes other than N, digits). N is preserved so ambiguous positions survive;
// translation maps any codon containing N to "X".
export const normalizeSeq = (seq) =>
  String(seq ?? "")
    .toUpperCase()
    .replace(/U/g, "T")
    .replace(/[^ACGTN]/g, "");

// Reverse complement over the normalized alphabet. N is its own complement.
const COMPLEMENT = { A: "T", T: "A", C: "G", G: "C", N: "N" };
export const reverseComplement = (seq) => {
  const s = normalizeSeq(seq);
  let out = "";
  for (let i = s.length - 1; i >= 0; i--) out += COMPLEMENT[s[i]];
  return out;
};
