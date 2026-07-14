// Conservative, metadata-only suggestions for a sequencing-results inbox.
//
// This module deliberately does not open files, inspect sequence content, bind
// a library reference, or claim that two files belong to the same biological
// sample. It only turns recognizable filename conventions into reviewable UI
// suggestions. Callers must keep every suggestion editable and unconfirmed.

export const FILE_ROLE = Object.freeze({
  CONSENSUS: "consensus",
  ILLUMINA_R1: "illumina_r1",
  ILLUMINA_R2: "illumina_r2",
  REFERENCE: "reference",
  SANGER_FORWARD: "sanger_forward",
  SANGER_REVERSE: "sanger_reverse",
  UNKNOWN: "unknown",
});

export const SUGGESTION_CONFIDENCE = Object.freeze({
  HIGH: "high",
  LOW: "low",
  MEDIUM: "medium",
  NONE: "none",
});

const SANGER_EXTENSIONS = new Set(["ab", "ab1", "abif"]);
const FASTQ_EXTENSIONS = new Set(["fastq", "fq"]);
const SEQUENCE_EXTENSIONS = new Set([
  "fa",
  "fasta",
  "fas",
  "fna",
  "gb",
  "gbk",
  "genbank",
]);

const FORWARD_MARKERS = new Set(["f", "for", "forward", "fwd"]);
const REVERSE_MARKERS = new Set(["r", "rev", "reverse"]);
const CONSENSUS_MARKERS = new Set(["assembly", "cons", "consensus"]);
const REFERENCE_MARKERS = new Set(["design", "ref", "reference"]);
const TECHNICAL_MARKER = /^(?:l\d{3}|s\d+|\d{3})$/i;

const splitExtension = (name) => {
  const rawName = typeof name === "string" ? name.trim() : "";
  const withoutCompression = rawName.replace(/\.gz$/i, "");
  const match = withoutCompression.match(/\.([^.]+)$/);
  return {
    baseName: match
      ? withoutCompression.slice(0, -match[0].length)
      : withoutCompression,
    compressed: withoutCompression !== rawName,
    extension: match ? match[1].toLowerCase() : "",
    rawName,
  };
};

const tokenize = (baseName) =>
  baseName
    .split(/[\s._-]+/)
    .map((token) => token.trim())
    .filter(Boolean);

const roleFamily = (role) => {
  if (role.startsWith("sanger_")) return "sanger";
  if (role.startsWith("illumina_")) return "illumina";
  return "artifact";
};

const normalizedSample = (tokens, markers, removeTechnicalMarkers) => {
  const remaining = tokens.filter((token) => {
    const lower = token.toLowerCase();
    return (
      !markers.has(lower) &&
      !(removeTechnicalMarkers && TECHNICAL_MARKER.test(lower))
    );
  });
  if (remaining.length === 0) return null;
  return {
    key: remaining.join("-").toLowerCase(),
    name: remaining.join("_"),
  };
};

const noSuggestion = (reasons, conflicts = []) => ({
  confidence: SUGGESTION_CONFIDENCE.NONE,
  confidenceScore: 0,
  conflicts,
  reasons,
  role: FILE_ROLE.UNKNOWN,
  sample: null,
});

const inspectMetadata = (file) => {
  const { baseName, compressed, extension, rawName } = splitExtension(
    file?.name,
  );
  const tokens = tokenize(baseName);
  const lowerTokens = tokens.map((token) => token.toLowerCase());
  const markerSet = new Set();
  const roleCandidates = [];
  const reasons = [];
  const conflicts = [];

  if (!rawName) return noSuggestion(["missing_file_name"]);
  if (!extension) return noSuggestion(["missing_file_extension"]);

  const isFastq = FASTQ_EXTENSIONS.has(extension);
  const isSanger = SANGER_EXTENSIONS.has(extension);
  const isSequence = SEQUENCE_EXTENSIONS.has(extension);
  if (!isFastq && !isSanger && !isSequence) {
    return noSuggestion(["unsupported_file_extension"]);
  }
  if (compressed && !isFastq) {
    conflicts.push("compression_not_expected_for_file_type");
  }

  const forward = lowerTokens.filter((token) => FORWARD_MARKERS.has(token));
  const reverse = lowerTokens.filter((token) => REVERSE_MARKERS.has(token));
  const r1 = lowerTokens.filter((token) => token === "r1");
  const r2 = lowerTokens.filter((token) => token === "r2");
  const consensus = lowerTokens.filter((token) => CONSENSUS_MARKERS.has(token));
  const reference = lowerTokens.filter((token) => REFERENCE_MARKERS.has(token));

  if (isSanger) {
    forward.forEach((marker) => markerSet.add(marker));
    reverse.forEach((marker) => markerSet.add(marker));
    if (forward.length > 0) roleCandidates.push(FILE_ROLE.SANGER_FORWARD);
    if (reverse.length > 0) roleCandidates.push(FILE_ROLE.SANGER_REVERSE);
    reasons.push("sanger_file_extension");
  } else if (isFastq) {
    r1.forEach((marker) => markerSet.add(marker));
    r2.forEach((marker) => markerSet.add(marker));
    if (r1.length > 0) roleCandidates.push(FILE_ROLE.ILLUMINA_R1);
    if (r2.length > 0) roleCandidates.push(FILE_ROLE.ILLUMINA_R2);
    reasons.push("fastq_file_extension");
    if (!compressed) reasons.push("fastq_not_compressed");
  } else {
    consensus.forEach((marker) => markerSet.add(marker));
    reference.forEach((marker) => markerSet.add(marker));
    if (consensus.length > 0) roleCandidates.push(FILE_ROLE.CONSENSUS);
    if (reference.length > 0) roleCandidates.push(FILE_ROLE.REFERENCE);
    reasons.push("sequence_file_extension");
  }

  if (roleCandidates.length === 0) {
    const missingReason = isSanger
      ? "sanger_direction_missing"
      : isFastq
        ? "illumina_mate_marker_missing"
        : "artifact_role_marker_missing";
    return noSuggestion([...reasons, missingReason], conflicts);
  }
  if (roleCandidates.length > 1) {
    return noSuggestion(
      [...reasons, "conflicting_role_markers"],
      [...conflicts, "conflicting_role_markers"],
    );
  }

  const recordCount = Number.isInteger(file?.recordCount)
    ? file.recordCount
    : null;
  if (isSequence && recordCount === null) {
    reasons.push("record_count_not_available");
  }
  if (isSequence && recordCount !== null && recordCount !== 1) {
    return noSuggestion(
      [...reasons, "multi_record_sequence_ambiguous"],
      [...conflicts, "multi_record_sequence_ambiguous"],
    );
  }

  const role = roleCandidates[0];
  reasons.push("role_marker_in_file_name");
  const sample = normalizedSample(tokens, markerSet, isFastq);
  if (!sample) reasons.push("sample_name_missing");
  const score = isSequence ? (recordCount === 1 ? 0.9 : 0.65) : 0.95;
  return {
    confidence:
      score >= 0.9 ? SUGGESTION_CONFIDENCE.HIGH : SUGGESTION_CONFIDENCE.MEDIUM,
    confidenceScore: score,
    conflicts,
    reasons,
    role,
    sample,
  };
};

const unique = (items) => [...new Set(items)];

const makeFileSuggestion = (file, index) => {
  const inspected = inspectMetadata(file);
  return {
    confidence: inspected.confidence,
    confidenceScore: inspected.confidenceScore,
    conflicts: [...inspected.conflicts],
    fileId: `file-${index + 1}`,
    fileIndex: index,
    metadata: {
      name: typeof file?.name === "string" ? file.name : "",
      recordCount: Number.isInteger(file?.recordCount)
        ? file.recordCount
        : null,
      size:
        typeof file?.size === "number" && Number.isFinite(file.size)
          ? file.size
          : null,
    },
    reasons: [...inspected.reasons],
    suggestedGroupId: null,
    suggestedRole: inspected.role,
    suggestedSampleName: inspected.sample?.name ?? null,
    _groupKey: inspected.sample?.key ?? null,
  };
};

const duplicateNameConflicts = (files) => {
  const byName = new Map();
  files.forEach((file) => {
    const name = file.metadata.name.trim().toLowerCase();
    if (!name) return;
    const matches = byName.get(name) ?? [];
    matches.push(file);
    byName.set(name, matches);
  });
  for (const matches of byName.values()) {
    if (matches.length < 2) continue;
    matches.forEach((file) => file.conflicts.push("duplicate_file_name"));
  }
};

const groupSuggestions = (files) => {
  const pending = new Map();
  files.forEach((file) => {
    if (!file._groupKey || file.suggestedRole === FILE_ROLE.UNKNOWN) return;
    const matches = pending.get(file._groupKey) ?? [];
    matches.push(file);
    pending.set(file._groupKey, matches);
  });

  return [...pending.entries()].map(([key, members], groupIndex) => {
    const groupId = `suggested-group-${groupIndex + 1}`;
    members.forEach((file) => {
      file.suggestedGroupId = groupId;
    });
    const roles = members.map((file) => file.suggestedRole);
    const families = unique(roles.map(roleFamily));
    const conflicts = [];
    if (unique(roles).length !== roles.length) conflicts.push("duplicate_role");
    if (families.length > 1) conflicts.push("mixed_role_families");
    if (
      roles.includes(FILE_ROLE.ILLUMINA_R1) !==
      roles.includes(FILE_ROLE.ILLUMINA_R2)
    ) {
      conflicts.push("illumina_mate_missing");
    }
    if (
      roles.includes(FILE_ROLE.SANGER_FORWARD) !==
      roles.includes(FILE_ROLE.SANGER_REVERSE)
    ) {
      conflicts.push("sanger_direction_missing");
    }
    return {
      confidence: conflicts.some((code) =>
        ["duplicate_role", "mixed_role_families"].includes(code),
      )
        ? SUGGESTION_CONFIDENCE.LOW
        : members.reduce(
            (lowest, file) =>
              file.confidenceScore < lowest.score
                ? { label: file.confidence, score: file.confidenceScore }
                : lowest,
            { label: SUGGESTION_CONFIDENCE.HIGH, score: 1 },
          ).label,
      conflicts,
      fileIds: members.map((file) => file.fileId),
      groupId,
      reasons: ["shared_normalized_sample_name"],
      suggestedSampleName: members[0].suggestedSampleName,
      _key: key,
    };
  });
};

// Return serializable suggestions only. The `confirmed` state intentionally
// does not exist in this contract: accepting or editing a suggestion belongs
// to the UI/application layer and must be an explicit user action.
export const suggestSequencingSampleGroups = (input) => {
  const list = Array.isArray(input) ? input : [];
  const files = list.map(makeFileSuggestion);
  duplicateNameConflicts(files);
  const groups = groupSuggestions(files);
  const conflicts = files.flatMap((file) =>
    unique(file.conflicts).map((code) => ({
      code,
      fileIds: [file.fileId],
      groupId: file.suggestedGroupId,
    })),
  );
  groups.forEach((group) => {
    group.conflicts.forEach((code) =>
      conflicts.push({
        code,
        fileIds: [...group.fileIds],
        groupId: group.groupId,
      }),
    );
  });

  return {
    conflicts,
    files: files.map(({ _groupKey, ...file }) => ({
      ...file,
      conflicts: unique(file.conflicts),
    })),
    groups: groups.map(({ _key, ...group }) => group),
    schemaVersion: 1,
  };
};
