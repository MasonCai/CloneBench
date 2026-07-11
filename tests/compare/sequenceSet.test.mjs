// Golden tests for sequenceSet.js.
//
// Fixture source/license: all records are synthetic hand-written examples for
// this file (CC0/no third-party sequence content). No external sequence
// database, REBASE-derived data, pLannotate output, SnapGene private content, or
// Apple font is bundled.
//
// Expected values are hand-derived from the documented canonicalization model:
// - exact normalized DNA matches group together;
// - optional reverse-complement grouping uses the lexicographically smaller
//   orientation as key;
// - circular grouping canonicalizes rotations by Booth least-rotation.
//
// Boundary coverage: exact duplicates, reverse-complement duplicates, circular
// rotations, reverse-complement disabled, invalid character cleanup, empty
// records, raw string records, and deterministic duplicate summaries.
import assert from "node:assert/strict";
import { test } from "node:test";

import { compareSequenceSet } from "../../src/features/compare/sequenceSet.js";

test("groups exact normalized linear duplicates", () => {
  const result = compareSequenceSet([
    { id: "A", sequence: "atg c" },
    { id: "B", sequence: "ATGC" },
    { id: "C", sequence: "GGGG" },
  ]);

  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(result.summary, {
    totalRecords: 3,
    validRecords: 3,
    uniqueGroups: 2,
    duplicateGroups: 1,
    duplicateRecords: 1,
  });
  assert.equal(result.duplicateGroups[0].key, "ATGC");
  assert.deepEqual(
    result.duplicateGroups[0].records.map((record) => record.id),
    ["A", "B"],
  );
  assert.deepEqual(result.duplicates, [
    {
      id: "B",
      index: 1,
      length: 4,
      orientation: "forward",
      rotation: 0,
      representative: { id: "A", index: 0 },
      key: "ATGC",
    },
  ]);
});

test("groups reverse complements when enabled", () => {
  const result = compareSequenceSet([
    { id: "forward", sequence: "ATGCC" },
    { id: "reverse", sequence: "GGCAT" },
  ]);

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].key, "ATGCC");
  assert.deepEqual(
    result.groups[0].records.map((record) => [record.id, record.orientation]),
    [
      ["forward", "forward"],
      ["reverse", "reverse-complement"],
    ],
  );
});

test("keeps reverse complements separate when disabled", () => {
  const result = compareSequenceSet(
    [
      { id: "forward", sequence: "ATGCC" },
      { id: "reverse", sequence: "GGCAT" },
    ],
    { considerReverseComplement: false },
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.groups.length, 2);
  assert.equal(result.summary.duplicateGroups, 0);
});

test("groups circular rotations and reports rotation offsets", () => {
  const result = compareSequenceSet(
    [
      { id: "origin-a", sequence: "AAACCCGGG" },
      { id: "origin-b", sequence: "CCCGGGAAA" },
    ],
    { circular: true, considerReverseComplement: false },
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].key, "AAACCCGGG");
  assert.deepEqual(
    result.groups[0].records.map((record) => [record.id, record.rotation]),
    [
      ["origin-a", 0],
      ["origin-b", 6],
    ],
  );
});

test("circular reverse complements canonicalize together", () => {
  const result = compareSequenceSet(
    [
      { id: "a", sequence: "ATGCCCAA" },
      { id: "b", sequence: "TTGGGCAT" },
    ],
    { circular: true },
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.groups.length, 1);
  assert.deepEqual(
    result.groups[0].records.map((record) => record.orientation),
    ["forward", "reverse-complement"],
  );
});

test("normalizes RNA/junk, skips empty records, and accepts raw strings", () => {
  const result = compareSequenceSet([
    "augc",
    { id: "messy", sequence: "A-U-G-C-xx" },
    { id: "empty", sequence: "---" },
  ]);

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.summary.totalRecords, 3);
  assert.equal(result.summary.validRecords, 2);
  assert.equal(result.summary.duplicateRecords, 1);
  assert.deepEqual(
    result.groups[0].records.map((record) => record.id),
    ["record-1", "messy"],
  );
  assert.equal(
    result.warnings.some((warning) => warning.includes("removed non-DNA")),
    true,
  );
  assert.equal(
    result.warnings.some((warning) =>
      warning.includes("empty sequence skipped"),
    ),
    true,
  );
});

test("all-empty and bad input return explicit reasons", () => {
  assert.match(compareSequenceSet([]).reason, /at least one/);

  const result = compareSequenceSet([{ id: "empty", sequence: "---" }]);
  assert.equal(result.ok, false);
  assert.match(result.reason, /no non-empty/);
  assert.deepEqual(result.groups, []);
});
