// Project-authored synthetic chromatogram data for the clearly-labelled editor
// demo. This is UI scaffolding, never instrument evidence and never exported as
// AB1. Real files still go through parseSequencingFiles -> ab1ToJson.

import { normalizeSeq } from "./circularAlign.js";

const TRACE_CURVE = Object.freeze([0, 120, 520, 1200, 520, 120, 0]);
const BASES = Object.freeze(["A", "C", "G", "T"]);

export const syntheticChromatogram = (
  sequence,
  { quality = 36, mixedPeaks = {} } = {},
) => {
  const bases = normalizeSeq(sequence).split("");
  const baseTraces = bases.map((calledBase, index) => {
    const mixed = mixedPeaks[index];
    const mixedBase = String(mixed?.base ?? "")
      .toUpperCase()
      .replaceAll("U", "T");
    const trace = {};
    for (const base of BASES) {
      const ratio =
        base === calledBase
          ? 1
          : base === mixedBase
            ? Math.max(0, Math.min(1, Number(mixed.ratio) || 0))
            : 0;
      trace[`${base.toLowerCase()}Trace`] = TRACE_CURVE.map((value) =>
        Math.round(value * ratio),
      );
    }
    return trace;
  });

  return {
    baseCalls: bases,
    basePos: bases.map((_, index) => index * TRACE_CURVE.length + 3),
    baseTraces,
    qualNums: bases.map((_, index) => {
      const value = Array.isArray(quality) ? quality[index] : quality;
      return Math.max(0, Math.min(60, Number(value) || 0));
    }),
  };
};

export default syntheticChromatogram;
