// Per-base composition over the analysis alphabet (A/C/G/T, plus N for
// ambiguous positions). Self-contained: reuses normalizeSeq from codonTable.js
// (uppercase, RNA U -> DNA T, drops anything outside A/C/G/T/N), so RNA, mixed
// case, gaps and other junk are handled consistently with the rest of the
// analysis layer — and it has no dependency on the sequencing engine.
import { normalizeSeq } from "./codonTable.js";

// baseComposition(seq) -> { total, counts:{A,C,G,T,N}, fractions:{A,C,G,T,N} }
// `total` is the normalized length; fractions are 0..1 and sum to 1 (0 for an
// empty sequence, never NaN).
export const baseComposition = (seq) => {
  const s = normalizeSeq(seq);
  const counts = { A: 0, C: 0, G: 0, T: 0, N: 0 };
  for (const b of s) {
    if (b in counts) counts[b] += 1;
  }
  const total = s.length;
  const frac = (n) => (total ? n / total : 0);
  return {
    total,
    counts,
    fractions: {
      A: frac(counts.A),
      C: frac(counts.C),
      G: frac(counts.G),
      T: frac(counts.T),
      N: frac(counts.N),
    },
  };
};
