// Deterministic Sanger quality/trim projection for UI consumers.
//
// Interface contract:
//   analyzeSangerTrim(input, options?) -> quality summary, flagged bases, and a
//   recommended zero-based half-open range.
//   createSangerTrimProjection(analysis, userRange?) -> an audited coordinate
//   selection. It never changes/re-calls bases or mutates chromatogram input.
//
// This policy consumes chromatogramQc output. Its thresholds are project
// defaults, not instrument/vendor acceptance criteria. Real-instrument
// compatibility remains unverified until licensed fixtures are available.

import { chromatogramQc } from "./chromatogramQc.js";

export const SANGER_TRIM_POLICY_VERSION = "clonebench-sanger-trim-v1";

const DEFAULTS = Object.freeze({
  qualityThreshold: 20,
  mixedPeakRatio: 0.35,
  minimumRetainedBases: 1,
});

const FLAG = Object.freeze({
  AMBIGUOUS_BASE: "AMBIGUOUS_BASE",
  LOW_QUALITY: "LOW_QUALITY",
  MIXED_PEAK: "MIXED_PEAK",
});

const REASON = Object.freeze({
  AMBIGUOUS_BASES: "AMBIGUOUS_BASES",
  BELOW_MINIMUM_LENGTH: "BELOW_MINIMUM_LENGTH",
  LOW_QUALITY_BASES: "LOW_QUALITY_BASES",
  MIXED_PEAKS: "MIXED_PEAKS",
  NO_CLEAR_RANGE: "NO_CLEAR_RANGE",
  QUALITY_VALUES_INVALID: "QUALITY_VALUES_INVALID",
  QUALITY_VALUES_MISSING: "QUALITY_VALUES_MISSING",
  STRUCTURAL_QC_FAILURE: "STRUCTURAL_QC_FAILURE",
  TRACE_DATA_MISSING: "TRACE_DATA_MISSING",
});

const finiteInRange = (name, value, min, max) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new RangeError(`${name} must be between ${min} and ${max}`);
  }
  return number;
};

const normalizeOptions = (options) => {
  if (
    options === null ||
    typeof options !== "object" ||
    Array.isArray(options)
  ) {
    throw new TypeError("analyzeSangerTrim: options must be an object");
  }
  const minimumRetainedBases = Number(
    options.minimumRetainedBases ?? DEFAULTS.minimumRetainedBases,
  );
  if (!Number.isSafeInteger(minimumRetainedBases) || minimumRetainedBases < 1) {
    throw new RangeError("minimumRetainedBases must be a positive integer");
  }
  return {
    qualityThreshold: finiteInRange(
      "qualityThreshold",
      options.qualityThreshold ?? DEFAULTS.qualityThreshold,
      0,
      100,
    ),
    mixedPeakRatio: finiteInRange(
      "mixedPeakRatio",
      options.mixedPeakRatio ?? DEFAULTS.mixedPeakRatio,
      0,
      1,
    ),
    minimumRetainedBases,
  };
};

const flagBase = (item) => {
  const reasons = [];
  if (item.lowQuality) reasons.push(FLAG.LOW_QUALITY);
  if (item.ambiguous) reasons.push(FLAG.AMBIGUOUS_BASE);
  if (item.mixedPeak) reasons.push(FLAG.MIXED_PEAK);
  return reasons.length
    ? {
        index: item.index,
        base: item.base,
        quality: item.quality,
        secondaryRatio: item.secondaryRatio,
        reasons,
      }
    : null;
};

const analysisReasons = (summary, flags, structuralFailure) => {
  const reasons = [];
  if (!summary.hasQualNums) reasons.push(REASON.QUALITY_VALUES_MISSING);
  if (!summary.hasTraceData) reasons.push(REASON.TRACE_DATA_MISSING);
  if (flags.some((flag) => flag.reasons.includes(FLAG.LOW_QUALITY))) {
    reasons.push(REASON.LOW_QUALITY_BASES);
  }
  if (flags.some((flag) => flag.reasons.includes(FLAG.AMBIGUOUS_BASE))) {
    reasons.push(REASON.AMBIGUOUS_BASES);
  }
  if (flags.some((flag) => flag.reasons.includes(FLAG.MIXED_PEAK))) {
    reasons.push(REASON.MIXED_PEAKS);
  }
  if (structuralFailure) reasons.push(REASON.STRUCTURAL_QC_FAILURE);
  return reasons;
};

const sourceQualityValues = (input) => {
  if (Array.isArray(input?.quality)) return input.quality;
  if (Array.isArray(input?.chromatogramData?.qualNums)) {
    return input.chromatogramData.qualNums;
  }
  return Array.isArray(input?.qualNums) ? input.qualNums : null;
};

const auditContract = (settings) => ({
  policyVersion: SANGER_TRIM_POLICY_VERSION,
  coordinateConvention: "zero-based-half-open",
  thresholds: { ...settings },
  baseCallsChanged: false,
  instrumentCompatibility: "unverified",
});

export const analyzeSangerTrim = (input, options = {}) => {
  const settings = normalizeOptions(options);
  const qc = chromatogramQc(input, {
    lowQuality: settings.qualityThreshold,
    trimQuality: settings.qualityThreshold,
    maxSecondaryRatio: settings.mixedPeakRatio,
  });
  const audit = auditContract(settings);

  if (!qc.summary) {
    return {
      ok: false,
      status: "unavailable",
      qualitySummary: null,
      flags: [],
      recommendation: null,
      reasonCodes: [REASON.STRUCTURAL_QC_FAILURE],
      failures: [...qc.failures],
      audit,
    };
  }

  const flags = qc.perBase.map(flagBase).filter(Boolean);
  const sourceQuality = sourceQualityValues(input);
  const qualityValuesInvalid =
    Array.isArray(sourceQuality) &&
    sourceQuality.some((value) => !Number.isFinite(Number(value)));
  const structuralFailure =
    qualityValuesInvalid ||
    qc.failures.some(
      (failure) =>
        failure === "quality length does not match base calls" ||
        failure === "no clear read range detected",
    );
  const clearRange = { ...qc.summary.clearRange };
  const hasEnoughBases = clearRange.length >= settings.minimumRetainedBases;
  const available =
    qc.summary.hasQualNums && !structuralFailure && hasEnoughBases;
  const reasonCodes = analysisReasons(qc.summary, flags, structuralFailure);
  if (qualityValuesInvalid) {
    reasonCodes.push(REASON.QUALITY_VALUES_INVALID);
  }
  if (clearRange.length === 0) reasonCodes.push(REASON.NO_CLEAR_RANGE);
  if (clearRange.length > 0 && !hasEnoughBases) {
    reasonCodes.push(REASON.BELOW_MINIMUM_LENGTH);
  }

  return {
    ok: true,
    status: available
      ? reasonCodes.length
        ? "review"
        : "ready"
      : "unavailable",
    qualitySummary: { ...qc.summary },
    flags,
    recommendation: {
      available,
      range: available ? clearRange : null,
      candidateRange: clearRange,
    },
    reasonCodes,
    failures: [...qc.failures],
    audit,
  };
};

const normalizeRange = (range, baseCount) => {
  if (range === null || typeof range !== "object" || Array.isArray(range)) {
    throw new TypeError("trim range must be an object");
  }
  const start = Number(range.start);
  const end = Number(range.end);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
    throw new TypeError("trim range coordinates must be integers");
  }
  if (start < 0 || end > baseCount || start >= end) {
    throw new RangeError(
      `trim range must satisfy 0 <= start < end <= ${baseCount}`,
    );
  }
  return { start, end, length: end - start };
};

export const createSangerTrimProjection = (analysis, userRange) => {
  const baseCount = analysis?.qualitySummary?.baseCount;
  if (!Number.isSafeInteger(baseCount) || baseCount < 1) {
    throw new TypeError("createSangerTrimProjection: invalid analysis");
  }
  const isUserSelection = userRange !== undefined;
  if (!isUserSelection && !analysis.recommendation?.available) {
    return {
      ok: false,
      reasonCode: "NO_RECOMMENDED_RANGE",
      audit: { ...analysis.audit },
    };
  }
  const selected = normalizeRange(
    isUserSelection ? userRange : analysis.recommendation.range,
    baseCount,
  );
  const retainedFlags = analysis.flags.filter(
    (flag) => flag.index >= selected.start && flag.index < selected.end,
  );
  const recommended = analysis.recommendation?.range;
  const differsFromRecommendation =
    !recommended ||
    selected.start !== recommended.start ||
    selected.end !== recommended.end;

  return {
    ok: true,
    source: isUserSelection ? "user" : "recommended",
    range: selected,
    excluded: {
      leading: { start: 0, end: selected.start, length: selected.start },
      trailing: {
        start: selected.end,
        end: baseCount,
        length: baseCount - selected.end,
      },
    },
    retainedFlags,
    reviewRequired:
      retainedFlags.length > 0 ||
      !analysis.qualitySummary.hasQualNums ||
      differsFromRecommendation,
    audit: {
      ...analysis.audit,
      sourceBaseCount: baseCount,
      selectionSource: isUserSelection ? "user" : "recommended",
      recommendedRange: recommended ? { ...recommended } : null,
      baseCallsChanged: false,
    },
  };
};

export const SANGER_TRIM_FLAG_CODES = FLAG;
export const SANGER_TRIM_REASON_CODES = REASON;
