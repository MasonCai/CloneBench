// Reverse-complement a sequence together with its annotations (the data layer
// behind a "Reverse Complement Entire Sequence" editor operation). A feature on
// the forward strand maps to the mirrored interval on the reverse-complemented
// sequence and its strand flips. Pure coordinate math — self-contained, reuses
// reverseComplement from ./codonTable.js (my analysis layer, not the contended
// sequencing files).
//
// Coordinate flip: on a sequence of length n, a forward feature [start, end)
// (covering start..end-1) maps to [n-end, n-start) on the reverse complement.
// A circular feature that crosses the origin has start > end; the SAME formula
// maps it correctly (n-end > n-start, so the result also wraps the origin), so
// such features must be remapped, not dropped — otherwise reverse-complementing
// a circular plasmid would silently lose origin-crossing annotations.
import { normalizeSeq, reverseComplement } from "./codonTable.js";

const isRemappableFeature = (f) =>
  f && Number.isFinite(f.start) && Number.isFinite(f.end);

// reverseComplementWithFeatures(sequence, features) -> { sequence, features }.
// Strand flips 1 <-> -1 (a feature with no/forward strand becomes -1).
export const reverseComplementWithFeatures = (sequence, features) => {
  const n = normalizeSeq(sequence).length;
  const sequenceOut = reverseComplement(sequence);

  const featuresOut = (features || []).filter(isRemappableFeature).map((f) => ({
    ...f,
    start: n - f.end,
    end: n - f.start,
    strand: f.strand === -1 ? 1 : -1,
  }));
  return { sequence: sequenceOut, features: featuresOut };
};
