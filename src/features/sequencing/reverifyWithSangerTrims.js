// Pure, audited Sanger trim application and deterministic re-verification.
//
// A trim selection uses the original chromatogram/base-call coordinate frame:
// zero-based, half-open [start, end). The adapter never re-calls a base and
// never mutates the parsed source records. Every batch is rebuilt from those
// original records, so applying a second confirmed selection cannot discard a
// previously confirmed selection.

import { normalizeSeq } from "./circularAlign.js";
import { SANGER_TRIM_POLICY_VERSION } from "./sangerTrimProjection.js";
import {
  parsedFileToRead,
  verifyFromParsedFiles,
} from "./verifyFromParsedFiles.js";

const COORDINATE_CONVENTION = "zero-based-half-open";
const DEFAULT_MINIMUM_RETAINED_BASES = 20;
const SELECTION_SOURCES = new Set(["user", "recommended"]);
const RAW_TRACE_KEYS = Object.freeze(["aTrace", "cTrace", "gTrace", "tTrace"]);

export class SangerTrimApplicationError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "SangerTrimApplicationError";
    this.code = code;
    this.details = details;
  }
}

const fail = (code, message, details) => {
  throw new SangerTrimApplicationError(code, message, details);
};

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const cloneValue = (value) => {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneValue(item)]),
    );
  }
  return value;
};

const validateReadId = (readId, context) => {
  if (typeof readId !== "string" || readId.trim() === "") {
    fail("INVALID_READ_ID", `${context}: readId must be a non-empty string`, {
      readId,
    });
  }
  return readId;
};

const normalizeMinimumRetainedBases = (value) => {
  const minimum = Number(value ?? DEFAULT_MINIMUM_RETAINED_BASES);
  if (!Number.isSafeInteger(minimum) || minimum < 1) {
    fail(
      "INVALID_MINIMUM_RETAINED_BASES",
      "minimumRetainedBases must be a positive safe integer",
      { minimumRetainedBases: value },
    );
  }
  return minimum;
};

const normalizeRange = (range, baseCount, minimumRetainedBases) => {
  if (!isObject(range)) {
    fail("INVALID_TRIM_RANGE", "trim range must be an object");
  }
  const start = Number(range.start);
  const end = Number(range.end);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
    fail("INVALID_TRIM_RANGE", "trim range coordinates must be safe integers", {
      start: range.start,
      end: range.end,
    });
  }
  if (start < 0 || start >= end || end > baseCount) {
    fail(
      "INVALID_TRIM_RANGE",
      `trim range must satisfy 0 <= start < end <= ${baseCount}`,
      { start, end, baseCount },
    );
  }
  if (end - start < minimumRetainedBases) {
    fail(
      "TRIM_RANGE_TOO_SHORT",
      `trim range must retain at least ${minimumRetainedBases} bases`,
      { start, end, retainedBaseCount: end - start, minimumRetainedBases },
    );
  }
  return { start, end, length: end - start };
};

const validatePerBaseField = (chromatogramData, key, baseCount) => {
  const field = chromatogramData[key];
  if (field === undefined) return false;
  if (!Array.isArray(field) || field.length !== baseCount) {
    fail(
      "AMBIGUOUS_CHROMATOGRAM_MAPPING",
      `chromatogramData.${key} must map one-to-one to base calls`,
      {
        field: key,
        expectedLength: baseCount,
        actualLength: Array.isArray(field) ? field.length : null,
      },
    );
  }
  return true;
};

const sourceContract = (parsedRead) => {
  const chromatogramData = parsedRead?.chromatogramData;
  if (
    !isObject(chromatogramData) ||
    !Array.isArray(chromatogramData.baseCalls)
  ) {
    fail(
      "NON_SANGER_READ",
      "only parsed Sanger reads with chromatogram base calls can be trimmed",
    );
  }

  const sourceBaseCalls = chromatogramData.baseCalls.map((base) =>
    String(base ?? "").toUpperCase(),
  );
  const baseCount = sourceBaseCalls.length;
  if (baseCount === 0) {
    fail("EMPTY_SANGER_READ", "Sanger read has no base calls");
  }

  const parsedSequence = normalizeSeq(parsedRead?.sequence || "");
  const baseCallSequence = normalizeSeq(sourceBaseCalls.join(""));
  if (
    parsedSequence.length !== baseCount ||
    baseCallSequence.length !== baseCount ||
    parsedSequence !== baseCallSequence
  ) {
    fail(
      "AMBIGUOUS_CHROMATOGRAM_MAPPING",
      "read sequence and chromatogram base calls do not map one-to-one",
      {
        sequenceLength: parsedSequence.length,
        baseCallCount: baseCount,
      },
    );
  }

  const perBaseFields = ["qualNums", "basePos", "baseTraces"].filter((key) =>
    validatePerBaseField(chromatogramData, key, baseCount),
  );
  if (
    perBaseFields.includes("qualNums") &&
    chromatogramData.qualNums.some((value) => !Number.isFinite(Number(value)))
  ) {
    fail(
      "INVALID_QUALITY_VALUES",
      "chromatogram quality values must all be finite numbers",
    );
  }

  return { chromatogramData, sourceBaseCalls, baseCount, perBaseFields };
};

const normalizeSelection = (selection, baseCount, minimumRetainedBases) => {
  if (!isObject(selection)) {
    fail("INVALID_SELECTION", "trim selection must be an object");
  }
  const readId = validateReadId(selection.readId, "trim selection");
  const selectionSource = selection.selectionSource ?? "user";
  if (!SELECTION_SOURCES.has(selectionSource)) {
    fail(
      "INVALID_SELECTION_SOURCE",
      'selectionSource must be "user" or "recommended"',
      { selectionSource },
    );
  }
  const policyVersion = selection.policyVersion ?? SANGER_TRIM_POLICY_VERSION;
  if (typeof policyVersion !== "string" || policyVersion.trim() === "") {
    fail("INVALID_POLICY_VERSION", "policyVersion must be a non-empty string", {
      policyVersion,
    });
  }
  return {
    readId,
    range: normalizeRange(selection.range, baseCount, minimumRetainedBases),
    selectionSource,
    policyVersion,
  };
};

// Apply one confirmed selection to one already-parsed Sanger record. The
// source record is returned by reference as `originalRead` and remains
// unchanged; `trimmedRead` owns cloned chromatogram structures.
export const applySangerTrimToParsedRead = (
  parsedRead,
  selection,
  { minimumRetainedBases } = {},
) => {
  const { chromatogramData, sourceBaseCalls, baseCount, perBaseFields } =
    sourceContract(parsedRead);
  const minimum = normalizeMinimumRetainedBases(minimumRetainedBases);
  const normalized = normalizeSelection(selection, baseCount, minimum);
  const sourceReadId = parsedFileToRead(parsedRead, { index: 0 }).id;
  if (sourceReadId !== normalized.readId) {
    fail(
      "READ_ID_MISMATCH",
      "trim selection readId does not match the parsed Sanger record",
      { selectionReadId: normalized.readId, sourceReadId },
    );
  }
  const { start, end } = normalized.range;

  const trimmedChromatogram = cloneValue(chromatogramData);
  trimmedChromatogram.baseCalls = sourceBaseCalls.slice(start, end);
  for (const key of perBaseFields) {
    trimmedChromatogram[key] = cloneValue(
      chromatogramData[key].slice(start, end),
    );
  }

  // Whole-signal AB1 channels are deliberately preserved. basePos remains in
  // the source signal coordinate frame, so retained calls still address the
  // correct peaks. Per-base traces, when supplied by the parser, are sliced.
  const rawSignalChannelsPreserved = RAW_TRACE_KEYS.filter((key) =>
    Array.isArray(chromatogramData[key]),
  );
  const trimmedRead = {
    ...parsedRead,
    sequence: sourceBaseCalls.slice(start, end).join(""),
    chromatogramData: trimmedChromatogram,
  };
  const audit = {
    readId: normalized.readId,
    policyVersion: normalized.policyVersion,
    selectionSource: normalized.selectionSource,
    coordinateConvention: COORDINATE_CONVENTION,
    range: { ...normalized.range },
    sourceBaseCount: baseCount,
    retainedBaseCount: normalized.range.length,
    minimumRetainedBases: minimum,
    baseCallsChanged: false,
    originalReadPreserved: true,
    qualityValuesTrimmed: perBaseFields.includes("qualNums"),
    chromatogramFieldsTrimmed: ["baseCalls", ...perBaseFields],
    rawSignalChannelsPreserved,
  };

  return { originalRead: parsedRead, trimmedRead, audit };
};

const indexedReadFiles = (readFiles) => {
  const list = Array.isArray(readFiles)
    ? readFiles
    : readFiles == null
      ? []
      : [readFiles];
  const byId = new Map();
  list.forEach((file, index) => {
    const readId = parsedFileToRead(file, { index }).id;
    validateReadId(readId, `read at index ${index}`);
    if (byId.has(readId)) {
      fail(
        "AMBIGUOUS_READ_ID",
        `readId ${JSON.stringify(readId)} identifies more than one parsed record`,
        { readId, indexes: [byId.get(readId).index, index] },
      );
    }
    byId.set(readId, { file, index });
  });
  return { list, byId };
};

// Rebuild a complete analyzed read set from the ORIGINAL parsed reads and all
// current confirmed selections, then enter the existing deterministic verdict
// engine. Unselected reads pass through unchanged. This function performs no
// parsing, I/O, mutation, persistence, or base re-calling.
export const reverifyWithSangerTrims = (
  referenceFile,
  originalReadFiles,
  selections = [],
  { minimumRetainedBases, verifyOptions } = {},
) => {
  const minimum = normalizeMinimumRetainedBases(minimumRetainedBases);
  const { list, byId } = indexedReadFiles(originalReadFiles);
  const selectionList = Array.isArray(selections) ? selections : [selections];
  const selectedIds = new Set();
  const analyzedReadFiles = [...list];
  const trimApplications = [];

  for (const selection of selectionList) {
    if (!isObject(selection)) {
      fail("INVALID_SELECTION", "trim selection must be an object");
    }
    const readId = validateReadId(selection.readId, "trim selection");
    if (selectedIds.has(readId)) {
      fail(
        "DUPLICATE_SELECTION",
        `readId ${JSON.stringify(readId)} has more than one trim selection`,
        { readId },
      );
    }
    selectedIds.add(readId);

    const target = byId.get(readId);
    if (!target) {
      fail(
        "READ_NOT_FOUND",
        `no parsed read matches readId ${JSON.stringify(readId)}`,
        { readId },
      );
    }
    const application = applySangerTrimToParsedRead(target.file, selection, {
      minimumRetainedBases: minimum,
    });
    analyzedReadFiles[target.index] = application.trimmedRead;
    trimApplications.push(application);
  }

  return {
    verification: verifyFromParsedFiles(
      referenceFile,
      analyzedReadFiles,
      verifyOptions,
    ),
    originalReadFiles: list,
    analyzedReadFiles,
    trimApplications,
    trimAudits: trimApplications.map(({ audit }) => cloneValue(audit)),
  };
};

export const SANGER_TRIM_COORDINATE_CONVENTION = COORDINATE_CONVENTION;
export const SANGER_TRIM_DEFAULT_MINIMUM_RETAINED_BASES =
  DEFAULT_MINIMUM_RETAINED_BASES;
