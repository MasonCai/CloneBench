import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildCommonFeatureAnnotations,
  buildCommonFeatureAnnotationsWithOptions,
  COMMON_FEATURES,
  COMMON_FEATURES_DATA_SOURCE,
  findCommonFeatureMatches,
  getCommonFeatureAutoAnnotateList,
  reverseComplementDnaSequence,
} from "../../src/features/annotation/commonFeatures.js";
import { loadGolden, loadSynthetic } from "../corpus/loadCorpus.mjs";

const stripVolatile = (matches) =>
  matches.map(({ featureId, name, start, end, strand, type }) => ({
    end,
    featureId,
    name,
    start,
    strand,
    type,
  }));

test("common feature seed set records source metadata for every motif", () => {
  assert.equal(COMMON_FEATURES_DATA_SOURCE.id, "common-features-v0.1");
  assert.ok(COMMON_FEATURES_DATA_SOURCE.lastChecked);
  const sourceIds = new Set(
    COMMON_FEATURES_DATA_SOURCE.sources.map((source) => source.id),
  );

  for (const feature of COMMON_FEATURES) {
    assert.match(feature.sequence, /^[ACGT]+$/);
    assert.ok(feature.sourceIds.length, `${feature.name} should cite sources`);
    for (const sourceId of feature.sourceIds) {
      assert.ok(sourceIds.has(sourceId), `${feature.name}: ${sourceId}`);
    }
  }
});

test("common feature list is available only to feature auto-annotation", () => {
  assert.equal(
    getCommonFeatureAutoAnnotateList({ annotationType: "part" }),
    undefined,
  );
  const response = getCommonFeatureAutoAnnotateList(
    { annotationType: "feature" },
    { title: "Common features" },
  );
  assert.equal(response.title, "Common features");
  assert.equal(response.list.length, COMMON_FEATURES.length);
  assert.deepEqual(
    response.list.map(({ matchType, isRegex }) => [matchType, isRegex]),
    COMMON_FEATURES.map(() => ["dna", false]),
  );
  assert.equal(typeof response.matchAnnotations, "function");
});

test("common feature matcher covers forward, reverse-complement, and origin-crossing golden cases", () => {
  const fixture = loadSynthetic("common-features-t5");
  const golden = loadGolden("common-features-t5");
  assert.deepEqual(
    stripVolatile(findCommonFeatureMatches(fixture)),
    golden.expectedMatches,
  );
});

test("custom auto-annotation path returns review-ready annotations from the same matcher", () => {
  const fixture = loadSynthetic("common-features-t5");
  const response = getCommonFeatureAutoAnnotateList({
    annotationType: "feature",
  });
  assert.deepEqual(
    stripVolatile(response.matchAnnotations({ sequenceData: fixture })),
    loadGolden("common-features-t5").expectedMatches,
  );
  assert.deepEqual(
    stripVolatile(buildCommonFeatureAnnotations(fixture)),
    loadGolden("common-features-t5").expectedMatches,
  );
});

test("custom auto-annotation skips exact existing features", () => {
  const sequence = [
    "AAA",
    "TAATACGACTCACTATAGGG",
    "CCCC",
    "TGTAAAACGACGGCCAGT",
    "TTT",
  ].join("");
  const existing = {
    old: {
      name: "T7 promoter",
      type: "promoter",
      start: 3,
      end: 22,
      strand: 1,
    },
  };
  const all = buildCommonFeatureAnnotationsWithOptions({
    circular: false,
    features: existing,
    sequence,
  });
  const newOnly = buildCommonFeatureAnnotationsWithOptions(
    {
      circular: false,
      features: existing,
      sequence,
    },
    { skipExisting: true },
  );
  assert.deepEqual(
    all.map((feature) => feature.name),
    ["T7 promoter", "M13 Forward (-21) primer site"],
  );
  assert.deepEqual(
    newOnly.map((feature) => feature.name),
    ["M13 Forward (-21) primer site"],
  );

  const response = getCommonFeatureAutoAnnotateList({
    annotationType: "feature",
  });
  assert.deepEqual(
    response
      .matchAnnotations({
        sequenceData: { circular: false, features: existing, sequence },
      })
      .map((feature) => feature.name),
    ["M13 Forward (-21) primer site"],
  );
});

test("reverse complement helper keeps coordinates tests readable", () => {
  assert.equal(
    reverseComplementDnaSequence("TGTAAAACGACGGCCAGT"),
    "ACTGGCCGTCGTTTTACA",
  );
});
