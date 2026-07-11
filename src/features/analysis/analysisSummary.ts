// Lightweight at-a-glance analysis for the persistent editor side panel. Unlike
// the full Analysis dialog (which also scans 48 enzymes, finds all ORFs, builds
// the composition / GC-skew / restriction tables), this computes only the cheap
// headline numbers so it can recompute live as the sequence is edited without
// jank. The full analysis stays one click away in the dialog.
import { dnaMass } from "./dnaMass.js";
import { findOrfs } from "./orfFinder.js";

export type AnalysisSummary = {
  length: number;
  dsDa: number;
  gcPercent: number;
  orfCount: number;
};

const gcPercent = (seq: string): number => {
  let gc = 0;
  let n = 0;
  for (const b of seq.toUpperCase()) {
    if (b === "G" || b === "C") {
      gc += 1;
      n += 1;
    } else if (b === "A" || b === "T" || b === "U") {
      n += 1;
    }
  }
  return n ? Math.round((gc / n) * 1000) / 10 : 0;
};

export const analyzeSummary = (
  seq: string,
  circular: boolean,
): AnalysisSummary => ({
  length: seq.length,
  dsDa: seq ? (dnaMass(seq).dsDa as number) : 0,
  gcPercent: gcPercent(seq),
  orfCount: seq ? findOrfs(seq, { minAminoAcids: 30, circular }).length : 0,
});
