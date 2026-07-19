// Verification record payload builder.
//
// This layer turns UI-friendly verification results into a storage-friendly,
// privacy-preserving evidence payload. It deliberately keeps only summary
// fields; raw reads, raw references, quality arrays, and gapped alignment
// strings stay out of the durable record by default.

import { VERDICT } from "./verifySequencing.js";

export const VERIFICATION_RECORD_ENGINE = "verifySequencing";
export const VERIFICATION_RECORD_ENGINE_VERSION = "v0.2-exact-match";

export const VERIFICATION_RECORD_VERDICT = Object.freeze({
  ...VERDICT,
  BLOCKED: "BLOCKED",
});

export const VERIFICATION_RECORD_SOURCE_SURFACE = Object.freeze({
  EDITOR: "editor",
  RESULTS_WORKSPACE: "results_workspace",
});

const ALLOWED_VERDICTS = new Set(Object.values(VERIFICATION_RECORD_VERDICT));
const ALLOWED_SOURCE_SURFACES = new Set(
  Object.values(VERIFICATION_RECORD_SOURCE_SURFACE),
);
const ALLOWED_SEQUENCING_METHODS = new Set([
  "sanger",
  "short_read",
  "long_read",
  "unknown",
]);
const VARIANT_KEYS = Object.freeze([
  "type",
  "refPos",
  "ref",
  "read",
  "bases",
  "readId",
]);

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const requireObject = (value, name) => {
  if (!isObject(value)) {
    throw new TypeError(`${name} must be an object`);
  }
  return value;
};

const requireNonEmptyString = (value, name) => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${name} must be a non-empty string`);
  }
  return value;
};

const requirePositiveInteger = (value, name) => {
  if (!Number.isInteger(value) || value < 1) {
    throw new TypeError(`${name} must be a positive integer`);
  }
  return value;
};

const numberOr = (value, fallback, name) => {
  const resolved = value ?? fallback;
  if (typeof resolved !== "number" || !Number.isFinite(resolved)) {
    throw new TypeError(`${name} must be a finite number`);
  }
  return resolved;
};

const integerOr = (value, fallback, name) => {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved < 0) {
    throw new TypeError(`${name} must be a non-negative integer`);
  }
  return resolved;
};

const booleanOr = (value, fallback) =>
  typeof value === "boolean" ? value : fallback;

const stringOrNull = (value) =>
  typeof value === "string" && value.trim() !== "" ? value : null;

const arrayOfStrings = (value) =>
  Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];

const normalizeSangerTrimAudits = (value) => {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    throw new TypeError("analysisParameters.sangerTrims must be an array");
  }
  return value.map((item) => {
    const audit = requireObject(item, "sanger trim audit");
    const range = requireObject(audit.range, "sanger trim audit.range");
    const start = integerOr(range.start, null, "sanger trim range.start");
    const end = integerOr(range.end, null, "sanger trim range.end");
    const sourceBaseCount = integerOr(
      audit.sourceBaseCount,
      null,
      "sanger trim sourceBaseCount",
    );
    if (start >= end || end > sourceBaseCount) {
      throw new TypeError("sanger trim range is outside the source read");
    }
    if (audit.baseCallsChanged !== false) {
      throw new TypeError("sanger trim audit must preserve base calls");
    }
    const selectionSource = requireNonEmptyString(
      audit.selectionSource,
      "sanger trim selectionSource",
    );
    if (selectionSource !== "user" && selectionSource !== "recommended") {
      throw new TypeError("unsupported sanger trim selectionSource");
    }
    return {
      readId: requireNonEmptyString(audit.readId, "sanger trim readId"),
      policyVersion: requireNonEmptyString(
        audit.policyVersion,
        "sanger trim policyVersion",
      ),
      selectionSource,
      coordinateConvention: "zero-based-half-open",
      range: { start, end, length: end - start },
      sourceBaseCount,
      retainedBaseCount: end - start,
      minimumRetainedBases: requirePositiveInteger(
        audit.minimumRetainedBases,
        "sanger trim minimumRetainedBases",
      ),
      baseCallsChanged: false,
    };
  });
};

const normalizeSequencingMethod = (value) => {
  if (value == null) return null;
  if (!ALLOWED_SEQUENCING_METHODS.has(value)) {
    throw new TypeError(`unsupported sequencing method: ${String(value)}`);
  }
  return value;
};

export const normalizeVerificationVerdict = (result) => {
  const r = requireObject(result, "result");
  if (r.importReport?.blocked === true) {
    return VERIFICATION_RECORD_VERDICT.BLOCKED;
  }
  if (!ALLOWED_VERDICTS.has(r.verdict)) {
    throw new TypeError(
      `unsupported verification verdict: ${String(r.verdict)}`,
    );
  }
  return r.verdict;
};

const sanitizeVariant = (variant) => {
  const v = requireObject(variant, "variant");
  const sanitized = {};
  for (const key of VARIANT_KEYS) {
    if (v[key] !== undefined) sanitized[key] = v[key];
  }
  return sanitized;
};

const summarizeRead = (read) => {
  const r = requireObject(read, "read");
  const variants = Array.isArray(r.variants) ? r.variants : [];
  const aligned = r.aligned === true;

  return {
    id: r.id ?? null,
    aligned,
    identity: numberOr(r.identity, 0, "read.identity"),
    refStart: aligned ? integerOr(r.refStart, null, "read.refStart") : null,
    refEnd: aligned ? integerOr(r.refEnd, null, "read.refEnd") : null,
    strand: r.strand === 1 || r.strand === -1 ? r.strand : null,
    crossesOrigin: Boolean(r.crossesOrigin),
    variantCount: variants.length,
  };
};

export const buildVerificationEvidence = (
  result,
  {
    engine = VERIFICATION_RECORD_ENGINE,
    engineVersion = VERIFICATION_RECORD_ENGINE_VERSION,
  } = {},
) => {
  const r = requireObject(result, "result");
  const evidence = requireObject(r.evidence, "result.evidence");
  const reads = Array.isArray(r.reads) ? r.reads.map(summarizeRead) : [];
  const variants = Array.isArray(r.variants)
    ? r.variants.map(sanitizeVariant)
    : [];
  const sangerTrims = normalizeSangerTrimAudits(
    r.analysisParameters?.sangerTrims,
  );
  const method = normalizeSequencingMethod(r.analysisParameters?.method);

  const referenceLength = integerOr(
    evidence.referenceLength,
    null,
    "evidence.referenceLength",
  );
  const coverage = numberOr(evidence.coverage, null, "evidence.coverage");
  if (coverage < 0 || coverage > 1) {
    throw new TypeError("evidence.coverage must be between 0 and 1");
  }

  const variantCount = integerOr(
    evidence.variantCount,
    variants.length,
    "evidence.variantCount",
  );

  const durableEvidence = {
    engine,
    engineVersion,
    referenceLength,
    circular: booleanOr(evidence.circular, true),
    coverage,
    totalReads: integerOr(
      evidence.totalReads,
      reads.length,
      "evidence.totalReads",
    ),
    alignedReads: integerOr(
      evidence.alignedReads,
      reads.filter((read) => read.aligned).length,
      "evidence.alignedReads",
    ),
    unalignedReads: Array.isArray(evidence.unalignedReads)
      ? [...evidence.unalignedReads]
      : [],
    variantCount,
    variantsByType: {
      snv: integerOr(evidence.variantsByType?.snv, 0, "variantsByType.snv"),
      insertion: integerOr(
        evidence.variantsByType?.insertion,
        0,
        "variantsByType.insertion",
      ),
      deletion: integerOr(
        evidence.variantsByType?.deletion,
        0,
        "variantsByType.deletion",
      ),
    },
    reads,
    variants,
  };
  if (method || sangerTrims.length > 0) {
    durableEvidence.analysisParameters = {
      ...(method ? { method } : {}),
      ...(sangerTrims.length > 0 ? { sangerTrims } : {}),
    };
  }
  return durableEvidence;
};

const normalizeInspect = (inspect) => {
  if (!isObject(inspect)) {
    return {
      ok: true,
      blockingErrors: [],
      formatWarnings: [],
      lossy: false,
      severity: "info",
    };
  }

  return {
    ok: inspect.ok !== false,
    blockingErrors: arrayOfStrings(inspect.blockingErrors),
    formatWarnings: arrayOfStrings(inspect.formatWarnings),
    lossy: inspect.lossy === true,
    severity:
      inspect.severity === "error" || inspect.severity === "warning"
        ? inspect.severity
        : "info",
  };
};

export const normalizeImportReport = (importReport) => {
  if (!isObject(importReport)) {
    return {
      reference: normalizeInspect(null),
      reads: [],
      anyLossy: false,
      blocked: false,
    };
  }

  return {
    reference: normalizeInspect(importReport.reference),
    reads: Array.isArray(importReport.reads)
      ? importReport.reads.map((read) => ({
          id: read?.id ?? null,
          ...normalizeInspect(read),
        }))
      : [],
    anyLossy: importReport.anyLossy === true,
    blocked: importReport.blocked === true,
  };
};

export const normalizeInputFileMetadata = (files = []) => {
  const fileList = Array.isArray(files) ? files : [files];

  return fileList
    .filter((file) => isObject(file))
    .map((file) => {
      const bytes = file.bytes ?? file.size ?? null;
      if (
        bytes !== null &&
        (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0)
      ) {
        throw new TypeError("input file bytes must be a non-negative number");
      }

      return {
        role: stringOrNull(file.role) ?? "input",
        name: stringOrNull(file.name ?? file.fileName) ?? "unnamed",
        bytes,
        sha256: stringOrNull(file.sha256 ?? file.checksum),
      };
    });
};

export const createVerificationRecordPayload = ({
  sequenceId,
  sequenceVersion,
  sourceSurface,
  referenceName,
  referenceChecksum,
  result,
  inputFiles = [],
  userNote = null,
  createdAt = new Date().toISOString(),
} = {}) => {
  requireNonEmptyString(sequenceId, "sequenceId");
  requirePositiveInteger(sequenceVersion, "sequenceVersion");
  requireNonEmptyString(referenceName, "referenceName");
  requireNonEmptyString(referenceChecksum, "referenceChecksum");
  requireNonEmptyString(createdAt, "createdAt");

  if (!ALLOWED_SOURCE_SURFACES.has(sourceSurface)) {
    throw new TypeError(
      `unsupported verification source surface: ${sourceSurface}`,
    );
  }

  const evidence = buildVerificationEvidence(result);
  const verdict = normalizeVerificationVerdict(result);

  return {
    sequenceId,
    sequenceVersion,
    sourceSurface,
    referenceName,
    referenceChecksum,
    referenceLength: evidence.referenceLength,
    referenceCircular: evidence.circular,
    verdict,
    coverage: evidence.coverage,
    totalReads: evidence.totalReads,
    alignedReads: evidence.alignedReads,
    variantCount: evidence.variantCount,
    evidence,
    importReport: normalizeImportReport(result?.importReport),
    inputFiles: normalizeInputFileMetadata(inputFiles),
    userNote: userNote == null ? null : String(userNote),
    createdAt,
  };
};

// Exact Tauri command shape shared by Editor Verify and the batch results
// workspace. Keeping JSON serialization here prevents the two surfaces from
// silently persisting different evidence contracts.
export const createVerificationRecordInput = (options = {}) => {
  const payload = createVerificationRecordPayload(options);
  return {
    sequenceId: payload.sequenceId,
    expectedSequenceVersion: payload.sequenceVersion,
    sourceSurface: payload.sourceSurface,
    referenceName: payload.referenceName,
    referenceChecksum: payload.referenceChecksum,
    referenceLength: payload.referenceLength,
    referenceCircular: payload.referenceCircular,
    verdict: payload.verdict,
    coverage: payload.coverage,
    totalReads: payload.totalReads,
    alignedReads: payload.alignedReads,
    variantCount: payload.variantCount,
    evidenceJson: JSON.stringify(payload.evidence),
    importReportJson: JSON.stringify(payload.importReport),
    inputFilesJson: JSON.stringify(payload.inputFiles),
    userNote: payload.userNote,
  };
};

export const coveredRangesFromVerificationEvidence = (evidence) => {
  const length = Number(evidence?.referenceLength);
  if (!Number.isInteger(length) || length <= 0) return [];
  const circular = Boolean(evidence?.circular);
  const ranges = [];
  for (const read of Array.isArray(evidence?.reads) ? evidence.reads : []) {
    if (
      read?.aligned !== true ||
      !Number.isInteger(read.refStart) ||
      !Number.isInteger(read.refEnd)
    ) {
      continue;
    }
    const rawStart = read.refStart;
    const rawEnd = read.refEnd;
    // Alignment evidence uses half-open [refStart, refEnd) coordinates; map
    // tracks use inclusive ends, so subtract one only after splitting wraps.
    if (circular) {
      const start = ((rawStart % length) + length) % length;
      const span =
        read.crossesOrigin && rawEnd <= rawStart
          ? length - start + rawEnd
          : rawEnd - rawStart;
      if (span <= 0) continue;
      if (span >= length) {
        ranges.push({ start: 0, end: length - 1 });
        continue;
      }
      const endExclusive = start + span;
      if (endExclusive <= length) {
        ranges.push({ start, end: endExclusive - 1 });
      } else {
        ranges.push(
          { start, end: length - 1 },
          { start: 0, end: (endExclusive % length) - 1 },
        );
      }
      continue;
    }

    const start = Math.max(0, Math.min(length, rawStart));
    const endExclusive = Math.max(0, Math.min(length, rawEnd));
    if (endExclusive > start) {
      ranges.push({ start, end: endExclusive - 1 });
    }
  }
  const sorted = ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const range of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && range.start <= previous.end + 1) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
};
