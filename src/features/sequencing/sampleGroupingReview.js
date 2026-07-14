// Deterministic, serializable review state for metadata-only sample grouping.
// Editing never confirms a group. A caller must invoke acceptSampleGroupReview
// separately, and no operation creates a library/reference binding.

import { FILE_ROLE } from "./suggestSampleGroups.js";

export const SAMPLE_GROUPING_REVIEW_SCHEMA_VERSION = 1;

export const SAMPLE_GROUP_STATUS = Object.freeze({
  ACCEPTED: "accepted",
  PENDING: "pending",
  REJECTED: "rejected",
});

export const SAMPLE_GROUP_SOURCE = Object.freeze({
  MANUAL: "manual",
  SUGGESTION: "suggestion",
});

const KNOWN_ROLES = new Set(Object.values(FILE_ROLE));
const BLOCKING_CONFLICTS = new Set([
  "duplicate_file_assignment",
  "duplicate_role",
  "mixed_role_families",
  "no_file_assignments",
  "sample_name_missing",
  "unknown_file",
  "unknown_role",
]);
const RECALCULATED_CONFLICTS = new Set([
  "duplicate_file_assignment",
  "duplicate_role",
  "illumina_mate_missing",
  "mixed_role_families",
  "no_file_assignments",
  "sample_name_missing",
  "sanger_direction_missing",
  "unknown_file",
  "unknown_role",
]);

const unique = (values) => [...new Set(values)];
const copy = (value) => JSON.parse(JSON.stringify(value));
const cleanName = (value) => (typeof value === "string" ? value.trim() : "");

const roleFamily = (role) => {
  if (role === FILE_ROLE.SANGER_FORWARD || role === FILE_ROLE.SANGER_REVERSE) {
    return "sanger";
  }
  if (role === FILE_ROLE.ILLUMINA_R1 || role === FILE_ROLE.ILLUMINA_R2) {
    return "illumina";
  }
  return role === FILE_ROLE.UNKNOWN ? "unknown" : "artifact";
};

const inputSnapshot = (suggestions) => ({
  files: suggestions.files.map((file) => ({
    fileId: file.fileId,
    metadata: copy(file.metadata),
    suggestedGroupId: file.suggestedGroupId,
    suggestedRole: file.suggestedRole,
    suggestedSampleName: file.suggestedSampleName,
  })),
  groups: suggestions.groups.map((group) => ({
    conflicts: [...group.conflicts],
    fileIds: [...group.fileIds],
    groupId: group.groupId,
    suggestedSampleName: group.suggestedSampleName,
  })),
  suggestionSchemaVersion: suggestions.schemaVersion,
});

const assertSuggestions = (suggestions) => {
  if (
    !suggestions ||
    suggestions.schemaVersion !== 1 ||
    !Array.isArray(suggestions.files) ||
    !Array.isArray(suggestions.groups)
  ) {
    throw new TypeError(
      "Expected sample grouping suggestions with schemaVersion 1",
    );
  }
};

const assertReview = (review) => {
  if (
    !review ||
    review.schemaVersion !== SAMPLE_GROUPING_REVIEW_SCHEMA_VERSION ||
    !Array.isArray(review.files) ||
    !Array.isArray(review.groups) ||
    !Array.isArray(review.audit)
  ) {
    throw new TypeError("Expected sample grouping review with schemaVersion 1");
  }
};

const inheritedConflicts = (suggestions, group) => {
  const fileIds = new Set(group.fileIds);
  return unique([
    ...group.conflicts,
    ...suggestions.files
      .filter((file) => fileIds.has(file.fileId))
      .flatMap((file) => file.conflicts),
  ]);
};

const currentConflicts = (group, knownFileIds) => {
  // Preserve metadata-level suggestion warnings while recalculating assignment
  // conflicts so a manual edit can genuinely resolve them.
  const codes = group.suggestionConflicts.filter(
    (code) => !RECALCULATED_CONFLICTS.has(code),
  );
  const assignments = group.assignments;
  const roles = assignments.map((assignment) => assignment.role);
  const assignedFileIds = assignments.map((assignment) => assignment.fileId);
  const families = unique(
    roles.map(roleFamily).filter((family) => family !== "unknown"),
  );

  if (!group.sampleName) codes.push("sample_name_missing");
  if (assignments.length === 0) codes.push("no_file_assignments");
  if (unique(assignedFileIds).length !== assignedFileIds.length) {
    codes.push("duplicate_file_assignment");
  }
  if (unique(roles).length !== roles.length) codes.push("duplicate_role");
  if (families.length > 1) codes.push("mixed_role_families");
  if (assignments.some(({ fileId }) => !knownFileIds.has(fileId))) {
    codes.push("unknown_file");
  }
  if (
    roles.some((role) => !KNOWN_ROLES.has(role) || role === FILE_ROLE.UNKNOWN)
  ) {
    codes.push("unknown_role");
  }
  if (
    roles.includes(FILE_ROLE.ILLUMINA_R1) !==
    roles.includes(FILE_ROLE.ILLUMINA_R2)
  ) {
    codes.push("illumina_mate_missing");
  }
  if (
    roles.includes(FILE_ROLE.SANGER_FORWARD) !==
    roles.includes(FILE_ROLE.SANGER_REVERSE)
  ) {
    codes.push("sanger_direction_missing");
  }
  return unique(codes);
};

const auditEvent = (
  review,
  action,
  groupId,
  outcome,
  source,
  reasonCodes = [],
) => ({
  action,
  groupId,
  outcome,
  reasonCodes: unique(reasonCodes),
  sequence: review.audit.length + 1,
  source,
});

const updateGroup = (review, groupId, action, updater) => {
  assertReview(review);
  const next = copy(review);
  const index = next.groups.findIndex((group) => group.groupId === groupId);
  if (index < 0) {
    next.audit.push(
      auditEvent(next, action, groupId, "ignored", SAMPLE_GROUP_SOURCE.MANUAL, [
        "unknown_group",
      ]),
    );
    return next;
  }
  const result = updater(
    next.groups[index],
    new Set(next.files.map((file) => file.fileId)),
  );
  next.groups[index] = result.group;
  next.audit.push(
    auditEvent(
      next,
      action,
      groupId,
      result.outcome,
      result.group.source,
      result.reasonCodes,
    ),
  );
  return next;
};

export const createSampleGroupingReview = (suggestions) => {
  assertSuggestions(suggestions);
  const files = suggestions.files.map((file) => ({
    fileId: file.fileId,
    metadata: copy(file.metadata),
  }));
  const knownFileIds = new Set(files.map((file) => file.fileId));
  const groups = suggestions.groups.map((suggested) => {
    const group = {
      assignments: suggested.fileIds.map((fileId) => ({
        fileId,
        role:
          suggestions.files.find((file) => file.fileId === fileId)
            ?.suggestedRole ?? FILE_ROLE.UNKNOWN,
      })),
      conflicts: [],
      groupId: suggested.groupId,
      revision: 0,
      sampleName: cleanName(suggested.suggestedSampleName),
      source: SAMPLE_GROUP_SOURCE.SUGGESTION,
      status: SAMPLE_GROUP_STATUS.PENDING,
      suggestionConflicts: inheritedConflicts(suggestions, suggested),
    };
    group.conflicts = currentConflicts(group, knownFileIds);
    return group;
  });
  const review = {
    audit: [],
    files,
    freshness: { reasonCodes: [], status: "current" },
    groups,
    inputSnapshot: inputSnapshot(suggestions),
    schemaVersion: SAMPLE_GROUPING_REVIEW_SCHEMA_VERSION,
  };
  review.audit.push(
    auditEvent(
      review,
      "create",
      null,
      "applied",
      SAMPLE_GROUP_SOURCE.SUGGESTION,
    ),
  );
  return review;
};

export const editSampleGroupReview = (review, groupId, patch = {}) =>
  updateGroup(review, groupId, "edit", (group, knownFileIds) => {
    const next = {
      ...group,
      assignments: Array.isArray(patch.assignments)
        ? patch.assignments.map((assignment) => ({
            fileId:
              typeof assignment?.fileId === "string" ? assignment.fileId : "",
            role:
              typeof assignment?.role === "string"
                ? assignment.role
                : FILE_ROLE.UNKNOWN,
          }))
        : group.assignments,
      revision: group.revision + 1,
      sampleName: Object.hasOwn(patch, "sampleName")
        ? cleanName(patch.sampleName)
        : group.sampleName,
      source: SAMPLE_GROUP_SOURCE.MANUAL,
      status: SAMPLE_GROUP_STATUS.PENDING,
    };
    next.conflicts = currentConflicts(next, knownFileIds);
    return { group: next, outcome: "applied", reasonCodes: next.conflicts };
  });

export const acceptSampleGroupReview = (review, groupId) =>
  updateGroup(review, groupId, "accept", (group, knownFileIds) => {
    const conflicts = currentConflicts(group, knownFileIds);
    const blocking = conflicts.filter((code) => BLOCKING_CONFLICTS.has(code));
    if (blocking.length > 0) {
      return {
        group: { ...group, conflicts },
        outcome: "blocked",
        reasonCodes: blocking,
      };
    }
    return {
      group: {
        ...group,
        conflicts,
        revision: group.revision + 1,
        status: SAMPLE_GROUP_STATUS.ACCEPTED,
      },
      outcome: "applied",
      reasonCodes: conflicts,
    };
  });

export const rejectSampleGroupReview = (review, groupId) =>
  updateGroup(review, groupId, "reject", (group) => ({
    group: {
      ...group,
      revision: group.revision + 1,
      status: SAMPLE_GROUP_STATUS.REJECTED,
    },
    outcome: "applied",
    reasonCodes: group.conflicts,
  }));

export const assessSampleGroupingReviewFreshness = (review, suggestions) => {
  assertReview(review);
  assertSuggestions(suggestions);
  const before = review.inputSnapshot;
  const after = inputSnapshot(suggestions);
  const reasons = [];
  if (before.suggestionSchemaVersion !== after.suggestionSchemaVersion) {
    reasons.push("suggestion_schema_changed");
  }
  if (
    JSON.stringify(before.files.map(({ fileId }) => fileId)) !==
    JSON.stringify(after.files.map(({ fileId }) => fileId))
  ) {
    reasons.push("file_set_changed");
  }
  if (
    JSON.stringify(
      before.files.map(({ fileId, metadata }) => ({ fileId, metadata })),
    ) !==
    JSON.stringify(
      after.files.map(({ fileId, metadata }) => ({ fileId, metadata })),
    )
  ) {
    reasons.push("file_metadata_changed");
  }
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    reasons.push("suggestions_changed");
  }
  return {
    reasonCodes: unique(reasons),
    status: reasons.length > 0 ? "stale" : "current",
  };
};

export const updateSampleGroupingReviewFreshness = (review, suggestions) => {
  const next = copy(review);
  const freshness = assessSampleGroupingReviewFreshness(next, suggestions);
  next.freshness = freshness;
  next.audit.push(
    auditEvent(
      next,
      "assess_freshness",
      null,
      "applied",
      SAMPLE_GROUP_SOURCE.SUGGESTION,
      freshness.reasonCodes,
    ),
  );
  return next;
};
