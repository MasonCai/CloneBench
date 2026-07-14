// Project-authored coordinate cases only (CC0, no sequence data).
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  displayRangeFromHalfOpen,
  flaggedPositionsInRange,
  parseDisplayTrimRange,
} from "../../src/features/sequencing/sangerTrimUi.js";

test("1-based inclusive display coordinates round-trip to half-open engine coordinates", () => {
  const internal = { start: 9, end: 80 };
  const display = displayRangeFromHalfOpen(internal);
  assert.deepEqual(display, { start: 10, end: 80 });
  assert.deepEqual(
    parseDisplayTrimRange(display.start, display.end, {
      sourceBaseCount: 100,
    }),
    { valid: true, range: internal, retainedBaseCount: 71 },
  );
});

test("empty, reversed, out-of-bounds, and short display ranges are invalid", () => {
  for (const [start, end] of [
    ["", 30],
    [30, 20],
    [0, 30],
    [1, 101],
    [1, 19],
  ]) {
    assert.equal(
      parseDisplayTrimRange(start, end, { sourceBaseCount: 100 }).valid,
      false,
    );
  }
});

test("risk counts use the same half-open boundary as the trim engine", () => {
  assert.equal(
    flaggedPositionsInRange([0, 9, 10, 79, 80], { start: 9, end: 80 }),
    3,
  );
});
