// Deterministic chromatogram quality control for Tools > Verify.
//
// Interface contract for UI/command callers:
//   chromatogramQc(input, opts?) -> {
//     ok:boolean,
//     status:"pass"|"warn"|"fail",
//     summary:{
//       baseCount:number, calledBaseCount:number, nCount:number,
//       nFraction:number, hasQualNums:boolean, hasTraceData:boolean,
//       meanQuality:number|null, medianQuality:number|null,
//       minQuality:number|null, q20Fraction:number|null,
//       q30Fraction:number|null, lowQualityCount:number,
//       lowQualityRuns:{start:number,end:number,length:number}[],
//       mixedPeakCount:number, mixedPeakFraction:number,
//       spacingMedian:number|null, spacingCv:number|null,
//       clearRange:{start:number,end:number,length:number}
//     },
//     perBase:{
//       index:number, base:string, quality:number|null, position:number|null,
//       spacing:number|null, primaryHeight:number|null,
//       secondaryHeight:number|null, secondaryRatio:number|null,
//       lowQuality:boolean, ambiguous:boolean, mixedPeak:boolean
//     }[],
//     warnings:string[],
//     failures:string[],
//     reason?:string
//   }
//
// Input convention:
// - `input` may be a parsedSequence-shaped object with `{ sequence,
//   chromatogramData }`, a bare chromatogramData object, or `{ sequence,
//   quality }` from the sequencing verification adapters.
// - AB1 binary parsing stays in parseSequencingFiles.js via
//   @teselagen/bio-parsers. This engine only scores already-parsed
//   chromatogram fields: baseCalls, qualNums, basePos, and per-base/base-wide
//   traces.
//
// Geometry and scoring convention:
// - Per-base indexes are 0-based in the called read coordinate frame.
// - Quality values are Phred-style integers when present. Q20 and Q30 fractions
//   are reported as deterministic descriptive metrics; thresholds below are
//   project-authored QC defaults rather than vendor-specific acceptance rules.
// - Trace mixed-peak detection is conservative: it flags a called base when the
//   highest non-called channel is at least `maxSecondaryRatio` of the called
//   channel. It does not re-call bases or alter the sequence.

const BASES = Object.freeze(["A", "C", "G", "T"]);
const TRACE_KEYS = Object.freeze({
  A: "aTrace",
  C: "cTrace",
  G: "gTrace",
  T: "tTrace",
});

const DEFAULTS = Object.freeze({
  lowQuality: 20,
  highQuality: 30,
  warnMeanQuality: 25,
  failMeanQuality: 18,
  minQ20Fraction: 0.8,
  failQ20Fraction: 0.5,
  maxNFraction: 0.05,
  failNFraction: 0.2,
  maxSecondaryRatio: 0.35,
  failMixedPeakFraction: 0.25,
  warnSpacingCv: 0.4,
  trimQuality: 20,
});

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const finiteNumberOrNull = (value) =>
  Number.isFinite(value) ? Number(value) : null;

const upperBase = (value) => String(value ?? "").toUpperCase();

const numericArray = (value) =>
  Array.isArray(value)
    ? value.map(Number).filter((item) => Number.isFinite(item))
    : null;

const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

const mean = (values) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;

const stddev = (values) => {
  if (!values.length) return null;
  const avg = mean(values);
  const variance =
    values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
};

const rangesFromFlags = (flags) => {
  const ranges = [];
  let start = null;
  for (let i = 0; i < flags.length; i += 1) {
    if (flags[i] && start == null) {
      start = i;
    } else if (!flags[i] && start != null) {
      ranges.push({ start, end: i, length: i - start });
      start = null;
    }
  }
  if (start != null)
    ranges.push({ start, end: flags.length, length: flags.length - start });
  return ranges;
};

const extractInput = (input) => {
  if (!isObject(input)) return null;
  const chromatogramData = isObject(input.chromatogramData)
    ? input.chromatogramData
    : input;
  const sequence =
    typeof input.sequence === "string"
      ? input.sequence
      : Array.isArray(chromatogramData.baseCalls)
        ? chromatogramData.baseCalls.join("")
        : "";
  const quality = Array.isArray(input.quality)
    ? input.quality
    : chromatogramData.qualNums;
  return { chromatogramData, sequence, quality };
};

const maxTraceHeight = (trace) => {
  const values = numericArray(trace);
  if (!values || !values.length) return null;
  return values.reduce((max, value) => Math.max(max, value), 0);
};

const traceAtPosition = (trace, position) => {
  const values = numericArray(trace);
  if (!values || !Number.isFinite(position)) return null;
  const index = Math.max(0, Math.min(values.length - 1, Math.round(position)));
  return finiteNumberOrNull(values[index]);
};

const perBaseHeights = (chromatogramData, index, position) => {
  const baseTrace = Array.isArray(chromatogramData.baseTraces)
    ? chromatogramData.baseTraces[index]
    : null;
  const heights = {};
  for (const base of BASES) {
    const key = TRACE_KEYS[base];
    const value = isObject(baseTrace)
      ? maxTraceHeight(baseTrace[key])
      : traceAtPosition(chromatogramData[key], position);
    heights[base] = value;
  }
  return heights;
};

const summarizePeak = (heights, base, maxSecondaryRatio) => {
  if (!BASES.includes(base)) {
    return {
      primaryHeight: null,
      secondaryHeight: null,
      secondaryRatio: null,
      mixedPeak: false,
    };
  }
  const available = BASES.map((item) => heights[item]).filter(
    (value) => value !== null,
  );
  if (!available.length) {
    return {
      primaryHeight: null,
      secondaryHeight: null,
      secondaryRatio: null,
      mixedPeak: false,
    };
  }
  const primaryHeight = heights[base] ?? 0;
  const secondaryHeight = BASES.filter((item) => item !== base).reduce(
    (maxHeight, item) => Math.max(maxHeight, heights[item] ?? 0),
    0,
  );
  const secondaryRatio =
    primaryHeight > 0 ? secondaryHeight / primaryHeight : null;
  return {
    primaryHeight,
    secondaryHeight,
    secondaryRatio,
    mixedPeak: secondaryRatio !== null && secondaryRatio >= maxSecondaryRatio,
  };
};

const makeEmpty = (reason) => ({
  ok: false,
  status: "fail",
  summary: null,
  perBase: [],
  warnings: [],
  failures: [reason],
  reason,
});

const clearRangeFromPerBase = (perBase, trimQuality) => {
  const clear = (item) =>
    !item.ambiguous &&
    !item.mixedPeak &&
    (item.quality === null || item.quality >= trimQuality);
  const first = perBase.findIndex(clear);
  if (first === -1) return { start: 0, end: 0, length: 0 };
  let last = perBase.length - 1;
  while (last >= first && !clear(perBase[last])) last -= 1;
  return { start: first, end: last + 1, length: last + 1 - first };
};

export const chromatogramQc = (input, opts = {}) => {
  const settings = { ...DEFAULTS, ...opts };
  const extracted = extractInput(input);
  if (!extracted) return makeEmpty("chromatogramQc: input must be an object");

  const { chromatogramData, sequence, quality } = extracted;
  const baseCalls = Array.isArray(chromatogramData.baseCalls)
    ? chromatogramData.baseCalls.map(upperBase)
    : String(sequence || "")
        .split("")
        .map(upperBase)
        .filter(Boolean);
  const baseCount = baseCalls.length;
  if (!baseCount) return makeEmpty("chromatogramQc: no base calls available");

  const qualNums = numericArray(quality);
  const rawQualLength = Array.isArray(quality) ? quality.length : 0;
  const basePos = numericArray(chromatogramData.basePos) ?? [];
  const hasQualNums = Array.isArray(qualNums) && qualNums.length > 0;
  const hasTraceData =
    Array.isArray(chromatogramData.baseTraces) ||
    BASES.some((base) => Array.isArray(chromatogramData[TRACE_KEYS[base]]));

  const failures = [];
  const warnings = [];
  if (rawQualLength && rawQualLength !== baseCount) {
    failures.push("quality length does not match base calls");
  }
  if (!hasQualNums) warnings.push("quality values are missing");
  if (!hasTraceData) warnings.push("trace peak data is missing");
  if (basePos.length && basePos.length !== baseCount) {
    warnings.push("base position count does not match base calls");
  }

  const spacings = basePos
    .map((position, index) =>
      index === 0 ? null : position - basePos[index - 1],
    )
    .filter((value) => Number.isFinite(value) && value > 0);
  const spacingMedian = median(spacings);
  const spacingStddev = stddev(spacings);
  const spacingCv =
    spacingMedian && spacingStddev !== null
      ? spacingStddev / spacingMedian
      : null;

  const perBase = baseCalls.map((base, index) => {
    const qualityValue = hasQualNums
      ? finiteNumberOrNull(qualNums[index])
      : null;
    const position = finiteNumberOrNull(basePos[index]);
    const spacing =
      index > 0 &&
      Number.isFinite(basePos[index]) &&
      Number.isFinite(basePos[index - 1])
        ? basePos[index] - basePos[index - 1]
        : null;
    const peak = summarizePeak(
      perBaseHeights(chromatogramData, index, position),
      base,
      settings.maxSecondaryRatio,
    );
    return {
      index,
      base,
      quality: qualityValue,
      position,
      spacing,
      primaryHeight: peak.primaryHeight,
      secondaryHeight: peak.secondaryHeight,
      secondaryRatio: peak.secondaryRatio,
      lowQuality:
        qualityValue !== null && qualityValue < Number(settings.lowQuality),
      ambiguous: !BASES.includes(base),
      mixedPeak: peak.mixedPeak,
    };
  });

  const qualities = hasQualNums ? qualNums.slice(0, baseCount) : [];
  const meanQuality = mean(qualities);
  const medianQuality = median(qualities);
  const minQuality = qualities.length ? Math.min(...qualities) : null;
  const q20Fraction = qualities.length
    ? qualities.filter((value) => value >= settings.lowQuality).length /
      qualities.length
    : null;
  const q30Fraction = qualities.length
    ? qualities.filter((value) => value >= settings.highQuality).length /
      qualities.length
    : null;
  const lowQualityCount = perBase.filter((item) => item.lowQuality).length;
  const nCount = perBase.filter((item) => item.ambiguous).length;
  const mixedPeakCount = perBase.filter((item) => item.mixedPeak).length;
  const nFraction = nCount / baseCount;
  const mixedPeakFraction = mixedPeakCount / baseCount;
  const lowQualityRuns = rangesFromFlags(
    perBase.map((item) => item.lowQuality),
  );
  const clearRange = clearRangeFromPerBase(perBase, settings.trimQuality);

  if (meanQuality !== null && meanQuality < settings.failMeanQuality) {
    failures.push("mean quality is below fail threshold");
  } else if (meanQuality !== null && meanQuality < settings.warnMeanQuality) {
    warnings.push("mean quality is below warning threshold");
  }
  if (q20Fraction !== null && q20Fraction < settings.failQ20Fraction) {
    failures.push("Q20 fraction is below fail threshold");
  } else if (q20Fraction !== null && q20Fraction < settings.minQ20Fraction) {
    warnings.push("Q20 fraction is below warning threshold");
  }
  if (nFraction > settings.failNFraction) {
    failures.push("ambiguous base fraction is above fail threshold");
  } else if (nFraction > settings.maxNFraction) {
    warnings.push("ambiguous base fraction is above warning threshold");
  }
  if (mixedPeakFraction > settings.failMixedPeakFraction) {
    failures.push("mixed peak fraction is above fail threshold");
  } else if (mixedPeakCount > 0) {
    warnings.push("mixed peaks detected");
  }
  if (spacingCv !== null && spacingCv > settings.warnSpacingCv) {
    warnings.push("base spacing is irregular");
  }
  if (clearRange.length === 0) failures.push("no clear read range detected");

  const status = failures.length ? "fail" : warnings.length ? "warn" : "pass";
  return {
    ok: failures.length === 0,
    status,
    summary: {
      baseCount,
      calledBaseCount: baseCount - nCount,
      nCount,
      nFraction,
      hasQualNums,
      hasTraceData,
      meanQuality,
      medianQuality,
      minQuality,
      q20Fraction,
      q30Fraction,
      lowQualityCount,
      lowQualityRuns,
      mixedPeakCount,
      mixedPeakFraction,
      spacingMedian,
      spacingCv,
      clearRange,
    },
    perBase,
    warnings,
    failures,
    reason: failures[0],
  };
};

export default chromatogramQc;
