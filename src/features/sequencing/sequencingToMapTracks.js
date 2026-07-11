// T9 sequencing evidence -> current-map result-track descriptors.
//
// Interface contract:
//   sequencingToMapTracks(verdict, alignmentRun, { maxVariantTracks? }) -> {
//     tracks: {
//       id, group:"sequencing", kind:"coverage"|"variant", color,
//       start, end, labelKey, labelParams
//     }[],
//     omittedVariantCount:number
//   }
//
// Coordinates are 0-based inclusive reference coordinates. Coverage consumes
// sequencingToAlignmentTracks.coveredRanges directly. Insertions are inter-base
// events and are anchored to the upstream reference base for map display.
// Circular boundary coverage is merged into one origin-crossing range.

const DEFAULT_MAX_VARIANT_TRACKS = 200;
const COLORS = Object.freeze({
  coverage: "#059669",
  deletion: "#7c3aed",
  insertion: "#d97706",
  snv: "#dc2626",
});

const mod = (value, length) => ((value % length) + length) % length;

const normalizedCoverageRanges = (ranges, length, circular) => {
  const normalized = (Array.isArray(ranges) ? ranges : [])
    .filter(
      (range) =>
        Number.isInteger(range?.start) &&
        Number.isInteger(range?.end) &&
        range.start >= 0 &&
        range.end >= range.start &&
        range.end < length,
    )
    .map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (
    circular &&
    normalized.length > 1 &&
    normalized[0].start === 0 &&
    normalized[normalized.length - 1].end === length - 1
  ) {
    const first = normalized[0];
    const last = normalized[normalized.length - 1];
    return [{ start: last.start, end: first.end }, ...normalized.slice(1, -1)];
  }
  return normalized;
};

const variantChange = (variant) => {
  if (variant.type === "insertion") return `+${variant.bases ?? ""}`;
  if (variant.type === "deletion") return `−${variant.bases ?? ""}`;
  return `${variant.ref ?? "?"}→${variant.read ?? "?"}`;
};

const groupVariants = (variants, length, circular) => {
  const grouped = new Map();
  for (const variant of Array.isArray(variants) ? variants : []) {
    if (
      !["snv", "insertion", "deletion"].includes(variant?.type) ||
      !Number.isInteger(variant?.refPos)
    ) {
      continue;
    }
    const rawPos = variant.refPos;
    if (!circular && (rawPos < 0 || rawPos > length)) continue;
    const refPos = circular ? mod(rawPos, length) : rawPos;
    const change = variantChange(variant);
    const key = `${variant.type}:${refPos}:${change}`;
    const current = grouped.get(key);
    if (current) current.count += 1;
    else grouped.set(key, { ...variant, change, count: 1, refPos });
  }
  return [...grouped.values()].sort(
    (a, b) =>
      a.refPos - b.refPos ||
      a.type.localeCompare(b.type) ||
      a.change.localeCompare(b.change),
  );
};

const variantRange = (variant, length, circular) => {
  if (variant.type === "insertion") {
    const anchor =
      variant.refPos === 0
        ? circular
          ? length - 1
          : 0
        : Math.min(length - 1, variant.refPos - 1);
    return { start: anchor, end: anchor };
  }

  const start = circular
    ? mod(variant.refPos, length)
    : Math.min(length - 1, variant.refPos);
  if (variant.type !== "deletion") return { start, end: start };
  const deletedLength = Math.max(1, String(variant.bases ?? "").length);
  return {
    start,
    end: circular
      ? mod(start + deletedLength - 1, length)
      : Math.min(length - 1, start + deletedLength - 1),
  };
};

export const sequencingToMapTracks = (
  verdict,
  alignmentRun,
  { maxVariantTracks = DEFAULT_MAX_VARIANT_TRACKS } = {},
) => {
  const length = Number(verdict?.evidence?.referenceLength);
  if (!Number.isInteger(length) || length <= 0) {
    throw new RangeError(
      "sequencingToMapTracks: verdict must include a positive referenceLength",
    );
  }
  const circular = Boolean(verdict?.evidence?.circular);
  const coverage = normalizedCoverageRanges(
    alignmentRun?.coveredRanges,
    length,
    circular,
  );
  const coverageTracks = coverage.map((range, index) => ({
    ...range,
    color: COLORS.coverage,
    group: "sequencing",
    id: `verify-coverage-${index + 1}-${range.start}-${range.end}`,
    kind: "coverage",
    labelKey: "verify.mapTrack.coverage",
    labelParams: { count: coverage.length, index: index + 1 },
  }));

  const groupedVariants = groupVariants(verdict?.variants, length, circular);
  const limit = Number.isInteger(maxVariantTracks)
    ? Math.max(0, maxVariantTracks)
    : DEFAULT_MAX_VARIANT_TRACKS;
  const visibleVariants = groupedVariants.slice(0, limit);
  const variantTracks = visibleVariants.map((variant, index) => ({
    ...variantRange(variant, length, circular),
    color: COLORS[variant.type],
    group: "sequencing",
    id: `verify-variant-${index + 1}-${variant.type}-${variant.refPos}`,
    kind: "variant",
    labelKey: `verify.mapTrack.${variant.type}`,
    labelParams: {
      change: variant.change,
      count: variant.count,
      position: variant.refPos + 1,
    },
  }));

  return {
    tracks: [...coverageTracks, ...variantTracks],
    omittedVariantCount: groupedVariants.length - visibleVariants.length,
  };
};

export default sequencingToMapTracks;
