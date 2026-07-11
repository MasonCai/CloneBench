// Golden tests for GC map-track data (node --test). Expected per-window values
// are hand-derived, independent of the code.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  cumulativeGcSkew,
  gcContentTrack,
} from "../../src/features/analysis/gcTrack.js";

test("gcContentTrack: (G+C) fraction per non-overlapping window", () => {
  assert.deepEqual(gcContentTrack("GGGGCCCCAAAATTTT", { windowSize: 4 }), [
    { start: 0, end: 4, gc: 1 }, // GGGG
    { start: 4, end: 8, gc: 1 }, // CCCC
    { start: 8, end: 12, gc: 0 }, // AAAA
    { start: 12, end: 16, gc: 0 }, // TTTT
  ]);
  // trailing partial window is included
  assert.deepEqual(gcContentTrack("GGGCC", { windowSize: 4 }), [
    { start: 0, end: 4, gc: 1 }, // GGGC
    { start: 4, end: 5, gc: 1 }, // C
  ]);
  // a window of only N has no unambiguous bases -> gc 0 (not NaN)
  assert.equal(gcContentTrack("NNNN", { windowSize: 4 })[0].gc, 0);
});

test("windowSize is clamped: 0/negative -> 1, non-finite -> default 100", () => {
  // 0 and negative clamp to a per-base window (unchanged behavior).
  assert.equal(gcContentTrack("ACGTACGT", { windowSize: 0 }).length, 8);
  assert.equal(gcContentTrack("ACGTACGT", { windowSize: -5 }).length, 8);
  // Regression: NaN/undefined windowSize must NOT produce a degenerate window
  // with end === NaN; it falls back to the default 100 (one full window here).
  for (const bad of [NaN, Number("x")]) {
    const track = gcContentTrack("ACGTACGT", { windowSize: bad });
    assert.deepEqual(track, [{ start: 0, end: 8, gc: 0.5 }]);
    assert.ok(Number.isFinite(track[0].end), "window end is finite");
  }
  const skew = cumulativeGcSkew("ACGTACGT", { windowSize: NaN });
  assert.equal(skew.length, 1);
  assert.ok(Number.isFinite(skew[0].end));
});

test("cumulativeGcSkew: running sum of per-window (G-C)/(G+C)", () => {
  // GGGG -> +1 (cum 1); CCCC -> -1 (cum 0)
  assert.deepEqual(cumulativeGcSkew("GGGGCCCC", { windowSize: 4 }), [
    { end: 4, cumulative: 1 },
    { end: 8, cumulative: 0 },
  ]);
  // a window with no G/C contributes 0 to the running total
  assert.deepEqual(cumulativeGcSkew("AAAA", { windowSize: 4 }), [
    { end: 4, cumulative: 0 },
  ]);
});
