// Coordinate helpers for the Sanger trim editor. UI coordinates are 1-based
// inclusive; engine coordinates are 0-based half-open. Keeping this conversion
// outside React makes the boundary directly testable.

/** @param {{ start: number, end: number }} range */
export const displayRangeFromHalfOpen = (range) => ({
  start: Number(range?.start) + 1,
  end: Number(range?.end),
});

/**
 * @param {string | number} startInput
 * @param {string | number} endInput
 * @param {{ sourceBaseCount: number, minimumRetainedBases?: number }} options
 */
export const parseDisplayTrimRange = (
  startInput,
  endInput,
  { sourceBaseCount, minimumRetainedBases = 20 },
) => {
  const start = Number(startInput) - 1;
  const end = Number(endInput);
  const valid =
    Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    Number.isSafeInteger(sourceBaseCount) &&
    Number.isSafeInteger(minimumRetainedBases) &&
    minimumRetainedBases > 0 &&
    start >= 0 &&
    start < end &&
    end <= sourceBaseCount &&
    end - start >= minimumRetainedBases;
  return {
    valid,
    range: valid ? { start, end } : null,
    retainedBaseCount: valid ? end - start : 0,
  };
};

/**
 * @param {number[]} indexes
 * @param {{ start: number, end: number } | null} range
 */
export const flaggedPositionsInRange = (indexes, range) =>
  Array.isArray(indexes) && range
    ? indexes.filter(
        (index) =>
          Number.isSafeInteger(index) &&
          index >= range.start &&
          index < range.end,
      ).length
    : 0;
