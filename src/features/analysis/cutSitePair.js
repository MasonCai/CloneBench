// Geometry for comparing two selected restriction cut positions.
//
// Positions follow findCutSites/restrictionMap convention: P is the top-strand
// cut bond between bases P-1 and P. This helper deliberately works on cut
// positions only; it does not infer recognition-site spans.
const normalizeCutPosition = (position, sequenceLength, circular) => {
  const value = Number.isFinite(position) ? Math.trunc(position) : 0;
  if (circular) {
    return ((value % sequenceLength) + sequenceLength) % sequenceLength;
  }
  return Math.max(0, Math.min(sequenceLength, value));
};

export const cutSitePairDistance = (
  sequenceLength,
  firstPosition,
  secondPosition,
  { circular = false } = {},
) => {
  const length = Number.isFinite(sequenceLength)
    ? Math.max(0, Math.trunc(sequenceLength))
    : 0;
  if (length <= 0) return null;

  const first = normalizeCutPosition(firstPosition, length, circular);
  const second = normalizeCutPosition(secondPosition, length, circular);
  const span = circular
    ? (second - first + length) % length
    : Math.abs(second - first);
  const complement = circular ? length - span : null;

  return {
    complement,
    first,
    second,
    shortest: complement === null ? span : Math.min(span, complement),
    span,
  };
};

export const cutSitePairSpanSegments = (
  sequenceLength,
  firstPosition,
  secondPosition,
  { circular = false } = {},
) => {
  const distance = cutSitePairDistance(
    sequenceLength,
    firstPosition,
    secondPosition,
    {
      circular,
    },
  );
  if (!distance) return [];

  const { first, second } = distance;
  if (!circular) {
    const start = Math.min(first, second);
    const end = Math.max(first, second);
    return [{ end, length: end - start, start }];
  }

  if (first <= second) {
    return [{ end: second, length: second - first, start: first }];
  }

  return [
    { end: sequenceLength, length: sequenceLength - first, start: first },
    { end: second, length: second, start: 0 },
  ].filter((segment) => segment.length > 0);
};

export const cutSitePairSelectionRange = (
  sequenceLength,
  firstPosition,
  secondPosition,
  { circular = false } = {},
) => {
  const distance = cutSitePairDistance(
    sequenceLength,
    firstPosition,
    secondPosition,
    { circular },
  );
  if (!distance) return null;

  const { first, second } = distance;
  if (first === second) {
    return { end: first, start: first };
  }

  if (!circular) {
    const start = Math.min(first, second);
    return { end: Math.max(start, Math.max(first, second) - 1), start };
  }

  return {
    end: normalizeCutPosition(second - 1, sequenceLength, true),
    start: first,
  };
};
