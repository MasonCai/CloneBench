// Golden tests for mapDiffReport.js.
//
// Fixture source/license: all records are synthetic plasmid-map examples
// written for this test file (CC0/no third-party sequence content). They do
// not bundle external databases, proprietary map content, commercial kit
// recipes, REBASE-derived data, pLannotate output, SnapGene private content, or
// Apple fonts.
//
// Expected values are hand-derived from the documented composition contract:
// mapDiffReport must preserve sequenceDiff's 0-based reference coordinates and
// featureDiff's 0-based half-open feature semantics, then summarize them
// without inventing biological conclusions.
//
// Boundary coverage: linear SNV/insertion/deletion accounting, feature
// changed/added/removed classification, circular query rotation, ambiguous
// feature warnings, and JS DP guard failure propagation.
import assert from "node:assert/strict";
import { test } from "node:test";

import { mapDiffReport } from "../../src/features/compare/mapDiffReport.js";

test("builds a review-ready report from sequence and feature diffs", () => {
  const reference = {
    name: "ref-plasmid",
    sequence: "AAACCCGGGTTT",
    features: [
      { id: "ori", name: "ori", type: "rep_origin", start: 0, end: 3 },
      { name: "AmpR", type: "CDS", start: 3, end: 9, strand: 1 },
      { name: "old tag", type: "misc_feature", start: 9, end: 12 },
    ],
  };
  const query = {
    name: "query-plasmid",
    sequence: "AAATCCCGGGTA",
    features: [
      { id: "ori", name: "ori", type: "rep_origin", start: 0, end: 3 },
      { name: "AmpR", type: "CDS", start: 4, end: 10, strand: 1 },
      { name: "new tag", type: "misc_feature", start: 10, end: 12 },
    ],
  };

  const report = mapDiffReport({ reference, query });

  assert.equal(report.ok, true);
  assert.deepEqual(report.summary, {
    referenceName: "ref-plasmid",
    queryName: "query-plasmid",
    circular: false,
    referenceLength: 12,
    queryLength: 12,
    editDistance: 3,
    variantCount: 3,
    snvCount: 1,
    insertionCount: 1,
    deletionCount: 1,
    queryRotation: 0,
    featureUnchangedCount: 1,
    featureChangedCount: 1,
    featureAddedCount: 1,
    featureRemovedCount: 1,
    warningCount: 0,
  });
  assert.deepEqual(report.sequence.variants, [
    { type: "insertion", pos: 3, ref: "", alt: "T", length: 1 },
    { type: "deletion", pos: 9, ref: "T", alt: "", length: 1 },
    { type: "snv", pos: 11, ref: "T", alt: "A" },
  ]);
  assert.deepEqual(report.features.changed[0].changes, [
    { field: "start", before: 3, after: 4 },
    { field: "end", before: 9, after: 10 },
  ]);
  assert.match(report.report.title, /ref-plasmid vs query-plasmid/);
  assert.match(report.report.text, /Variant 1: Insertion before 3: \+T/);
  assert.match(report.report.text, /Changed 1: AmpR CDS/);
  assert.match(report.report.text, /Warnings\n {2}Warnings: none/);
});

test("preserves circular sequence rotation and origin-crossing features", () => {
  const reference = {
    sequence: "AAACCCGGGTTT",
    features: [{ name: "wrap", type: "misc_feature", start: 10, end: 2 }],
  };
  const query = {
    sequence: "GGGTTTAAACCC",
    features: [{ name: "wrap", type: "misc_feature", start: 10, end: 2 }],
  };

  const report = mapDiffReport({ reference, query, circular: true });

  assert.equal(report.ok, true);
  assert.equal(report.summary.editDistance, 0);
  assert.equal(report.summary.variantCount, 0);
  assert.equal(report.summary.queryRotation, 6);
  assert.equal(report.summary.featureUnchangedCount, 1);
  assert.match(report.report.text, /Circular query rotation: 6/);
});

test("aggregates feature ambiguity warnings without hiding the report", () => {
  const report = mapDiffReport({
    reference: {
      sequence: "AACCGGTT",
      features: [
        { name: "repeat", type: "misc_feature", start: 1, end: 3 },
        { name: "repeat", type: "misc_feature", start: 5, end: 7 },
      ],
    },
    query: {
      sequence: "AACCGGTT",
      features: [{ name: "repeat", type: "misc_feature", start: 2, end: 4 }],
    },
  });

  assert.equal(report.ok, true);
  assert.equal(report.summary.warningCount, 1);
  assert.ok(report.warnings[0].includes("ambiguous feature key"));
  assert.match(report.report.text, /Warning 1: ambiguous feature key/);
});

test("keeps feature-detail truncation visible with per-group overflow rows", () => {
  // Regression: the summary reports the full changed/added/removed counts, but
  // the detail block caps them (12/8/8). Without an overflow row the report
  // silently lists 12 of, say, 30 changed features — the count and the listed
  // rows disagree with no indication. The variants block already appends an
  // "Additional variants" row; the feature groups must do the same.
  const sequence = "ACGT".repeat(15); // 60 bp, identical -> no variant noise
  const mk = (prefix, n, coord) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${prefix}${i}`,
      name: `${prefix}${i}`,
      type: "misc_feature",
      ...coord(i),
    }));

  const report = mapDiffReport({
    reference: {
      sequence,
      features: [
        ...mk("chg", 13, (i) => ({ start: i, end: i + 1 })),
        ...mk("rem", 9, (i) => ({ start: 20 + i, end: 21 + i })),
      ],
    },
    query: {
      sequence,
      features: [
        ...mk("chg", 13, (i) => ({ start: i, end: i + 2 })),
        ...mk("add", 9, (i) => ({ start: 40 + i, end: 41 + i })),
      ],
    },
  });

  assert.equal(report.ok, true);
  assert.equal(report.summary.featureChangedCount, 13);
  assert.equal(report.summary.featureAddedCount, 9);
  assert.equal(report.summary.featureRemovedCount, 9);

  const { text } = report.report;
  // Each group is capped but its overflow is disclosed (13->12, 9->8, 9->8).
  assert.match(text, /Additional changed features: 1/);
  assert.match(text, /Additional added features: 1/);
  assert.match(text, /Additional removed features: 1/);
  // The cap itself still holds: the 13th changed row is not listed.
  assert.match(text, /Changed 12:/);
  assert.equal(/Changed 13:/.test(text), false);
});

test("propagates sequence diff guard failure instead of emitting a partial success", () => {
  const report = mapDiffReport({
    reference: "A".repeat(50),
    query: "A".repeat(50),
    maxCells: 100,
  });

  assert.equal(report.ok, false);
  assert.equal(report.features, null);
  assert.equal(report.report, null);
  assert.match(report.reason, /exceeds JS DP limit/);
  assert.equal(report.sequence.summary.referenceLength, 50);
});

test("rejects missing records with an explicit reason", () => {
  const report = mapDiffReport({ reference: null, query: "ACGT" });

  assert.equal(report.ok, false);
  assert.equal(report.sequence, null);
  assert.equal(report.features, null);
  assert.match(report.reason, /reference must be/);
});
