const finiteInteger = (value) =>
  Number.isFinite(value) ? Math.trunc(value) : null;

const positiveLength = (value) => {
  const length = finiteInteger(value);
  return length && length > 0 ? length : null;
};

const mod = (value, length) => ((value % length) + length) % length;

/**
 * Converts sequenceDiff reference coordinates into an OVE inclusive range.
 * A linear insertion after the final base is anchored to the final visible
 * base; circular deletions preserve an origin-crossing start > end range.
 */
export const comparisonVariantRange = (
  variant,
  sequenceLength,
  { circular = false } = {},
) => {
  const length = positiveLength(sequenceLength);
  const position = finiteInteger(variant?.pos);
  if (!length || position === null || position < 0) return null;
  if (!circular && position > length) return null;

  const start = circular
    ? mod(position, length)
    : Math.min(position, length - 1);
  const requestedSpan =
    variant?.type === "deletion"
      ? Math.max(1, finiteInteger(variant?.length) ?? 1)
      : 1;
  const span = Math.min(length, requestedSpan);
  const end = circular
    ? mod(start + span - 1, length)
    : Math.min(length - 1, start + span - 1);
  return Object.freeze({ end, start });
};

/** Converts featureDiff 0-based half-open coordinates to OVE inclusive. */
export const comparisonFeatureRange = (
  feature,
  sequenceLength,
  { circular = false } = {},
) => {
  const length = positiveLength(sequenceLength);
  const start = finiteInteger(feature?.start);
  const exclusiveEnd = finiteInteger(feature?.end);
  if (
    !length ||
    start === null ||
    exclusiveEnd === null ||
    start < 0 ||
    start >= length ||
    exclusiveEnd < 0 ||
    exclusiveEnd > length
  ) {
    return null;
  }
  if (!circular && start > exclusiveEnd) return null;
  if (circular && start === exclusiveEnd) return null;

  const end =
    start === exclusiveEnd
      ? start
      : exclusiveEnd === 0
        ? length - 1
        : exclusiveEnd - 1;
  return Object.freeze({ end, start });
};
