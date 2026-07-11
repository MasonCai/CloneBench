// Golden tests for featureDiff.js.
//
// Fixture source/license: all features are synthetic annotations written for
// this test file (CC0/no third-party sequence content). Expected values are
// hand-derived from the documented matching contract: exact signature first,
// then unique stable key (id, else name+type), with duplicate keys left
// unpaired and surfaced as warnings.
//
// Boundary coverage: unchanged style-only difference ignored, coordinate and
// qualifier changes, id-based name/type changes, added/removed annotations,
// duplicate-key ambiguity, invalid feature skip, and circular origin-crossing
// coordinates.
import assert from "node:assert/strict";
import { test } from "node:test";

import { featureDiff } from "../../src/features/compare/featureDiff.js";

test("classifies unchanged, changed, added, and removed features", () => {
  const reference = [
    {
      id: "ori-1",
      name: "pMB1 ori",
      type: "rep_origin",
      start: 10,
      end: 110,
      strand: 1,
      qualifiers: { note: "copy-number control" },
      color: "#ff0000",
    },
    {
      name: "AmpR",
      type: "CDS",
      start: 200,
      end: 1050,
      strand: 1,
      qualifiers: { product: "beta-lactamase" },
    },
    {
      name: "lacZ alpha",
      type: "CDS",
      start: 1200,
      end: 1550,
      strand: -1,
      qualifiers: { product: "alpha peptide" },
    },
    { name: "old tag", type: "misc_feature", start: 1700, end: 1750 },
  ];
  const query = [
    {
      id: "ori-1",
      name: "pMB1 ori",
      type: "rep_origin",
      start: 10,
      end: 110,
      strand: 1,
      qualifiers: { note: "copy-number control" },
      color: "#00ff00",
    },
    {
      name: "AmpR",
      type: "CDS",
      start: 210,
      end: 1060,
      strand: 1,
      qualifiers: { product: "beta-lactamase" },
    },
    {
      name: "lacZ alpha",
      type: "CDS",
      start: 1200,
      end: 1550,
      strand: -1,
      qualifiers: { product: "alpha peptide", note: "codon optimized" },
    },
    { name: "new tag", type: "misc_feature", start: 1800, end: 1850 },
  ];

  const diff = featureDiff(reference, query);

  assert.equal(diff.ok, true);
  assert.deepEqual(diff.summary, {
    referenceCount: 4,
    queryCount: 4,
    unchangedCount: 1,
    changedCount: 2,
    addedCount: 1,
    removedCount: 1,
    skippedReference: 0,
    skippedQuery: 0,
  });
  assert.equal(diff.unchanged.length, 1);
  assert.equal(diff.unchanged[0].name, "pMB1 ori");
  assert.equal(diff.unchanged[0].qualifiers.note, "copy-number control");

  assert.equal(diff.changed[0].before.name, "AmpR");
  assert.deepEqual(diff.changed[0].changes, [
    { field: "start", before: 200, after: 210 },
    { field: "end", before: 1050, after: 1060 },
  ]);
  assert.equal(diff.changed[1].before.name, "lacZ alpha");
  assert.deepEqual(diff.changed[1].changes, [
    {
      field: "qualifiers",
      before: { product: "alpha peptide" },
      after: { note: "codon optimized", product: "alpha peptide" },
    },
  ]);

  assert.deepEqual(
    diff.added.map((feature) => feature.name),
    ["new tag"],
  );
  assert.deepEqual(
    diff.removed.map((feature) => feature.name),
    ["old tag"],
  );
  assert.deepEqual(diff.warnings, []);
});

test("id-based key can detect name and type changes", () => {
  const diff = featureDiff(
    [{ id: "f1", name: "old name", type: "misc_feature", start: 1, end: 5 }],
    [{ id: "f1", name: "new name", type: "promoter", start: 1, end: 5 }],
  );

  assert.equal(diff.changed.length, 1);
  assert.deepEqual(diff.changed[0].changes, [
    { field: "name", before: "old name", after: "new name" },
    { field: "type", before: "misc_feature", after: "promoter" },
  ]);
  assert.equal(diff.added.length, 0);
  assert.equal(diff.removed.length, 0);
});

test("duplicate stable keys are not guessed as changed pairs", () => {
  const diff = featureDiff(
    [
      { name: "repeat", type: "misc_feature", start: 1, end: 5 },
      { name: "repeat", type: "misc_feature", start: 10, end: 15 },
    ],
    [{ name: "repeat", type: "misc_feature", start: 2, end: 6 }],
  );

  assert.equal(diff.changed.length, 0);
  assert.equal(diff.removed.length, 2);
  assert.equal(diff.added.length, 1);
  assert.ok(
    diff.warnings.some((warning) => /ambiguous feature key/.test(warning)),
    `warnings: ${diff.warnings.join("; ")}`,
  );
});

test("invalid linear coordinates are skipped with warnings", () => {
  const diff = featureDiff(
    [
      { name: "valid", type: "misc_feature", start: 0, end: 5 },
      { name: "invalid", type: "misc_feature", start: 8, end: 3 },
      null,
    ],
    [{ name: "valid", type: "misc_feature", start: 0, end: 5 }],
    { sequenceLength: 20 },
  );

  assert.equal(diff.summary.referenceCount, 1);
  assert.equal(diff.summary.skippedReference, 2);
  assert.equal(diff.summary.unchangedCount, 1);
  assert.ok(
    diff.warnings.some((warning) => /invalid coordinates/.test(warning)),
    `warnings: ${diff.warnings.join("; ")}`,
  );
  assert.ok(
    diff.warnings.some((warning) => /not a feature object/.test(warning)),
    `warnings: ${diff.warnings.join("; ")}`,
  );
});

test("circular origin-crossing features are valid only in circular mode", () => {
  const reference = [
    { name: "wrap", type: "misc_feature", start: 90, end: 10, strand: 1 },
  ];
  const query = [
    { name: "wrap", type: "misc_feature", start: 92, end: 12, strand: 1 },
  ];

  const linear = featureDiff(reference, query, { sequenceLength: 100 });
  assert.equal(linear.summary.referenceCount, 0);
  assert.equal(linear.summary.queryCount, 0);
  assert.equal(linear.summary.skippedReference, 1);
  assert.equal(linear.summary.skippedQuery, 1);

  const circular = featureDiff(reference, query, {
    circular: true,
    sequenceLength: 100,
  });
  assert.equal(circular.summary.referenceCount, 1);
  assert.equal(circular.summary.queryCount, 1);
  assert.equal(circular.changed.length, 1);
  assert.deepEqual(circular.changed[0].changes, [
    { field: "start", before: 90, after: 92 },
    { field: "end", before: 10, after: 12 },
  ]);
});
