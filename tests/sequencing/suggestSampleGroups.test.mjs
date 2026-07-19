// Project-authored synthetic filename metadata only (CC0).

import assert from "node:assert/strict";
import test from "node:test";

import {
  FILE_ROLE,
  suggestSequencingSampleGroups,
} from "../../src/features/sequencing/suggestSampleGroups.js";

const byName = (result, name) =>
  result.files.find((file) => file.metadata.name === name);

test("suggests common Sanger forward/reverse files as one reviewable group", () => {
  const result = suggestSequencingSampleGroups([
    { name: "clone-07_F.ab1", size: 1234 },
    { name: "clone-07_REV.ab1", size: 1250 },
  ]);
  assert.equal(
    byName(result, "clone-07_F.ab1").suggestedRole,
    FILE_ROLE.SANGER_FORWARD,
  );
  assert.equal(
    byName(result, "clone-07_REV.ab1").suggestedRole,
    FILE_ROLE.SANGER_REVERSE,
  );
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].suggestedSampleName, "clone_07");
  assert.deepEqual(result.groups[0].conflicts, []);
});

test("preserves numeric clone identifiers in Sanger sample names", () => {
  const result = suggestSequencingSampleGroups([
    { name: "clone_007_F.ab1" },
    { name: "clone_007_R.ab1" },
  ]);
  assert.equal(result.groups[0].suggestedSampleName, "clone_007");
});

test("recognizes standard Illumina R1/R2 lane naming without treating lane tokens as samples", () => {
  const result = suggestSequencingSampleGroups([
    { name: "sample_A_S12_L001_R1_001.fastq.gz" },
    { name: "sample_A_S12_L001_R2_001.fastq.gz" },
  ]);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].suggestedSampleName, "sample_A");
  assert.deepEqual(
    result.files.map((file) => file.suggestedRole),
    [FILE_ROLE.ILLUMINA_R1, FILE_ROLE.ILLUMINA_R2],
  );
});

test("artifact names produce suggestions but do not claim unknown FASTA record counts", () => {
  const uninspected = suggestSequencingSampleGroups([
    { name: "plasmid-3_consensus.fasta" },
    { name: "plasmid-3_reference.gbk", recordCount: 1 },
  ]);
  assert.equal(
    byName(uninspected, "plasmid-3_consensus.fasta").suggestedRole,
    FILE_ROLE.CONSENSUS,
  );
  assert.equal(
    byName(uninspected, "plasmid-3_consensus.fasta").confidence,
    "medium",
  );
  assert.ok(
    byName(uninspected, "plasmid-3_consensus.fasta").reasons.includes(
      "record_count_not_available",
    ),
  );
  assert.equal(
    byName(uninspected, "plasmid-3_reference.gbk").suggestedRole,
    FILE_ROLE.REFERENCE,
  );

  const multi = suggestSequencingSampleGroups([
    { name: "plasmid-3_consensus.fasta", recordCount: 4 },
  ]);
  assert.equal(multi.files[0].suggestedRole, FILE_ROLE.UNKNOWN);
  assert.ok(
    multi.files[0].conflicts.includes("multi_record_sequence_ambiguous"),
  );
});

test("conflicting direction or mate markers are unknown rather than guessed", () => {
  const result = suggestSequencingSampleGroups([
    { name: "clone_F_REV.ab1" },
    { name: "sample_R1_R2.fastq.gz" },
  ]);
  result.files.forEach((file) => {
    assert.equal(file.suggestedRole, FILE_ROLE.UNKNOWN);
    assert.equal(file.suggestedGroupId, null);
    assert.ok(file.conflicts.includes("conflicting_role_markers"));
  });
});

test("missing extensions and marker-free files remain ungrouped and unknown", () => {
  const result = suggestSequencingSampleGroups([
    { name: "sample_R1" },
    { name: "trace.ab1" },
    { name: "reads.fastq.gz" },
    { name: "sequences.fasta" },
  ]);
  assert.equal(result.groups.length, 0);
  assert.deepEqual(
    result.files.map((file) => file.suggestedRole),
    [
      FILE_ROLE.UNKNOWN,
      FILE_ROLE.UNKNOWN,
      FILE_ROLE.UNKNOWN,
      FILE_ROLE.UNKNOWN,
    ],
  );
  assert.ok(result.files[0].reasons.includes("missing_file_extension"));
});

test("duplicate names and duplicate roles surface conflicts without merging facts", () => {
  const result = suggestSequencingSampleGroups([
    { name: "sample_R1.fastq.gz" },
    { name: "sample_R1.fastq.gz" },
    { name: "sample_R2.fastq.gz" },
  ]);
  assert.ok(result.files[0].conflicts.includes("duplicate_file_name"));
  assert.ok(result.files[1].conflicts.includes("duplicate_file_name"));
  assert.ok(result.groups[0].conflicts.includes("duplicate_role"));
  assert.equal(result.groups[0].confidence, "low");
});

test("an orphan mate stays a suggestion and reports its missing counterpart", () => {
  const result = suggestSequencingSampleGroups([
    { name: "sample-9_R2.fastq.gz" },
  ]);
  assert.equal(result.files[0].suggestedRole, FILE_ROLE.ILLUMINA_R2);
  assert.ok(result.groups[0].conflicts.includes("illumina_mate_missing"));
});

test("output is plain JSON and never contains an implicit confirmation or reference binding", () => {
  const result = suggestSequencingSampleGroups([
    { name: "sample_design.gbk", recordCount: 1, size: 99 },
  ]);
  const roundTrip = JSON.parse(JSON.stringify(result));
  assert.deepEqual(roundTrip, result);
  assert.equal("confirmed" in result.files[0], false);
  assert.equal("referenceId" in result.files[0], false);
  assert.equal(result.files[0].metadata.size, 99);
});
