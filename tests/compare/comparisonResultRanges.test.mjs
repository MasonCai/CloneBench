// Compare-to-map coordinate adapter tests.
// Fixture source/license: project-authored synthetic coordinates (CC0).
// Expected inclusive ranges are hand-derived from sequenceDiff reference
// coordinates and featureDiff half-open coordinates.

import assert from "node:assert/strict";
import test from "node:test";

import {
  comparisonFeatureRange,
  comparisonVariantRange,
} from "../../src/features/compare/comparisonResultRanges.js";

test("maps SNVs, deletions, and a linear end insertion onto visible bases", () => {
  assert.deepEqual(comparisonVariantRange({ pos: 4, type: "snv" }, 10), {
    end: 4,
    start: 4,
  });
  assert.deepEqual(
    comparisonVariantRange({ length: 3, pos: 4, type: "deletion" }, 10),
    { end: 6, start: 4 },
  );
  assert.deepEqual(comparisonVariantRange({ pos: 10, type: "insertion" }, 10), {
    end: 9,
    start: 9,
  });
});

test("preserves a circular deletion that crosses the origin", () => {
  assert.deepEqual(
    comparisonVariantRange({ length: 4, pos: 8, type: "deletion" }, 10, {
      circular: true,
    }),
    { end: 1, start: 8 },
  );
});

test("converts linear and circular half-open feature coordinates", () => {
  assert.deepEqual(comparisonFeatureRange({ start: 2, end: 6 }, 10), {
    end: 5,
    start: 2,
  });
  assert.deepEqual(
    comparisonFeatureRange({ start: 8, end: 2 }, 10, { circular: true }),
    { end: 1, start: 8 },
  );
  assert.equal(comparisonFeatureRange({ start: 8, end: 2 }, 10), null);
});
