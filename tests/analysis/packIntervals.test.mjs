// Golden tests for linear track row layout (node --test). Row assignments are
// hand-traced from the greedy first-fit rule.
import assert from "node:assert/strict";
import { test } from "node:test";

import { packIntervals } from "../../src/features/analysis/packIntervals.js";

const rowsOf = (intervals) =>
  packIntervals(intervals).items.map((i) => [i.start, i.row]);

test("non-overlapping intervals share row 0", () => {
  const r = packIntervals([
    { start: 0, end: 10 },
    { start: 20, end: 30 },
  ]);
  assert.equal(r.rows, 1);
  assert.deepEqual(rowsOf(r.items), [
    [0, 0],
    [20, 0],
  ]);
});

test("overlapping intervals stack into separate rows", () => {
  assert.deepEqual(
    rowsOf([
      { start: 0, end: 10 },
      { start: 5, end: 15 },
    ]),
    [
      [0, 0],
      [5, 1],
    ],
  );
  // third interval reuses row 0 once row 0's interval has ended (12 >= 10)
  assert.deepEqual(
    rowsOf([
      { start: 0, end: 10 },
      { start: 5, end: 15 },
      { start: 12, end: 20 },
    ]),
    [
      [0, 0],
      [5, 1],
      [12, 0],
    ],
  );
});

test("touching intervals (end == start) share a row; empty input is empty", () => {
  assert.deepEqual(
    rowsOf([
      { start: 0, end: 10 },
      { start: 10, end: 20 },
    ]),
    [
      [0, 0],
      [10, 0],
    ],
  );
  assert.deepEqual(packIntervals([]), { rows: 0, items: [] });
});
