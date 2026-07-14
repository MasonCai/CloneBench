// Project-authored synthetic filename metadata only (CC0; no sequence data).
// Expected values exercise conservative UI contracts, not biological claims.

import assert from "node:assert/strict";
import test from "node:test";

import {
  ANALYSIS_AVAILABILITY,
  inspectSequencingAsset,
  OBSERVATION_KIND,
  resolveSequencingMethod,
  selectSequencingAnalysisProfile,
  SEQUENCING_METHOD,
  suggestSequencingModality,
} from "../../src/features/sequencing/sequencingModality.js";

test("AB1 metadata produces a high-confidence Sanger trace suggestion", () => {
  const result = suggestSequencingModality([
    { name: "clone-07_F.ab1" },
    { name: "clone-07_R.ab1" },
  ]);
  assert.equal(result.suggestedMethod, SEQUENCING_METHOD.SANGER);
  assert.equal(result.observationKind, OBSERVATION_KIND.TRACE);
  assert.equal(result.confidence, "high");
  assert.equal(result.requiresReview, false);
});

test("paired Illumina-style FASTQ stays reviewable but identifies paired short reads", () => {
  const result = suggestSequencingModality([
    { name: "sample_A_S1_L001_R1_001.fastq.gz" },
    { name: "sample_A_S1_L001_R2_001.fastq.gz" },
  ]);
  assert.equal(result.suggestedMethod, SEQUENCING_METHOD.SHORT_READ);
  assert.equal(result.observationKind, OBSERVATION_KIND.PAIRED_READS);
  assert.equal(result.confidence, "medium");
  assert.equal(result.requiresReview, true);
});

test("FASTQ alone never guesses short-read versus long-read", () => {
  const result = suggestSequencingModality([{ name: "sample.fastq.gz" }]);
  assert.equal(result.suggestedMethod, SEQUENCING_METHOD.UNKNOWN);
  assert.equal(result.observationKind, OBSERVATION_KIND.READS);
  assert.ok(result.reasons.includes("fastq_method_ambiguous"));
  assert.equal(result.requiresReview, true);
});

test("ONT and PacBio filename markers provide reviewable long-read suggestions", () => {
  for (const name of ["clone_ont_reads.fastq.gz", "clone_hifi_reads.fastq"]) {
    const inspected = inspectSequencingAsset({ name });
    assert.equal(inspected.method, SEQUENCING_METHOD.LONG_READ);
    assert.equal(inspected.observationKind, OBSERVATION_KIND.READS);
    assert.equal(inspected.confidence, "medium");
  }
});

test("generic consensus is an observation kind, not a silently invented generation", () => {
  const generic = suggestSequencingModality([
    { name: "clone_consensus.fasta", recordCount: 1 },
  ]);
  assert.equal(generic.suggestedMethod, SEQUENCING_METHOD.UNKNOWN);
  assert.equal(generic.observationKind, OBSERVATION_KIND.CONSENSUS);
  assert.ok(generic.reasons.includes("consensus_method_ambiguous"));

  const nanopore = suggestSequencingModality([
    { name: "clone_nanopore_consensus.gbk", recordCount: 1 },
  ]);
  assert.equal(nanopore.suggestedMethod, SEQUENCING_METHOD.LONG_READ);
  assert.equal(nanopore.observationKind, OBSERVATION_KIND.CONSENSUS);
  assert.equal(nanopore.requiresReview, true);
});

test("explicit reference assets do not contaminate observation modality", () => {
  const result = suggestSequencingModality([
    { name: "design.gbk", role: "reference" },
    { name: "clone_F.ab1" },
  ]);
  assert.equal(result.suggestedMethod, SEQUENCING_METHOD.SANGER);
  assert.equal(result.observationKind, OBSERVATION_KIND.TRACE);
  assert.equal(result.assets[0].observationKind, OBSERVATION_KIND.REFERENCE);
});

test("mixed known methods are conflicted instead of being ranked", () => {
  const result = suggestSequencingModality([
    { name: "clone_F.ab1" },
    { name: "clone_R1.fastq.gz" },
  ]);
  assert.equal(result.suggestedMethod, SEQUENCING_METHOD.UNKNOWN);
  assert.ok(result.conflicts.includes("mixed_sequencing_methods"));
  assert.equal(result.requiresReview, true);
});

test("manual method selection is the only confirmed resolution", () => {
  const suggestion = suggestSequencingModality([{ name: "reads.fastq.gz" }]);
  assert.deepEqual(resolveSequencingMethod(suggestion), {
    confirmed: false,
    method: SEQUENCING_METHOD.UNKNOWN,
    source: "suggested",
  });
  assert.deepEqual(
    resolveSequencingMethod(suggestion, SEQUENCING_METHOD.LONG_READ),
    {
      confirmed: true,
      method: SEQUENCING_METHOD.LONG_READ,
      source: "manual",
    },
  );
  assert.throws(
    () => resolveSequencingMethod(suggestion, "third_generation"),
    /manual sequencing method/,
  );
});

test("analysis profiles expose current support without pretending raw-read engines exist", () => {
  const sanger = suggestSequencingModality([{ name: "clone_F.ab1" }]);
  assert.deepEqual(
    selectSequencingAnalysisProfile({ hasReference: true, modality: sanger }),
    {
      availability: ANALYSIS_AVAILABILITY.READY,
      profileId: "sanger_reference_compare",
      reasons: [],
    },
  );

  const consensus = suggestSequencingModality([
    { name: "clone_consensus.fasta" },
  ]);
  assert.equal(
    selectSequencingAnalysisProfile({ hasReference: true, modality: consensus })
      .availability,
    ANALYSIS_AVAILABILITY.READY,
  );
  assert.equal(
    selectSequencingAnalysisProfile({
      hasReference: false,
      modality: consensus,
    }).availability,
    ANALYSIS_AVAILABILITY.BLOCKED,
  );

  const shortReads = suggestSequencingModality([
    { name: "sample_R1.fastq.gz" },
    { name: "sample_R2.fastq.gz" },
  ]);
  const planned = selectSequencingAnalysisProfile({
    hasReference: true,
    modality: shortReads,
  });
  assert.equal(planned.availability, ANALYSIS_AVAILABILITY.PLANNED);
  assert.equal(planned.profileId, "short_read_reference_compare");
  assert.ok(planned.reasons.includes("raw_read_analysis_not_implemented"));
});

test("unresolved and incompatible raw-read methods stay blocked", () => {
  const ambiguous = suggestSequencingModality([{ name: "reads.fastq.gz" }]);
  const unresolved = selectSequencingAnalysisProfile({
    hasReference: false,
    modality: ambiguous,
  });
  assert.equal(unresolved.availability, ANALYSIS_AVAILABILITY.BLOCKED);
  assert.ok(unresolved.reasons.includes("sequencing_method_required"));

  const longRead = selectSequencingAnalysisProfile({
    hasReference: false,
    method: SEQUENCING_METHOD.LONG_READ,
    modality: ambiguous,
  });
  assert.equal(longRead.availability, ANALYSIS_AVAILABILITY.PLANNED);
  assert.equal(longRead.profileId, "long_read_de_novo");

  const incompatible = selectSequencingAnalysisProfile({
    hasReference: true,
    method: SEQUENCING_METHOD.SANGER,
    modality: ambiguous,
  });
  assert.equal(incompatible.availability, ANALYSIS_AVAILABILITY.BLOCKED);
  assert.ok(incompatible.reasons.includes("method_observation_incompatible"));
});

test("empty input stays unresolved and blocked", () => {
  const empty = suggestSequencingModality([]);
  assert.equal(empty.suggestedMethod, SEQUENCING_METHOD.UNKNOWN);
  assert.equal(empty.observationKind, OBSERVATION_KIND.UNKNOWN);
  assert.equal(empty.requiresReview, true);
  assert.equal(
    selectSequencingAnalysisProfile({ modality: empty }).availability,
    ANALYSIS_AVAILABILITY.BLOCKED,
  );
});

test("the contract is serializable and contains no implicit confirmation", () => {
  const result = suggestSequencingModality([{ name: "clone_F.ab1" }]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.equal("confirmed" in result, false);
  assert.equal(result.schemaVersion, 1);
});
