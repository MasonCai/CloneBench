// Golden tests for region extraction with feature re-basing (node --test).
import assert from "node:assert/strict";
import { test } from "node:test";

import { extractRegion } from "../../src/features/analysis/extractRegion.js";

test("extractRegion clips + re-bases overlapping features; drops outside", () => {
  const features = [
    { start: 0, end: 4, name: "outside" }, // no overlap with [4,8)
    { start: 4, end: 8, name: "exact" }, // fills the region
    { start: 6, end: 12, name: "right" }, // overhangs the right edge
    { start: 2, end: 6, name: "left" }, // overhangs the left edge
  ];
  const r = extractRegion("AAAATTTTCCCC", features, 4, 8);
  assert.equal(r.sequence, "TTTT");
  assert.deepEqual(
    r.features.map((f) => [
      f.name,
      f.start,
      f.end,
      f.truncatedStart,
      f.truncatedEnd,
    ]),
    [
      ["exact", 0, 4, false, false],
      ["right", 2, 4, false, true],
      ["left", 0, 2, true, false],
    ],
  );
});

test("empty / out-of-range regions are handled", () => {
  assert.deepEqual(extractRegion("ACGT", [], 0, 0), {
    sequence: "",
    features: [],
  });
  assert.equal(extractRegion("ACGT", [], 1, 99).sequence, "CGT");
});

test("non-finite bounds yield an empty region, not NaN coordinates", () => {
  const feats = [{ start: 0, end: 4, name: "x" }];
  for (const [from, to] of [
    [NaN, 4],
    [0, NaN],
    [undefined, 4],
    [0, undefined],
  ]) {
    const r = extractRegion("ACGT", feats, from, to);
    assert.deepEqual(r, { sequence: "", features: [] });
  }
});
