// Edge-case regression tests for the T5 common-feature matcher (node --test).
//
// Complements tests/annotation/commonFeatures.test.mjs (the golden suite) by
// pinning the harder invariants an adversarial sweep verified but the golden
// fixture does not cover: reverse-complement + circular origin-crossing, the
// linear "no false wrap" guard, degenerate input, overlapping repeats, and the
// known (latent) double-emission for palindromic motifs.
//
// Coordinates are 0-based inclusive; strand -1 = reverse complement; for an
// origin-crossing match start > end. All inputs are synthetic.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  COMMON_FEATURES,
  findCommonFeatureMatches,
  reverseComplementDnaSequence,
} from "../../src/features/annotation/commonFeatures.js";

const T7 = "TAATACGACTCACTATAGGG"; // a shipped seed motif (T7 promoter, forward)

const matchesFor = (sequence, circular, featureId, features) =>
  findCommonFeatureMatches({ sequence, circular }, features).filter(
    (m) => m.featureId === featureId,
  );

// The golden covers forward-origin-crossing and linear RC, but NOT the
// combination — the trickiest coordinate mapping. Pin it here.
test("reverse-complement match across the origin: strand -1 with start > end", () => {
  const rc = reverseComplementDnaSequence(T7); // CCCTATAGTGAGTCGTATTA
  // Place rc(T7) so it wraps the origin: forward[23..29]=rc[0..6], [0..12]=rc[7..19].
  const sequence = rc.slice(7) + "AAAAAAAAAA" + rc.slice(0, 7); // length 30
  const matches = matchesFor(sequence, true, "t7-promoter");
  assert.equal(matches.length, 1);
  assert.deepEqual(
    {
      start: matches[0].start,
      end: matches[0].end,
      strand: matches[0].strand,
    },
    { start: 23, end: 12, strand: -1 },
  );
});

// A linear sequence must never wrap; the same layout must wrap when circular.
test("linear input never yields an origin-crossing match; circular does", () => {
  const sequence = T7.slice(15) + "CCCCCCCCCC" + T7.slice(0, 15); // length 30
  assert.deepEqual(matchesFor(sequence, false, "t7-promoter"), []);
  const circular = matchesFor(sequence, true, "t7-promoter");
  assert.equal(circular.length, 1);
  assert.ok(
    circular[0].start > circular[0].end,
    "a genuine circular wrap has start > end",
  );
});

test("a motif longer than the sequence yields no match and does not throw", () => {
  assert.deepEqual(
    findCommonFeatureMatches({ sequence: "ACGT", circular: true }),
    [],
  );
});

test("overlapping/tandem forward occurrences are each found exactly once", () => {
  const sequence = T7 + T7; // length 40, no spacer
  assert.deepEqual(
    matchesFor(sequence, false, "t7-promoter").map((m) => [
      m.start,
      m.end,
      m.strand,
    ]),
    [
      [0, 19, 1],
      [20, 39, 1],
    ],
  );
});

// A palindromic (self-reverse-complement) motif is reported on BOTH strands at
// identical coordinates. This is currently latent: every shipped seed is
// non-palindromic, so it cannot occur with the default list. Pin both facts so
// that adding a palindromic seed — or de-duplicating the output — is a
// deliberate product decision rather than a silent change.
test("shipped seed motifs are all non-palindromic", () => {
  for (const feature of COMMON_FEATURES) {
    assert.notEqual(
      feature.sequence,
      reverseComplementDnaSequence(feature.sequence),
      `${feature.name} is palindromic — revisit the double-emission contract`,
    );
  }
});

test("a palindromic custom motif emits both strands at the same coordinates", () => {
  const palindrome = [
    { id: "pal", name: "Palindrome", sequence: "GGATCC", type: "misc_feature" },
  ];
  const matches = findCommonFeatureMatches(
    { sequence: "AAAAGGATCCAAAA", circular: false },
    palindrome,
  );
  assert.deepEqual(
    matches.map((m) => [m.start, m.end, m.strand]),
    [
      [4, 9, 1],
      [4, 9, -1],
    ],
  );
});
