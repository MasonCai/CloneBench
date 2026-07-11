// Basic melting-temperature (Tm) estimate for short oligos / a selected region.
//
// Two documented, parameter-free formulas (deliberately NOT nearest-neighbor —
// the UI labels this "basic", and a salt-corrected nearest-neighbor model is a
// planned upgrade that needs an authoritative fixture to validate against):
//   - Wallace rule (Marmur):      Tm = 2*(A+T) + 4*(G+C)        for N < 14
//   - "basic GC" formula:         Tm = 64.9 + 41*(GC-16.4)/N    for 14 <= N
//
// Returns null outside [minLen, maxLen], where a single Tm is not meaningful
// (Tm formulas are for primer-length oligos, not whole sequences). N counts
// only unambiguous bases (A/C/G/T); ambiguous N is excluded.
import { baseComposition } from "./baseComposition.js";

export const basicTm = (seq, { minLen = 6, maxLen = 50 } = {}) => {
  const { counts } = baseComposition(seq);
  const at = counts.A + counts.T;
  const gc = counts.G + counts.C;
  const n = at + gc;
  if (n < minLen || n > maxLen) return null;
  const tm = n < 14 ? 2 * at + 4 * gc : 64.9 + (41 * (gc - 16.4)) / n;
  return Math.round(tm * 10) / 10;
};
