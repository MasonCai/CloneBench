// Non-destructive sequence editing with feature-coordinate adjustment
// (foundational for editing AND for cloning ligation, where fragments are
// spliced and annotations must follow). Pure, self-contained coordinate math —
// no biological constants, so correctness is fully golden-testable.
//
// A feature is { start, end, ... } with [start, end) 0-based half-open on the
// sequence (start <= end; circular/origin-spanning features are a documented
// follow-up). The original feature object is preserved (spread) and only its
// start/end are rewritten; features fully removed by a deletion are dropped.

const isLinearFeature = (f) =>
  f && Number.isFinite(f.start) && Number.isFinite(f.end) && f.start <= f.end;

// insertBases(sequence, features, pos, insert) -> { sequence, features }.
// Bases are inserted BEFORE index `pos`. A feature is:
//   - unchanged if it ends at/before pos (end <= pos),
//   - shifted right by insert.length if it starts at/after pos (start >= pos),
//   - extended (end += len) if pos falls strictly inside it (start < pos < end).
export const insertBases = (sequence, features, pos, insert) => {
  const s = String(sequence ?? "");
  const ins = String(insert ?? "");
  // A non-finite position (NaN/undefined) is not a valid edit point. Without
  // this guard `slice` coerces NaN to 0 (inserting at the start) while the
  // feature `<=`/`>=` comparisons against NaN all fail (wrongly extending
  // features instead of shifting them), leaving sequence and features
  // inconsistent. Treat it as a no-op edit. (extractRegion guards the same way.)
  if (!Number.isFinite(pos)) {
    return {
      sequence: s,
      features: (features || []).filter(isLinearFeature).map((f) => ({ ...f })),
    };
  }
  const at = Math.max(0, Math.min(s.length, Math.trunc(pos)));
  const len = ins.length;
  const sequenceOut = s.slice(0, at) + ins + s.slice(at);

  const featuresOut = (features || []).filter(isLinearFeature).map((f) => {
    if (f.end <= at) return { ...f };
    if (f.start >= at) return { ...f, start: f.start + len, end: f.end + len };
    return { ...f, end: f.end + len }; // pos strictly inside -> extend
  });
  return { sequence: sequenceOut, features: featuresOut };
};

// deleteBases(sequence, features, start, end) -> { sequence, features }.
// Removes [start, end). Each coordinate c maps to: c (c <= start), c - delLen
// (c >= end), or `start` (inside the cut). A feature whose mapped start >= end
// was fully consumed and is dropped.
export const deleteBases = (sequence, features, start, end) => {
  const s = String(sequence ?? "");
  // Non-finite bounds describe no valid deletion; a NaN `to-from` delLen would
  // otherwise map every feature coordinate to NaN and drop them all while
  // leaving the sequence untouched. Treat as a no-op. (extractRegion guards the
  // same way.)
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return {
      sequence: s,
      features: (features || []).filter(isLinearFeature).map((f) => ({ ...f })),
    };
  }
  const from = Math.max(0, Math.min(s.length, Math.trunc(start)));
  const to = Math.max(from, Math.min(s.length, Math.trunc(end)));
  const delLen = to - from;
  const sequenceOut = s.slice(0, from) + s.slice(to);

  const mapCoord = (c) => (c <= from ? c : c >= to ? c - delLen : from);

  const featuresOut = [];
  for (const f of (features || []).filter(isLinearFeature)) {
    const ns = mapCoord(f.start);
    const ne = mapCoord(f.end);
    if (ns < ne) featuresOut.push({ ...f, start: ns, end: ne });
    // ns === ne -> feature fully inside the deletion -> dropped
  }
  return { sequence: sequenceOut, features: featuresOut };
};

// replaceBases: delete [start, end) then insert at the cut point.
export const replaceBases = (sequence, features, start, end, insert) => {
  const deleted = deleteBases(sequence, features, start, end);
  return insertBases(
    deleted.sequence,
    deleted.features,
    Math.trunc(start),
    insert,
  );
};
