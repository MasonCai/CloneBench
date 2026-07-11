// Golden tests for digest fragment geometry (node --test). Expected fragments
// are hand-derived from the cut positions, independent of the code.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  digestFragmentDetails,
  digestFragmentSelectionRange,
  digestFragmentSequence,
  digestFragmentSequenceData,
  digestFragments,
  fragmentSizes,
} from "../../src/features/analysis/digestFragments.js";
import { loadGolden, loadSynthetic } from "../corpus/loadCorpus.mjs";

const sumLen = (frags) => frags.reduce((s, f) => s + f.length, 0);
const digestFixture = loadSynthetic("digest-fragments-001");
const digestGolden = loadGolden("digest-fragments-001").digest;

test("linear: N cuts -> N+1 fragments; cut order/dupes normalized", () => {
  assert.deepEqual(digestFragments(10, [], { circular: false }), [
    { start: 0, end: 10, length: 10 },
  ]);
  const expected = [
    { start: 0, end: 3, length: 3 },
    { start: 3, end: 7, length: 4 },
    { start: 7, end: 10, length: 3 },
  ];
  assert.deepEqual(digestFragments(10, [3, 7]), expected);
  assert.deepEqual(digestFragments(10, [7, 3, 3]), expected); // unsorted + dup
});

test("circular: N>=1 cuts -> N fragments; one wraps the origin", () => {
  // cuts at 3 and 7 on a 10 bp circle: 3->7 (4 bp), 7->3 wrapping (6 bp)
  assert.deepEqual(digestFragments(10, [3, 7], { circular: true }), [
    { start: 3, end: 7, length: 4 },
    { start: 7, end: 3, length: 6 },
  ]);
  // a single cut linearizes the circle into one full-length fragment
  assert.deepEqual(digestFragments(12, [5], { circular: true }), [
    { start: 5, end: 5, length: 12 },
  ]);
  // no cuts on a circle: one uncut fragment of the full length
  assert.deepEqual(digestFragments(12, [], { circular: true }), [
    { start: 0, end: 12, length: 12, circular: true },
  ]);
});

test("total fragment length always equals the sequence length", () => {
  assert.equal(sumLen(digestFragments(5000, [100, 2500, 4000])), 5000);
  assert.equal(
    sumLen(digestFragments(5000, [100, 2500, 4000], { circular: true })),
    5000,
  );
});

test("fragmentSizes returns sizes largest-first (gel order)", () => {
  assert.deepEqual(fragmentSizes(10, [3, 7], { circular: true }), [6, 4]);
  assert.deepEqual(fragmentSizes(10, [3, 7]), [4, 3, 3]);
});

test("digest fragment helpers match the committed synthetic golden fixture", () => {
  const len = digestFixture.sequence.length;
  const cutPositions = digestFixture.cuts.map((cut) => cut.pos);

  assert.deepEqual(
    digestFragments(len, cutPositions, { circular: true }),
    digestGolden.circularFragments,
  );
  assert.deepEqual(
    digestFragments(len, cutPositions, { circular: false }),
    digestGolden.linearFragments,
  );
  assert.deepEqual(
    digestFragmentDetails(len, digestFixture.cuts, { circular: true }),
    digestGolden.circularDetails,
  );
  assert.deepEqual(
    digestFragmentSelectionRange(
      len,
      digestGolden.circularDetails[0],
      { circular: true },
    ),
    digestGolden.wrapSelection,
  );
  assert.equal(
    digestFragmentSequence(
      digestFixture.sequence,
      digestGolden.circularDetails[0],
      { circular: true },
    ),
    digestGolden.wrapSequence,
  );
});

test("digestFragmentDetails reports circular cut-site boundaries in gel order", () => {
  assert.deepEqual(
    digestFragmentDetails(
      10,
      [
        { name: "EcoRI", pos: 3 },
        { name: "BamHI", pos: 7 },
      ],
      { circular: true },
    ),
    [
      {
        start: 7,
        end: 3,
        length: 6,
        sourceIndex: 1,
        startCuts: ["BamHI"],
        endCuts: ["EcoRI"],
      },
      {
        start: 3,
        end: 7,
        length: 4,
        sourceIndex: 0,
        startCuts: ["EcoRI"],
        endCuts: ["BamHI"],
      },
    ],
  );
});

test("digestFragmentDetails leaves linear molecule ends uncut", () => {
  assert.deepEqual(
    digestFragmentDetails(
      10,
      [
        { name: "EcoRI", pos: 3 },
        { name: "BamHI", pos: 7 },
      ],
      { circular: false },
    ),
    [
      {
        start: 3,
        end: 7,
        length: 4,
        sourceIndex: 1,
        startCuts: ["EcoRI"],
        endCuts: ["BamHI"],
      },
      {
        start: 0,
        end: 3,
        length: 3,
        sourceIndex: 0,
        startCuts: [],
        endCuts: ["EcoRI"],
      },
      {
        start: 7,
        end: 10,
        length: 3,
        sourceIndex: 2,
        startCuts: ["BamHI"],
        endCuts: [],
      },
    ],
  );
});

test("digestFragmentDetails preserves multiple enzyme names at one cut", () => {
  const fragments = digestFragmentDetails(
    10,
    [
      { name: "XmaI", pos: 3 },
      { name: "SmaI", pos: 3 },
      { name: "BamHI", pos: 7 },
    ],
    { circular: true },
  );

  assert.deepEqual(fragments[1].startCuts, ["XmaI", "SmaI"]);
});

test("digestFragmentSelectionRange converts a circular fragment to inclusive OVE coordinates", () => {
  assert.deepEqual(
    digestFragmentSelectionRange(
      2686,
      { start: 3, end: 45, length: 42 },
      { circular: true },
    ),
    { start: 3, end: 44 },
  );
});

test("digestFragmentSelectionRange preserves circular fragments that cross the origin", () => {
  assert.deepEqual(
    digestFragmentSelectionRange(
      2686,
      { start: 45, end: 3, length: 2644 },
      { circular: true },
    ),
    { start: 45, end: 2 },
  );
});

test("digestFragmentSelectionRange selects the full circle for a single-cut digest", () => {
  assert.deepEqual(
    digestFragmentSelectionRange(
      12,
      { start: 5, end: 5, length: 12 },
      { circular: true },
    ),
    { start: 0, end: 11 },
  );
});

test("digestFragmentSelectionRange converts linear half-open fragments to inclusive ranges", () => {
  assert.deepEqual(
    digestFragmentSelectionRange(
      10,
      { start: 3, end: 7, length: 4 },
      { circular: false },
    ),
    { start: 3, end: 6 },
  );
});

test("digestFragmentSequence extracts a linear half-open fragment", () => {
  assert.equal(
    digestFragmentSequence(
      "AACCGGTTA",
      { start: 2, end: 6, length: 4 },
      { circular: false },
    ),
    "CCGG",
  );
});

test("digestFragmentSequence extracts a circular fragment that crosses the origin", () => {
  assert.equal(
    digestFragmentSequence(
      "AACCGGTTA",
      { start: 6, end: 2, length: 5 },
      { circular: true },
    ),
    "TTAAA",
  );
});

test("digestFragmentSequence rotates a single-cut circular fragment to the cut site", () => {
  assert.equal(
    digestFragmentSequence(
      "AACCGGTTA",
      { start: 4, end: 4, length: 9 },
      { circular: true },
    ),
    "GGTTAAACC",
  );
});

test("digestFragmentSequence preserves an uncut circular sequence from origin", () => {
  assert.equal(
    digestFragmentSequence(
      "AACCGGTTA",
      { start: 0, end: 9, length: 9, circular: true },
      { circular: true },
    ),
    "AACCGGTTA",
  );
});

test("digestFragmentSequenceData creates a linear unsaved map payload with provenance", () => {
  assert.deepEqual(
    digestFragmentSequenceData(
      {
        name: "pUC19",
        sequence: "AACCGGTTA",
        circular: true,
        features: [{ name: "source feature" }],
      },
      { start: 6, end: 2, length: 5 },
      {
        circular: true,
        label: "5 bp · BamHI 7 to EcoRI 3",
      },
    ),
    {
      circular: false,
      clonebenchProvenance: {
        fragmentEnd: 2,
        fragmentLength: 5,
        fragmentStart: 6,
        sourceCircular: true,
        sourceName: "pUC19",
        type: "restriction-digest-fragment",
      },
      description: "5 bp · BamHI 7 to EcoRI 3",
      features: [],
      name: "pUC19 5 bp digest fragment",
      parts: [],
      primers: [],
      sequence: "TTAAA",
    },
  );
});
