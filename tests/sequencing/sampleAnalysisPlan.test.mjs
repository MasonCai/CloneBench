// Project-authored grouping metadata only (CC0). No sequence content.

import assert from "node:assert/strict";
import test from "node:test";

import {
  buildSampleAnalysisPlan,
  SAMPLE_ANALYSIS_MODE,
} from "../../src/features/sequencing/sampleAnalysisPlan.js";
import {
  acceptSampleGroupReview,
  createSampleGroupingReview,
  rejectSampleGroupReview,
} from "../../src/features/sequencing/sampleGroupingReview.js";
import { suggestSequencingSampleGroups } from "../../src/features/sequencing/suggestSampleGroups.js";

const files = [
  { name: "clone-1_F.ab1" },
  { name: "clone-1_R.ab1" },
  { name: "clone-2_F.ab1" },
  { name: "clone-2_R.ab1" },
];

const reviewFor = (input = files) =>
  createSampleGroupingReview(suggestSequencingSampleGroups(input));

test("one recognized sample preserves the existing single-batch run", () => {
  const oneSample = files.slice(0, 2);
  const plan = buildSampleAnalysisPlan(reviewFor(oneSample), oneSample);
  assert.equal(plan.mode, SAMPLE_ANALYSIS_MODE.BATCH);
  assert.deepEqual(plan.plans[0].readIndexes, [0, 1]);
  assert.deepEqual(plan.reasonCodes, ["single_sample_group"]);
});

test("multiple samples block until every group is explicitly accepted", () => {
  const review = reviewFor();
  assert.equal(review.groups.length, 2);
  const plan = buildSampleAnalysisPlan(review, files);
  assert.equal(plan.mode, SAMPLE_ANALYSIS_MODE.BLOCKED);
  assert.deepEqual(plan.reasonCodes, ["grouping_review_required"]);
});

test("accepted groups become independent sample run boundaries", () => {
  let review = reviewFor();
  for (const group of review.groups) {
    review = acceptSampleGroupReview(review, group.groupId);
  }
  const plan = buildSampleAnalysisPlan(review, files);
  assert.equal(plan.mode, SAMPLE_ANALYSIS_MODE.PER_SAMPLE);
  assert.deepEqual(
    plan.plans.map(({ sampleName, readIndexes }) => ({
      readIndexes,
      sampleName,
    })),
    [
      { readIndexes: [0, 1], sampleName: "clone_1" },
      { readIndexes: [2, 3], sampleName: "clone_2" },
    ],
  );
});

test("rejecting every suggestion explicitly restores batch behavior", () => {
  let review = reviewFor();
  for (const group of review.groups) {
    review = rejectSampleGroupReview(review, group.groupId);
  }
  const plan = buildSampleAnalysisPlan(review, files);
  assert.equal(plan.mode, SAMPLE_ANALYSIS_MODE.BATCH);
  assert.deepEqual(plan.plans[0].readIndexes, [0, 1, 2, 3]);
  assert.deepEqual(plan.reasonCodes, ["grouping_rejected_explicitly"]);
});

test("partial review and unassigned files never silently disappear", () => {
  let partial = reviewFor();
  partial = acceptSampleGroupReview(partial, partial.groups[0].groupId);
  assert.deepEqual(buildSampleAnalysisPlan(partial, files).reasonCodes, [
    "grouping_review_required",
  ]);

  let accepted = reviewFor();
  for (const group of accepted.groups) {
    accepted = acceptSampleGroupReview(accepted, group.groupId);
  }
  accepted.groups[0].assignments.pop();
  assert.deepEqual(buildSampleAnalysisPlan(accepted, files).reasonCodes, [
    "unassigned_files",
  ]);
});

test("stale file order or names block a previously reviewed plan", () => {
  const review = reviewFor();
  const renamed = files.map((file, index) =>
    index === 0 ? { name: "renamed_F.ab1" } : file,
  );
  const plan = buildSampleAnalysisPlan(review, renamed);
  assert.equal(plan.mode, SAMPLE_ANALYSIS_MODE.BLOCKED);
  assert.ok(plan.reasonCodes.includes("grouping_review_stale"));
  assert.ok(plan.reasonCodes.includes("file_metadata_changed"));
});

test("plans are serializable and contain indexes, not private file objects", () => {
  let review = reviewFor();
  for (const group of review.groups) {
    review = acceptSampleGroupReview(review, group.groupId);
  }
  const plan = buildSampleAnalysisPlan(review, files);
  assert.deepEqual(JSON.parse(JSON.stringify(plan)), plan);
  assert.equal(JSON.stringify(plan).includes("content"), false);
});
