// Digest fragment geometry (Roadmap B — restriction map / virtual gel).
//
// Given cut positions and a sequence length, compute the resulting fragments.
// DECOUPLED from where the cuts come from: an enzyme scanner produces the cut
// positions, this module is pure geometry over (length, positions), so it
// stands alone and stays golden-testable without depending on the enzyme layer.
//
// A position P is a cut on the top strand between base P-1 and base P (the same
// convention findCutSites uses). Fragment coordinates are 0-based half-open
// [start, end); for a circular fragment that wraps the origin, end <= start and
// the reported length already accounts for the wrap.

// Sort + de-duplicate cut positions into [0, len).
const normalizeCuts = (cutPositions, len) => {
  const set = new Set();
  for (const raw of cutPositions || []) {
    if (!Number.isFinite(raw)) continue;
    set.add(((Math.trunc(raw) % len) + len) % len);
  }
  return [...set].sort((a, b) => a - b);
};

const normalizeCutDetails = (cuts, len) => {
  const byPos = new Map();
  for (const cut of cuts || []) {
    const rawPos = typeof cut === "number" ? cut : cut?.pos;
    if (!Number.isFinite(rawPos)) continue;
    const pos = ((Math.trunc(rawPos) % len) + len) % len;
    const rawName = typeof cut === "number" ? "" : cut?.name;
    const name = rawName ? String(rawName) : "";
    const names = byPos.get(pos) ?? [];
    if (name && !names.includes(name)) names.push(name);
    byPos.set(pos, names);
  }
  return [...byPos.entries()]
    .map(([pos, names]) => ({ pos, names }))
    .sort((a, b) => a.pos - b.pos);
};

const normalizePosition = (position, len) =>
  ((Math.trunc(position) % len) + len) % len;

// digestFragments(seqLength, cutPositions, { circular }) -> [{ start, end, length }]
//   Linear:   N cuts -> N+1 fragments (the two ends are free).
//   Circular: N>=1 cuts -> N fragments (the molecule is opened into pieces);
//             0 cuts -> 1 uncut fragment of the full length.
export const digestFragments = (
  seqLength,
  cutPositions,
  { circular = false } = {},
) => {
  const len = Math.trunc(seqLength);
  if (!len || len < 0) return [];
  const cuts = normalizeCuts(cutPositions, len);

  if (!circular) {
    // Interior cuts only (a "cut" at 0 or len adds no fragment boundary).
    const interior = cuts.filter((c) => c > 0 && c < len);
    const bounds = [0, ...interior, len];
    const frags = [];
    for (let i = 0; i + 1 < bounds.length; i++) {
      frags.push({
        start: bounds[i],
        end: bounds[i + 1],
        length: bounds[i + 1] - bounds[i],
      });
    }
    return frags;
  }

  // Circular.
  if (cuts.length === 0) {
    return [{ start: 0, end: len, length: len, circular: true }];
  }
  const frags = [];
  for (let i = 0; i < cuts.length; i++) {
    const start = cuts[i];
    const last = i + 1 === cuts.length;
    const end = cuts[(i + 1) % cuts.length];
    const length = last ? len - start + cuts[0] : cuts[i + 1] - start;
    frags.push({ start, end, length });
  }
  return frags;
};

// Fragment sizes (bp) in descending order — the order a gel would resolve them.
export const fragmentSizes = (seqLength, cutPositions, opts) =>
  digestFragments(seqLength, cutPositions, opts)
    .map((f) => f.length)
    .sort((a, b) => b - a);

export const digestFragmentDetails = (
  seqLength,
  cuts,
  { circular = false } = {},
) => {
  const len = Math.trunc(seqLength);
  if (!len || len < 0) return [];

  const cutDetails = normalizeCutDetails(cuts, len);
  const namesByPos = new Map(cutDetails.map(({ pos, names }) => [pos, names]));

  return digestFragments(
    len,
    cutDetails.map((cut) => cut.pos),
    { circular },
  )
    .map((fragment, sourceIndex) => ({
      ...fragment,
      sourceIndex,
      startCuts:
        circular || fragment.start > 0
          ? [...(namesByPos.get(fragment.start) ?? [])]
          : [],
      endCuts:
        circular || fragment.end < len
          ? [...(namesByPos.get(fragment.end) ?? [])]
          : [],
    }))
    .sort(
      (a, b) =>
        b.length - a.length ||
        a.start - b.start ||
        a.end - b.end ||
        a.sourceIndex - b.sourceIndex,
    );
};

export const digestFragmentSelectionRange = (
  seqLength,
  fragment,
  { circular = false } = {},
) => {
  const len = Math.trunc(seqLength);
  if (!len || len < 0 || !fragment) return null;
  const start = Number.isFinite(fragment.start)
    ? Math.trunc(fragment.start)
    : 0;
  const end = Number.isFinite(fragment.end) ? Math.trunc(fragment.end) : 0;
  const length = Number.isFinite(fragment.length)
    ? Math.trunc(fragment.length)
    : Math.max(0, end - start);

  if (circular) {
    if (length >= len || start === end) {
      return { end: len - 1, start: 0 };
    }
    return {
      end: normalizePosition(end - 1, len),
      start: normalizePosition(start, len),
    };
  }

  const clampedStart = Math.max(0, Math.min(len - 1, start));
  const clampedEndExclusive = Math.max(0, Math.min(len, end));
  return {
    end: Math.max(clampedStart, clampedEndExclusive - 1),
    start: clampedStart,
  };
};

export const digestFragmentSequence = (
  sequence,
  fragment,
  { circular = false } = {},
) => {
  const seq = String(sequence ?? "");
  const len = seq.length;
  if (!len || !fragment) return "";

  const start = Number.isFinite(fragment.start)
    ? Math.trunc(fragment.start)
    : 0;
  const end = Number.isFinite(fragment.end) ? Math.trunc(fragment.end) : len;
  const length = Number.isFinite(fragment.length)
    ? Math.trunc(fragment.length)
    : Math.max(0, end - start);

  if (circular) {
    const normalizedStart = normalizePosition(start, len);
    const normalizedEnd = normalizePosition(end, len);
    if (length >= len || normalizedStart === normalizedEnd) {
      return seq.slice(normalizedStart) + seq.slice(0, normalizedStart);
    }
    if (normalizedStart < normalizedEnd) {
      return seq.slice(normalizedStart, normalizedEnd);
    }
    return seq.slice(normalizedStart) + seq.slice(0, normalizedEnd);
  }

  const clampedStart = Math.max(0, Math.min(len, start));
  const clampedEnd = Math.max(clampedStart, Math.min(len, end));
  return seq.slice(clampedStart, clampedEnd);
};

export const digestFragmentSequenceData = (
  sourceSequenceData,
  fragment,
  { circular = false, label = "" } = {},
) => {
  const source = sourceSequenceData ?? {};
  const sequence = digestFragmentSequence(source.sequence ?? "", fragment, {
    circular,
  });
  const length = Number.isFinite(fragment?.length)
    ? Math.trunc(fragment.length)
    : sequence.length;
  const sourceName =
    typeof source.name === "string" && source.name.trim()
      ? source.name.trim()
      : "Sequence";

  return {
    circular: false,
    clonebenchProvenance: {
      fragmentEnd: Number.isFinite(fragment?.end)
        ? Math.trunc(fragment.end)
        : 0,
      fragmentLength: length,
      fragmentStart: Number.isFinite(fragment?.start)
        ? Math.trunc(fragment.start)
        : 0,
      sourceCircular: Boolean(circular),
      sourceName,
      type: "restriction-digest-fragment",
    },
    description: label || `${length} bp digest fragment from ${sourceName}`,
    features: [],
    name: `${sourceName} ${length} bp digest fragment`,
    parts: [],
    primers: [],
    sequence,
  };
};
