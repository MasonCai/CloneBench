// Project-authored synthetic grouping metadata only (CC0).

import assert from "node:assert/strict";
import test from "node:test";

import {
  acceptSampleGroupReview,
  assessSampleGroupingReviewFreshness,
  createSampleGroupingReview,
  editSampleGroupReview,
  rejectSampleGroupReview,
  SAMPLE_GROUP_SOURCE,
  SAMPLE_GROUP_STATUS,
  updateSampleGroupingReviewFreshness,
} from "../../src/features/sequencing/sampleGroupingReview.js";
import {
  FILE_ROLE,
  suggestSequencingSampleGroups,
} from "../../src/features/sequencing/suggestSampleGroups.js";

const suggestionsFor = (files) => suggestSequencingSampleGroups(files);
const sangerPair = () =>
  suggestionsFor([
    { name: "clone-7_F.ab1", size: 100 },
    { name: "clone-7_R.ab1", size: 110 },
  ]);

test("creates a pending suggestion review without implicit confirmation or reference binding", () => {
  const review = createSampleGroupingReview(sangerPair());
  assert.equal(review.schemaVersion, 1);
  assert.equal(review.groups[0].status, SAMPLE_GROUP_STATUS.PENDING);
  assert.equal(review.groups[0].source, SAMPLE_GROUP_SOURCE.SUGGESTION);
  assert.equal("referenceId" in review, false);
  assert.equal("referenceId" in review.groups[0], false);
  assert.deepEqual(review.audit[0], {
    action: "create",
    groupId: null,
    outcome: "applied",
    reasonCodes: [],
    sequence: 1,
    source: "suggestion",
  });
});

test("accept and reject are explicit audited decisions", () => {
  const created = createSampleGroupingReview(sangerPair());
  const accepted = acceptSampleGroupReview(created, created.groups[0].groupId);
  assert.equal(created.groups[0].status, SAMPLE_GROUP_STATUS.PENDING);
  assert.equal(accepted.groups[0].status, SAMPLE_GROUP_STATUS.ACCEPTED);
  assert.equal(accepted.audit.at(-1).action, "accept");
  assert.equal(accepted.audit.at(-1).outcome, "applied");

  const rejected = rejectSampleGroupReview(
    accepted,
    accepted.groups[0].groupId,
  );
  assert.equal(rejected.groups[0].status, SAMPLE_GROUP_STATUS.REJECTED);
  assert.equal(rejected.audit.at(-1).action, "reject");
});

test("editing produces a manual pending draft and never confirms it", () => {
  const created = createSampleGroupingReview(sangerPair());
  const accepted = acceptSampleGroupReview(created, created.groups[0].groupId);
  const edited = editSampleGroupReview(accepted, accepted.groups[0].groupId, {
    sampleName: "  verified-clone-7  ",
    assignments: [
      { fileId: "file-1", role: FILE_ROLE.SANGER_FORWARD },
      { fileId: "file-2", role: FILE_ROLE.SANGER_REVERSE },
    ],
  });
  assert.equal(edited.groups[0].sampleName, "verified-clone-7");
  assert.equal(edited.groups[0].source, SAMPLE_GROUP_SOURCE.MANUAL);
  assert.equal(edited.groups[0].status, SAMPLE_GROUP_STATUS.PENDING);
  assert.equal(edited.audit.at(-1).source, SAMPLE_GROUP_SOURCE.MANUAL);
});

test("duplicate roles block acceptance and remain visible in the audit", () => {
  const created = createSampleGroupingReview(sangerPair());
  const edited = editSampleGroupReview(created, created.groups[0].groupId, {
    assignments: [
      { fileId: "file-1", role: FILE_ROLE.SANGER_FORWARD },
      { fileId: "file-2", role: FILE_ROLE.SANGER_FORWARD },
    ],
  });
  const accepted = acceptSampleGroupReview(edited, edited.groups[0].groupId);
  assert.equal(accepted.groups[0].status, SAMPLE_GROUP_STATUS.PENDING);
  assert.ok(accepted.groups[0].conflicts.includes("duplicate_role"));
  assert.equal(accepted.audit.at(-1).outcome, "blocked");
  assert.ok(accepted.audit.at(-1).reasonCodes.includes("duplicate_role"));
});

test("a manual role edit can resolve a duplicate-role suggestion conflict", () => {
  const suggestions = suggestionsFor([
    { name: "sample_F.ab1" },
    { name: "sample_F.ab1" },
  ]);
  const created = createSampleGroupingReview(suggestions);
  assert.ok(created.groups[0].conflicts.includes("duplicate_role"));
  const edited = editSampleGroupReview(created, created.groups[0].groupId, {
    assignments: [
      { fileId: "file-1", role: FILE_ROLE.SANGER_FORWARD },
      { fileId: "file-2", role: FILE_ROLE.SANGER_REVERSE },
    ],
  });
  assert.equal(edited.groups[0].conflicts.includes("duplicate_role"), false);
  assert.ok(edited.groups[0].conflicts.includes("duplicate_file_name"));
  const accepted = acceptSampleGroupReview(edited, edited.groups[0].groupId);
  assert.equal(accepted.groups[0].status, SAMPLE_GROUP_STATUS.ACCEPTED);
});

test("a missing pair is retained as a warning but can be explicitly accepted", () => {
  const suggestions = suggestionsFor([{ name: "sample_R2.fastq.gz" }]);
  const created = createSampleGroupingReview(suggestions);
  assert.ok(created.groups[0].conflicts.includes("illumina_mate_missing"));
  const accepted = acceptSampleGroupReview(created, created.groups[0].groupId);
  assert.equal(accepted.groups[0].status, SAMPLE_GROUP_STATUS.ACCEPTED);
  assert.ok(
    accepted.audit.at(-1).reasonCodes.includes("illumina_mate_missing"),
  );
});

test("an empty manual sample name blocks acceptance", () => {
  const created = createSampleGroupingReview(sangerPair());
  const edited = editSampleGroupReview(created, created.groups[0].groupId, {
    sampleName: "   ",
  });
  assert.ok(edited.groups[0].conflicts.includes("sample_name_missing"));
  const accepted = acceptSampleGroupReview(edited, edited.groups[0].groupId);
  assert.equal(accepted.groups[0].status, SAMPLE_GROUP_STATUS.PENDING);
  assert.equal(accepted.audit.at(-1).outcome, "blocked");
});

test("unknown group operations are ignored and audited without changing groups", () => {
  const created = createSampleGroupingReview(sangerPair());
  const next = acceptSampleGroupReview(created, "does-not-exist");
  assert.deepEqual(next.groups, created.groups);
  assert.equal(next.audit.at(-1).outcome, "ignored");
  assert.deepEqual(next.audit.at(-1).reasonCodes, ["unknown_group"]);
});

test("file metadata and file set changes make a saved review stale", () => {
  const created = createSampleGroupingReview(sangerPair());
  assert.deepEqual(assessSampleGroupingReviewFreshness(created, sangerPair()), {
    reasonCodes: [],
    status: "current",
  });

  const renamed = suggestionsFor([
    { name: "clone-8_F.ab1", size: 100 },
    { name: "clone-7_R.ab1", size: 110 },
  ]);
  const renamedFreshness = assessSampleGroupingReviewFreshness(
    created,
    renamed,
  );
  assert.equal(renamedFreshness.status, "stale");
  assert.ok(renamedFreshness.reasonCodes.includes("file_metadata_changed"));

  const removed = suggestionsFor([{ name: "clone-7_F.ab1", size: 100 }]);
  const updated = updateSampleGroupingReviewFreshness(created, removed);
  assert.equal(updated.freshness.status, "stale");
  assert.ok(updated.freshness.reasonCodes.includes("file_set_changed"));
  assert.equal(updated.audit.at(-1).action, "assess_freshness");
});

test("review state survives a JSON round trip without hidden values", () => {
  const created = createSampleGroupingReview(sangerPair());
  const edited = editSampleGroupReview(created, created.groups[0].groupId, {
    sampleName: "manual-name",
  });
  const roundTrip = JSON.parse(JSON.stringify(edited));
  assert.deepEqual(roundTrip, edited);
  assert.equal("confirmed" in roundTrip.groups[0], false);
  assert.equal("referenceId" in roundTrip.groups[0], false);
});
