// Sequence analysis utilities (Roadmap A4 / tool layer).
//
// Deterministic, dependency-light building blocks for the editor's stats panel
// and the GC-skew map track. Pure functions over a DNA string; every result is
// either an exact count (composition, GC%) or a clearly-documented standard
// formula (Tm, MW) so it can be golden-tested. Formula CHOICES are labeled —
// where a biologically "accurate" method (nearest-neighbor Tm) is a follow-up,
// that is stated rather than hidden behind a confident number.
import { normalizeSeq } from "../sequencing/circularAlign.js";

// Exact base composition. normalizeSeq yields only A/C/G/T/N (U→T, others
// dropped), so every counted base is one of the five keys.
export const baseComposition = (seq) => {
  const s = normalizeSeq(seq);
  const counts = { A: 0, C: 0, G: 0, T: 0, N: 0 };
  for (const b of s) counts[b] += 1;
  return { ...counts, length: s.length };
};

// GC fraction over unambiguous bases (N excluded from the denominator). 0 when
// there are no A/C/G/T bases.
export const gcContent = (seq) => {
  const { A, C, G, T } = baseComposition(seq);
  const denom = A + C + G + T;
  return denom ? (G + C) / denom : 0;
};

// Windowed GC skew (G−C)/(G+C) for a map track. Returns one point per window
// (non-overlapping), each { start, end, skew }; windows with no G/C report 0.
export const gcSkew = (seq, windowSize = 100) => {
  const s = normalizeSeq(seq);
  const win = Math.max(1, Math.floor(windowSize));
  const out = [];
  for (let start = 0; start < s.length; start += win) {
    const end = Math.min(start + win, s.length);
    let g = 0;
    let c = 0;
    for (let i = start; i < end; i++) {
      if (s[i] === "G") g += 1;
      else if (s[i] === "C") c += 1;
    }
    out.push({ start, end, skew: g + c ? (g - c) / (g + c) : 0 });
  }
  return out;
};

// Melting temperature.
// - Wallace rule (basic), valid for short oligos (< 14 nt): 2(A+T) + 4(G+C).
// - GC% method (Marmur–Doty form), for longer sequences:
//     64.9 + 41 * (G + C − 16.4) / length.
// Returns { tm, method }. These are standard ESTIMATES; a salt/concentration-
// aware nearest-neighbor model is the accurate follow-up (see ROADMAP §3 C).
export const meltingTemp = (seq) => {
  const { A, C, G, T, length } = baseComposition(seq);
  const n = A + C + G + T;
  if (!n) return { tm: 0, method: "none" };
  if (n < 14) return { tm: 2 * (A + T) + 4 * (G + C), method: "wallace" };
  return { tm: 64.9 + (41 * (G + C - 16.4)) / length, method: "gc" };
};

// Single-stranded DNA molecular weight (g/mol), standard oligo approximation:
//   MW = ΣnX·MW(dXMP) − 61.96   (anhydrous, accounts for the removed phosphates
//   on a 5'-OH oligo). Monophosphate residue masses below are the conventional
//   values used by oligo calculators. Ambiguous (N) bases are ignored.
const DNMP_MW = { A: 313.21, T: 304.2, C: 289.18, G: 329.21 };
export const molecularWeightSsDna = (seq) => {
  const { A, C, G, T } = baseComposition(seq);
  const n = A + C + G + T;
  if (!n) return 0;
  return A * DNMP_MW.A + T * DNMP_MW.T + C * DNMP_MW.C + G * DNMP_MW.G - 61.96;
};

// Convenience: a full stats summary for a sequence (panel-ready).
export const sequenceStats = (seq) => {
  const composition = baseComposition(seq);
  return {
    length: composition.length,
    composition,
    gcContent: gcContent(seq),
    meltingTemp: meltingTemp(seq),
    molecularWeight: molecularWeightSsDna(seq),
  };
};
