// GC map-track data (Roadmap B / map-priority — a circular-map GC ring like
// SnapGene's). Produces renderable per-window series for two standard tracks:
//   - GC CONTENT: the (G+C) fraction in each window.
//   - CUMULATIVE GC SKEW: the running sum of per-window (G-C)/(G+C); its global
//     min/max classically mark the replication origin / terminus.
// Distinct from sequenceStats.gcSkew (which is the per-window skew value).
//
// Pure and self-contained: reuses normalizeSeq from ./codonTable.js (my analysis
// layer), NOT the concurrently-edited sequencing layer. Windows are
// non-overlapping; the trailing partial window is included so the track spans
// the whole sequence.
import { normalizeSeq } from "./codonTable.js";

// Resolve a usable window size. Math.max(1, Math.floor(windowSize)) clamps 0,
// negatives and fractions, but NaN slips through (Math.max(1, NaN) === NaN),
// which would yield a degenerate window with end === NaN. Fall back to the
// default 100 for any non-finite input.
const clampWindow = (windowSize) =>
  Number.isFinite(windowSize) ? Math.max(1, Math.floor(windowSize)) : 100;

const countGC = (s, start, end) => {
  let g = 0;
  let c = 0;
  let at = 0;
  for (let i = start; i < end; i++) {
    const b = s[i];
    if (b === "G") g += 1;
    else if (b === "C") c += 1;
    else if (b === "A" || b === "T") at += 1;
  }
  return { g, c, at };
};

// gcContentTrack(seq, { windowSize }) -> [{ start, end, gc }] with gc the
// (G+C) fraction over unambiguous bases in the window (0 when none).
export const gcContentTrack = (seq, { windowSize = 100 } = {}) => {
  const s = normalizeSeq(seq);
  const win = clampWindow(windowSize);
  const out = [];
  for (let start = 0; start < s.length; start += win) {
    const end = Math.min(start + win, s.length);
    const { g, c, at } = countGC(s, start, end);
    const denom = g + c + at;
    out.push({ start, end, gc: denom ? (g + c) / denom : 0 });
  }
  return out;
};

// cumulativeGcSkew(seq, { windowSize }) -> [{ end, cumulative }] where
// `cumulative` is the running sum of per-window (G-C)/(G+C) (a window with no
// G/C contributes 0). The series starts at 0 and the running total walks it.
export const cumulativeGcSkew = (seq, { windowSize = 100 } = {}) => {
  const s = normalizeSeq(seq);
  const win = clampWindow(windowSize);
  const out = [];
  let running = 0;
  for (let start = 0; start < s.length; start += win) {
    const end = Math.min(start + win, s.length);
    const { g, c } = countGC(s, start, end);
    running += g + c ? (g - c) / (g + c) : 0;
    out.push({ end, cumulative: running });
  }
  return out;
};
