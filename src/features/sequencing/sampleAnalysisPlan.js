// Turn an explicit sample-grouping review into deterministic run boundaries.
//
// This module does not parse or align sequences. Its only job is to prevent
// files from several recognized biological samples being folded into one
// verdict. A single recognized group keeps the existing batch behavior. Two
// or more groups require an explicit, complete review before per-sample runs
// can be created.

import { SAMPLE_GROUP_STATUS } from "./sampleGroupingReview.js";

export const SAMPLE_ANALYSIS_MODE = Object.freeze({
  BATCH: "batch",
  BLOCKED: "blocked",
  PER_SAMPLE: "per_sample",
});

const unique = (values) => [...new Set(values)];
const fileName = (file) =>
  typeof file?.name === "string" ? file.name.trim() : "";

const blocked = (reasonCodes, details = {}) => ({
  mode: SAMPLE_ANALYSIS_MODE.BLOCKED,
  plans: [],
  reasonCodes: unique(reasonCodes),
  schemaVersion: 1,
  ...details,
});

const assertReview = (review) => {
  if (
    !review ||
    review.schemaVersion !== 1 ||
    !Array.isArray(review.files) ||
    !Array.isArray(review.groups)
  ) {
    throw new TypeError("Expected sample grouping review with schemaVersion 1");
  }
};

const batchPlan = (files, reasonCodes = []) => ({
  mode: SAMPLE_ANALYSIS_MODE.BATCH,
  plans: [
    {
      fileIds: files.map((_file, index) => `file-${index + 1}`),
      readIndexes: files.map((_file, index) => index),
      roles: [],
      sampleId: "current-batch",
      sampleName: null,
      warningCodes: unique(reasonCodes),
    },
  ],
  reasonCodes: unique(reasonCodes),
  schemaVersion: 1,
});

export const buildSampleAnalysisPlan = (review, inputFiles) => {
  const files = Array.isArray(inputFiles) ? inputFiles : [];
  if (!review) return batchPlan(files, ["grouping_not_available"]);
  assertReview(review);
  if (review.freshness?.status === "stale") {
    return blocked(["grouping_review_stale"]);
  }
  if (review.files.length !== files.length) {
    return blocked(["grouping_review_stale", "file_set_changed"]);
  }

  const fileIndexes = new Map();
  for (let index = 0; index < review.files.length; index += 1) {
    const reviewed = review.files[index];
    if (
      fileName(reviewed.metadata) !== fileName(files[index]) ||
      fileIndexes.has(reviewed.fileId)
    ) {
      return blocked(["grouping_review_stale", "file_metadata_changed"]);
    }
    fileIndexes.set(reviewed.fileId, index);
  }

  const groups = review.groups;
  if (groups.length < 2 && review.origin !== "managed") {
    return batchPlan(
      files,
      groups.length === 0 ? ["no_sample_groups"] : ["single_sample_group"],
    );
  }

  const statuses = unique(groups.map((group) => group.status));
  if (statuses.length === 1 && statuses[0] === SAMPLE_GROUP_STATUS.REJECTED) {
    return batchPlan(files, ["grouping_rejected_explicitly"]);
  }
  if (groups.some((group) => group.status !== SAMPLE_GROUP_STATUS.ACCEPTED)) {
    return blocked(["grouping_review_required"]);
  }

  const usedFileIds = [];
  const plans = groups.map((group) => {
    const assignments = Array.isArray(group.assignments)
      ? group.assignments
      : [];
    const fileIds = assignments.map((assignment) => assignment.fileId);
    usedFileIds.push(...fileIds);
    return {
      fileIds,
      readIndexes: fileIds.map((id) => fileIndexes.get(id)),
      roles: assignments.map((assignment) => ({
        fileId: assignment.fileId,
        role: assignment.role,
      })),
      sampleId: group.groupId,
      sampleName: group.sampleName,
      warningCodes: [...group.conflicts],
    };
  });

  if (
    usedFileIds.length !== unique(usedFileIds).length ||
    plans.some((plan) => plan.readIndexes.some((index) => index === undefined))
  ) {
    return blocked(["invalid_group_assignments"]);
  }
  if (usedFileIds.length !== files.length) {
    return blocked(["unassigned_files"]);
  }

  return {
    mode: SAMPLE_ANALYSIS_MODE.PER_SAMPLE,
    plans,
    reasonCodes: [],
    schemaVersion: 1,
  };
};
