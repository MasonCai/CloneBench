// Sequence / motif search (Roadmap analysis layer — powers Find, motif
// annotation, primer-binding-site location). Pure and self-contained: the
// sequence helper comes from ./codonTable.js (my own analysis layer), NOT from
// the concurrently-edited sequencing layer.
//
// Finds every occurrence of an IUPAC `query` in a DNA `sequence`, on the
// forward strand and (optionally) the reverse strand, with circular
// origin-spanning support. Returns sorted { start, end, strand } ranges,
// 0-based half-open on the forward strand; for a reverse-strand hit `strand`
// is -1 but the coordinates are still forward-strand.
import { normalizeSeq } from "./codonTable.js";

// IUPAC code -> the set of concrete bases it matches.
const IUPAC = {
  A: "A",
  C: "C",
  G: "G",
  T: "T",
  R: "AG",
  Y: "CT",
  S: "GC",
  W: "AT",
  K: "GT",
  M: "AC",
  B: "CGT",
  D: "AGT",
  H: "ACT",
  V: "ACG",
  N: "ACGT",
};
// IUPAC complement (preserves ambiguity), for reverse-strand search.
const IUPAC_COMP = {
  A: "T",
  T: "A",
  C: "G",
  G: "C",
  R: "Y",
  Y: "R",
  S: "S",
  W: "W",
  K: "M",
  M: "K",
  B: "V",
  D: "H",
  H: "D",
  V: "B",
  N: "N",
};

// Normalize a query: uppercase, U->T, keep IUPAC codes (unlike a sequence,
// which is collapsed to A/C/G/T/N). Anything not an IUPAC code is dropped.
const normalizeQuery = (q) =>
  String(q ?? "")
    .toUpperCase()
    .replace(/U/g, "T")
    .replace(/[^ACGTRYSWKMBDHVN]/g, "");

const reverseComplementQuery = (q) =>
  q
    .split("")
    .reverse()
    .map((c) => IUPAC_COMP[c] || "N")
    .join("");

// Does sequence base `seqBase` (A/C/G/T/N) satisfy query code `code`? An N in the
// SEQUENCE matches nothing (don't over-report on ambiguous template).
const baseMatches = (code, seqBase) => {
  if (seqBase === "N") return false;
  const allowed = IUPAC[code];
  return allowed ? allowed.indexOf(seqBase) !== -1 : false;
};

const matchesAt = (seq, pattern, start, circular) => {
  const n = seq.length;
  for (let k = 0; k < pattern.length; k++) {
    let idx = start + k;
    if (idx >= n) {
      if (!circular) return false;
      idx -= n;
    }
    if (!baseMatches(pattern[k], seq[idx])) return false;
  }
  return true;
};

// findMatches(sequence, query, { circular, bothStrands }) -> sorted matches.
export const findMatches = (
  sequence,
  query,
  { circular = false, bothStrands = true } = {},
) => {
  const seq = normalizeSeq(sequence);
  const q = normalizeQuery(query);
  const n = seq.length;
  const L = q.length;
  if (!n || !L) return [];
  // A query longer than the whole molecule has no discrete occurrence in EITHER
  // topology — a circular molecule is still only `n` distinct bases around, and
  // matchesAt only unwraps once, so an over-length circular query was undefined
  // behavior. Guard both.
  if (L > n) return [];

  const lastStart = circular ? n - 1 : n - L;
  const matches = [];

  for (let i = 0; i <= lastStart; i++) {
    if (matchesAt(seq, q, i, circular)) {
      matches.push({
        start: i,
        end: (i + L) % n || (circular ? 0 : n),
        strand: 1,
      });
    }
  }
  if (bothStrands) {
    const rc = reverseComplementQuery(q);
    // Skip the reverse pass for a palindrome (it would re-report the same
    // physical sites on the opposite strand).
    if (rc !== q) {
      for (let i = 0; i <= lastStart; i++) {
        if (matchesAt(seq, rc, i, circular)) {
          matches.push({
            start: i,
            end: (i + L) % n || (circular ? 0 : n),
            strand: -1,
          });
        }
      }
    }
  }

  matches.sort((a, b) => a.start - b.start || b.strand - a.strand);
  return matches;
};

export const countMatches = (sequence, query, opts) =>
  findMatches(sequence, query, opts).length;
