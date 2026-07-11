// Deterministic site-directed mutagenesis primer-design engine.
//
// Interface contract for UI/command callers:
//   designMutagenesisPrimers(template, {
//     pos?: number, ref?: string, alt?: string, insert?: string,
//     start?: number, end?: number, alt?: string
//   }, {
//     circular?: boolean,
//     minLength?: number, maxLength?: number,          // NN window: 12-40 nt
//     minTm?: number, maxTm?: number, targetTm?: number,
//     minGc?: number, maxGc?: number,                 // hard GC window
//     warnMinGc?: number, warnMaxGc?: number,          // warning-only window
//     minMutationFlank?: number,
//     primerConc?: number, naConc?: number, mgConc?: number,
//     maxHomopolymerRun?: number
//   }) -> {
//     forward: {
//       seq, start, end, tm, gc, length,
//       mutationOffset, mutationLength
//     } | null,
//     reverse: {
//       seq, start, end, tm, gc, length,
//       mutationOffset, mutationLength
//     } | null,
//     mutatedSequence: string | null,
//     mutation: {
//       type, start, end, ref, alt,
//       mutatedStart, mutatedEnd
//     } | null,
//     pairTmDiff: number | null,
//     warnings: string[],
//     reason?: string
//   }
//
// Geometry and biological convention:
// - Coordinates are 0-based half-open on the input template. Mutation spans use
//   the original template coordinates; primer start/end describe the mutated
//   template window after applying the edit. For circular windows that wrap the
//   origin, start > end marks the wrapped interval.
// - This is a QuikChange-style model: forward and reverse primers cover the
//   same mutated window on opposite strands; reverse.seq is the reverse
//   complement of forward.seq. The edited bases are embedded near the center of
//   the primer, with at least minMutationFlank unchanged bases on each side.
// - Tm is always nearestNeighborTm (SantaLucia NN model in
//   src/features/analysis/nnTm.js). No extra thermodynamic table is introduced.
// - Hard failures return { forward:null, reverse:null, mutatedSequence:null,
//   mutation:null, pairTmDiff:null, reason } and never emit a biologically
//   ambiguous primer as success.

import { normalizeSeq, reverseComplement } from "../analysis/codonTable.js";
import { nearestNeighborTm } from "../analysis/nnTm.js";

const DEFAULTS = Object.freeze({
  circular: false,
  minLength: 25,
  maxLength: 40,
  minTm: 60,
  maxTm: 78,
  targetTm: 68,
  minGc: 35,
  maxGc: 70,
  warnMinGc: 40,
  warnMaxGc: 60,
  minMutationFlank: 10,
  primerConc: 0.25e-6,
  naConc: 0.05,
  mgConc: 0,
  maxHomopolymerRun: 4,
  targetGc: 50,
});

const fail = (reason) => ({
  forward: null,
  reverse: null,
  mutatedSequence: null,
  mutation: null,
  pairTmDiff: null,
  warnings: [],
  reason,
});

const round1 = (value) => Math.round(value * 10) / 10;

const mod = (value, length) => ((value % length) + length) % length;

// Strict: a non-integer (fractional, NaN, or non-number) yields NaN so the
// downstream "must be integers" validation rejects it instead of silently
// truncating it (the coerce-before-validate defeat fixed in designPrimers).
const coerceInt = (value) => (Number.isInteger(value) ? value : NaN);

const gcPercent = (seq) => {
  if (!seq.length) return 0;
  let gc = 0;
  for (const base of seq) if (base === "G" || base === "C") gc += 1;
  return round1((100 * gc) / seq.length);
};

const circularSlice = (seq, start, len) => {
  let out = "";
  for (let i = 0; i < len; i++) out += seq[mod(start + i, seq.length)];
  return out;
};

const normalizeEditSeq = (value) => normalizeSeq(value ?? "");

const mutationType = (start, end, ref, alt) => {
  if (start === end && alt.length > 0) return "insertion";
  if (start < end && alt.length === 0) return "deletion";
  if (ref.length === 1 && alt.length === 1) return "snv";
  return "replacement";
};

const normalizeMutation = (template, mutation = {}) => {
  const n = template.length;
  let start;
  let end;
  let ref;
  let alt;

  if (Object.hasOwn(mutation, "insert")) {
    start = coerceInt(mutation.pos);
    end = start;
    ref = "";
    alt = normalizeEditSeq(mutation.insert);
  } else if (Object.hasOwn(mutation, "pos")) {
    start = coerceInt(mutation.pos);
    ref = normalizeEditSeq(mutation.ref);
    end = start + ref.length;
    alt = normalizeEditSeq(mutation.alt);
  } else {
    start = coerceInt(mutation.start);
    end = coerceInt(mutation.end);
    ref = template.slice(start, end);
    alt = normalizeEditSeq(mutation.alt);
  }

  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    return {
      reason: "designMutagenesisPrimers: mutation coordinates must be integers",
    };
  }
  if (start < 0 || end < start || end > n) {
    return {
      reason:
        "designMutagenesisPrimers: mutation must satisfy 0 <= start <= end <= length",
    };
  }
  if (start === end && alt.length === 0) {
    return { reason: "designMutagenesisPrimers: mutation edit is empty" };
  }
  if (alt.includes("N") || ref.includes("N")) {
    return {
      reason: "designMutagenesisPrimers: mutation ref/alt cannot contain N",
    };
  }

  const observed = template.slice(start, end);
  if (observed !== ref) {
    return {
      reason: `designMutagenesisPrimers: ref mismatch at ${start}-${end}`,
    };
  }

  const mutatedSequence = template.slice(0, start) + alt + template.slice(end);
  return {
    mutation: Object.freeze({
      type: mutationType(start, end, ref, alt),
      start,
      end,
      ref,
      alt,
      mutatedStart: start,
      mutatedEnd: start + alt.length,
    }),
    mutatedSequence,
  };
};

const validateConfig = (cfg) => {
  if (cfg.minLength < 12 || cfg.maxLength > 40) {
    return "designMutagenesisPrimers: primer length range must stay within NN Tm window 12-40";
  }
  if (cfg.minLength > cfg.maxLength) {
    return "designMutagenesisPrimers: minLength must be <= maxLength";
  }
  if (cfg.minMutationFlank < 0) {
    return "designMutagenesisPrimers: minMutationFlank must be >= 0";
  }
  if (cfg.minTm > cfg.maxTm) {
    return "designMutagenesisPrimers: minTm must be <= maxTm";
  }
  if (cfg.minGc > cfg.maxGc) {
    return "designMutagenesisPrimers: minGc must be <= maxGc";
  }
  return null;
};

const unchangedFlanks = (windowStart, windowEnd, mutation) => {
  const left = mutation.mutatedStart - windowStart;
  const right = windowEnd - mutation.mutatedEnd;
  return { left, right };
};

const candidateStartBounds = (len, mutation, cfg) => {
  const low = mutation.mutatedEnd + cfg.minMutationFlank - len;
  const high = mutation.mutatedStart - cfg.minMutationFlank;
  return [Math.ceil(low), Math.floor(high)];
};

const candidateStartsForLength = (len, mutation, mutatedLength, cfg) => {
  const [rawLow, rawHigh] = candidateStartBounds(len, mutation, cfg);
  const low = cfg.circular ? rawLow : Math.max(0, rawLow);
  const high = cfg.circular ? rawHigh : Math.min(mutatedLength - len, rawHigh);
  if (low > high) return [];

  const changedLen = mutation.mutatedEnd - mutation.mutatedStart;
  const center = mutation.mutatedStart + changedLen / 2;
  const ideal = Math.round(center - len / 2);
  const starts = [];
  for (let start = low; start <= high; start++) starts.push(start);
  starts.sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal) || a - b);
  return starts;
};

const makePrimerCandidate = (mutatedSequence, start, len, mutation, cfg) => {
  const seq = cfg.circular
    ? circularSlice(mutatedSequence, start, len)
    : mutatedSequence.slice(start, start + len);
  if (seq.length !== len || seq.includes("N")) return null;

  const tm = nearestNeighborTm(seq, {
    primerConc: cfg.primerConc,
    naConc: cfg.naConc,
    mgConc: cfg.mgConc,
  });
  if (tm == null || tm < cfg.minTm || tm > cfg.maxTm) return null;

  const gc = gcPercent(seq);
  if (gc < cfg.minGc || gc > cfg.maxGc) return null;

  const windowEnd = start + len;
  const { left, right } = unchangedFlanks(start, windowEnd, mutation);
  const displayStart = cfg.circular
    ? mod(start, mutatedSequence.length)
    : start;
  const displayEnd = cfg.circular
    ? mod(windowEnd, mutatedSequence.length)
    : windowEnd;

  return Object.freeze({
    seq,
    start: displayStart,
    end: displayEnd,
    tm,
    gc,
    length: len,
    mutationOffset: mutation.mutatedStart - start,
    mutationLength: mutation.mutatedEnd - mutation.mutatedStart,
    _scoreStart: start,
    _leftFlank: left,
    _rightFlank: right,
  });
};

const scoreCandidate = (candidate, cfg) =>
  Math.abs(candidate.tm - cfg.targetTm) * 100 +
  Math.abs(candidate.gc - cfg.targetGc) * 3 +
  Math.abs(candidate.length - Math.round((cfg.minLength + cfg.maxLength) / 2)) *
    2 +
  Math.abs(candidate._leftFlank - candidate._rightFlank);

const findBestPrimer = (mutatedSequence, mutation, cfg) => {
  if (mutatedSequence.length < cfg.minLength) return null;
  let best = null;

  for (let len = cfg.minLength; len <= cfg.maxLength; len++) {
    if (len > mutatedSequence.length) continue;
    for (const start of candidateStartsForLength(
      len,
      mutation,
      mutatedSequence.length,
      cfg,
    )) {
      const candidate = makePrimerCandidate(
        mutatedSequence,
        start,
        len,
        mutation,
        cfg,
      );
      if (!candidate) continue;
      const score = scoreCandidate(candidate, cfg);
      if (
        !best ||
        score < best.score ||
        (score === best.score &&
          candidate._scoreStart < best.primer._scoreStart)
      ) {
        best = { primer: candidate, score };
      }
    }
  }

  return best?.primer || null;
};

const publicPrimer = (candidate) =>
  Object.freeze({
    seq: candidate.seq,
    start: candidate.start,
    end: candidate.end,
    tm: candidate.tm,
    gc: candidate.gc,
    length: candidate.length,
    mutationOffset: candidate.mutationOffset,
    mutationLength: candidate.mutationLength,
  });

const longestHomopolymerRun = (seq) => {
  let best = 0;
  let current = 0;
  let previous = "";
  for (const base of seq) {
    current = base === previous ? current + 1 : 1;
    previous = base;
    if (current > best) best = current;
  }
  return best;
};

const containsTandemRepeat = (seq) => {
  for (let motifLen = 2; motifLen <= 4; motifLen++) {
    for (let i = 0; i <= seq.length - motifLen * 4; i++) {
      const motif = seq.slice(i, i + motifLen);
      if (motif.repeat(4) === seq.slice(i, i + motifLen * 4)) return true;
    }
  }
  return false;
};

const hasHairpinSignal = (seq, stemLen = 4, minLoop = 3) => {
  for (let i = 0; i <= seq.length - stemLen * 2 - minLoop; i++) {
    const stem = seq.slice(i, i + stemLen);
    const rcStem = reverseComplement(stem);
    for (let j = i + stemLen + minLoop; j <= seq.length - stemLen; j++) {
      if (seq.slice(j, j + stemLen) === rcStem) return true;
    }
  }
  return false;
};

const hasSelfDimerSignal = (seq, wordLen = 5) => {
  for (let i = 0; i <= seq.length - wordLen; i++) {
    const word = seq.slice(i, i + wordLen);
    const rcWord = reverseComplement(word);
    if (seq.indexOf(rcWord, i + 1) !== -1) return true;
  }
  return false;
};

const gcCount = (seq) =>
  seq.split("").filter((base) => base === "G" || base === "C").length;

const primerWarnings = (primer, label, cfg) => {
  const warnings = [];
  if (primer.gc < cfg.warnMinGc || primer.gc > cfg.warnMaxGc) {
    warnings.push(
      `${label}: GC content is outside the preferred 40-60% window`,
    );
  }
  if (!/[GC]$/.test(primer.seq)) {
    warnings.push(`${label}: 3' end lacks a GC clamp`);
  }
  if (longestHomopolymerRun(primer.seq) > cfg.maxHomopolymerRun) {
    warnings.push(`${label}: contains a long homopolymer run`);
  }
  if (containsTandemRepeat(primer.seq)) {
    warnings.push(`${label}: low-complexity tandem repeat signal`);
  }
  if (hasHairpinSignal(primer.seq)) {
    warnings.push(`${label}: possible hairpin complementarity`);
  }
  if (hasSelfDimerSignal(primer.seq)) {
    warnings.push(`${label}: possible self-dimer complementarity`);
  }
  if (gcCount(primer.seq.slice(-5)) >= 4) {
    warnings.push(`${label}: GC-rich 3' tail may increase nonspecific priming`);
  }
  return warnings;
};

const mutationWarnings = (mutation) => {
  if (mutation.type === "insertion") {
    return ["mutation: insertion mutagenesis changes plasmid length"];
  }
  if (mutation.type === "deletion") {
    return ["mutation: deletion mutagenesis changes plasmid length"];
  }
  return [];
};

export const designMutagenesisPrimers = (
  template,
  mutationInput,
  options = {},
) => {
  const seq = normalizeSeq(template);
  if (!seq.length) return fail("designMutagenesisPrimers: template is empty");

  const cfg = Object.freeze({ ...DEFAULTS, ...options });
  const invalidConfig = validateConfig(cfg);
  if (invalidConfig) return fail(invalidConfig);

  const normalized = normalizeMutation(seq, mutationInput);
  if (normalized.reason) return fail(normalized.reason);

  const { mutation, mutatedSequence } = normalized;
  if (!mutatedSequence.length) {
    return fail("designMutagenesisPrimers: edited template would be empty");
  }

  const candidate = findBestPrimer(mutatedSequence, mutation, cfg);
  if (!candidate) {
    return fail(
      "designMutagenesisPrimers: no mutagenic primer satisfies the constraints",
    );
  }

  const forward = publicPrimer(candidate);
  const reverseSeq = reverseComplement(forward.seq);
  const reverse = Object.freeze({
    seq: reverseSeq,
    start: forward.start,
    end: forward.end,
    tm: nearestNeighborTm(reverseSeq, {
      primerConc: cfg.primerConc,
      naConc: cfg.naConc,
      mgConc: cfg.mgConc,
    }),
    gc: gcPercent(reverseSeq),
    length: reverseSeq.length,
    mutationOffset:
      forward.length - forward.mutationOffset - forward.mutationLength,
    mutationLength: forward.mutationLength,
  });

  return {
    forward,
    reverse,
    mutatedSequence,
    mutation,
    pairTmDiff: round1(Math.abs(forward.tm - reverse.tm)),
    warnings: Array.from(
      new Set([
        ...mutationWarnings(mutation),
        ...primerWarnings(forward, "forward", cfg),
        ...primerWarnings(reverse, "reverse", cfg),
      ]),
    ),
  };
};

export default designMutagenesisPrimers;
