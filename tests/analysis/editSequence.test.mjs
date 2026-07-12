// Golden tests for sequence editing + feature-coordinate adjustment (node
// --test). Coordinate results are hand-traced, independent of the code.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  deleteBases,
  insertBases,
  replaceBases,
} from "../../src/features/analysis/editSequence.js";

const ranges = (features) => features.map((f) => [f.start, f.end]);

test("insertBases splices the sequence and shifts/extends features", () => {
  const features = [
    { start: 0, end: 2, name: "before" }, // ends at/before pos -> unchanged
    { start: 2, end: 6, name: "spanning" }, // pos strictly inside -> extend
    { start: 6, end: 8, name: "after" }, // starts at/after pos -> shift
  ];
  const r = insertBases("AAAATTTT", features, 4, "GG"); // insert before index 4
  assert.equal(r.sequence, "AAAAGGTTTT");
  assert.deepEqual(ranges(r.features), [
    [0, 2], // before: unchanged
    [2, 8], // spanning: end +2
    [8, 10], // after: +2 / +2
  ]);
  // name (and any other props) preserved
  assert.equal(r.features[1].name, "spanning");
  // a feature whose start === pos shifts (insertion goes before it)
  assert.deepEqual(
    ranges(insertBases("AAAA", [{ start: 2, end: 4 }], 2, "GG").features),
    [[4, 6]],
  );
});

test("deleteBases removes the span and re-maps every feature class", () => {
  const features = [
    { start: 0, end: 4 }, // before the cut -> unchanged
    { start: 8, end: 12 }, // after -> shifted by -delLen
    { start: 5, end: 7 }, // fully inside [4,8) -> dropped
    { start: 2, end: 6 }, // overlaps left -> truncated to the cut
    { start: 6, end: 10 }, // overlaps right -> truncated from the cut
    { start: 2, end: 10 }, // spans the cut -> shortened
  ];
  const r = deleteBases("AAAATTTTCCCC", features, 4, 8); // delete "TTTT"
  assert.equal(r.sequence, "AAAACCCC");
  assert.deepEqual(ranges(r.features), [
    [0, 4], // unchanged
    [4, 8], // shifted -4
    [2, 4], // overlap-left
    [4, 6], // overlap-right
    [2, 6], // spanning
  ]); // the fully-inside feature is gone
});

test("replaceBases = delete then insert at the cut", () => {
  const r = replaceBases("AAAATTTTCCCC", [{ start: 9, end: 12 }], 4, 8, "GG");
  assert.equal(r.sequence, "AAAAGGCCCC");
  // feature [9,12): after delete[4,8) -> [5,8); after insert "GG"@4 -> [7,10)
  assert.deepEqual(ranges(r.features), [[7, 10]]);
});

test("non-finite edit positions are a no-op (sequence AND features intact)", () => {
  // Regression: a NaN/undefined position must not desync sequence and features.
  // Without the guard, slice coerces NaN->0 (editing the sequence) while the
  // feature `<=`/`>=` comparisons against NaN silently mis-adjust coordinates.
  const feats = [{ start: 1, end: 3, name: "f" }];
  for (const badPos of [NaN, undefined]) {
    const ins = insertBases("ATGCAAATTT", feats, badPos, "XX");
    assert.equal(ins.sequence, "ATGCAAATTT", "insert: sequence unchanged");
    assert.deepEqual(
      ranges(ins.features),
      [[1, 3]],
      "insert: features unchanged",
    );
  }
  const del = deleteBases("ATGCAAATTT", feats, NaN, 5);
  assert.equal(del.sequence, "ATGCAAATTT", "delete: sequence unchanged");
  assert.deepEqual(
    ranges(del.features),
    [[1, 3]],
    "delete: features unchanged",
  );

  const del2 = deleteBases("ATGCAAATTT", feats, 2, undefined);
  assert.equal(del2.sequence, "ATGCAAATTT");
  assert.deepEqual(ranges(del2.features), [[1, 3]]);

  // replaceBases composes delete+insert; a NaN bound must also no-op.
  const rep = replaceBases("ATGCAAATTT", feats, NaN, 6, "YY");
  assert.equal(rep.sequence, "ATGCAAATTT");
  assert.deepEqual(ranges(rep.features), [[1, 3]]);
});
