// Golden tests for the restriction-map / digest data layer (node --test).
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  digest,
  restrictionSummary,
} from "../../src/features/analysis/restrictionMap.js";

const CUTS = [
  { name: "EcoRI", positions: [3] },
  { name: "BamHI", positions: [7, 1] }, // unsorted on purpose
  { name: "NotI", positions: [] },
];

test("restrictionSummary: counts, unique cutters, non-cutters", () => {
  const s = restrictionSummary(10, CUTS);
  // sorted fewest-cuts-first: NotI(0), EcoRI(1), BamHI(2)
  assert.deepEqual(
    s.enzymes.map((e) => [e.name, e.cutCount]),
    [
      ["NotI", 0],
      ["EcoRI", 1],
      ["BamHI", 2],
    ],
  );
  assert.deepEqual(s.enzymes[2].positions, [1, 7]); // de-duped + sorted
  assert.deepEqual(s.uniqueCutters, ["EcoRI"]);
  assert.deepEqual(s.nonCutters, ["NotI"]);
});

test("digest: combined cut sites -> fragments + gel sizes", () => {
  // EcoRI+BamHI on a 10 bp linear sequence: cuts {1,3,7} -> sizes 4,3,2,1
  const d = digest(10, CUTS, ["EcoRI", "BamHI"]);
  assert.equal(d.cutCount, 3);
  assert.deepEqual(d.sizes, [4, 3, 2, 1]);
  assert.equal(
    d.fragments.reduce((a, f) => a + f.length, 0),
    10,
  );
  // single enzyme
  assert.deepEqual(digest(10, CUTS, ["EcoRI"]).sizes, [7, 3]);
  // omitting selection uses every enzyme provided (same as EcoRI+BamHI here)
  assert.deepEqual(digest(10, CUTS).sizes, [4, 3, 2, 1]);
});

test("digest: cutCount is consistent with the fragment geometry on edge cases", () => {
  // A position >= len wraps mod len (digestFragments' convention); it must not
  // be double-counted. On a circular 10 bp seq, cuts [3, 13] collapse to one
  // cut at 3 -> one circular fragment of length 10, so cutCount is 1, not 2.
  const wrap = digest(10, [{ name: "X", positions: [3, 13] }], null, {
    circular: true,
  });
  assert.equal(wrap.fragments.length, 1);
  assert.equal(wrap.cutCount, 1);

  // Linear cuts at the very ends (0 and len) add no fragment boundary, so they
  // must not inflate cutCount: [0, 5, 10] -> one effective cut -> 2 fragments.
  const ends = digest(10, [{ name: "X", positions: [0, 5, 10] }]);
  assert.equal(ends.fragments.length, 2);
  assert.equal(ends.cutCount, 1);

  // Invariant across random cases: linear -> fragments = cutCount + 1;
  // circular (with >=1 real cut) -> fragments = cutCount.
  const lin = digest(50, [{ name: "X", positions: [5, 5, 60, 20, 0] }]);
  assert.equal(lin.fragments.length, lin.cutCount + 1);
  const circ = digest(50, [{ name: "X", positions: [5, 60, 20] }], null, {
    circular: true,
  });
  assert.equal(circ.fragments.length, circ.cutCount);

  // Uncut circle: 0 effective cuts -> 1 full-length fragment, cutCount 0.
  const uncut = digest(50, [{ name: "X", positions: [] }], null, {
    circular: true,
  });
  assert.equal(uncut.cutCount, 0);
});
