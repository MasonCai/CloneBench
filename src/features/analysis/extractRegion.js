// Extract a sub-region of a sequence together with the annotations inside it,
// re-based to the extracted coordinate frame. The read-side complement to
// editSequence (copy-with-features, fragment extraction for cloning, sub-cloning
// a region). Pure coordinate math, self-contained, no biological constants.
//
// Features are { start, end, ... } with [start, end) 0-based half-open
// (start <= end). A feature is kept if it overlaps [from, to); it is CLIPPED to
// the region and re-based so the region starts at 0. `truncatedStart` /
// `truncatedEnd` flag a feature that extended past the region boundary (so the
// UI can render a ragged edge). Circular origin-spanning extraction is a
// documented follow-up; this handles the linear from < to case.

const isLinearFeature = (f) =>
  f && Number.isFinite(f.start) && Number.isFinite(f.end) && f.start <= f.end;

// extractRegion(sequence, features, from, to) -> { sequence, features }.
export const extractRegion = (sequence, features, from, to) => {
  const s = String(sequence ?? "");
  // Non-finite bounds (NaN/undefined) describe no valid region; return empty
  // rather than letting NaN propagate into the sliced sequence and feature
  // coordinates.
  if (!Number.isFinite(from) || !Number.isFinite(to)) {
    return { sequence: "", features: [] };
  }
  const a = Math.max(0, Math.min(s.length, Math.trunc(from)));
  const b = Math.max(a, Math.min(s.length, Math.trunc(to)));
  const sequenceOut = s.slice(a, b);

  const featuresOut = [];
  for (const f of (features || []).filter(isLinearFeature)) {
    const lo = Math.max(f.start, a);
    const hi = Math.min(f.end, b);
    if (lo >= hi) continue; // no overlap with the region
    featuresOut.push({
      ...f,
      start: lo - a,
      end: hi - a,
      truncatedStart: f.start < a,
      truncatedEnd: f.end > b,
    });
  }
  return { sequence: sequenceOut, features: featuresOut };
};
