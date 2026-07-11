// Deterministic sequencing-primer picker for Tools > Primers.
//
// Interface contract for UI/command callers:
//   sequencingPrimerPicker(sequence, {
//     targetStart:number,          // 0-based inclusive
//     targetEnd:number,            // 0-based exclusive; circular may wrap
//     circular?: boolean,
//     opts?: {
//       minLength?:number, maxLength?:number, minTm?:number, maxTm?:number,
//       minGc?:number, maxGc?:number, maxTmDiff?:number,
//       maxPrimerDistance?:number, readLength?:number, readableStart?:number,
//       primerConc?:number, naConc?:number, mgConc?:number,
//       requireGcClamp?:boolean, maxHomopolymerRun?:number
//     }
//   }) -> {
//     forward: PrimerPick | null,
//     reverse: PrimerPick | null,
//     primers: PrimerPick[],
//     coverage: {
//       targetStart, targetEnd, targetLength, coveredBases,
//       fraction, gaps:{ start:number, end:number, length:number }[]
//     },
//     warnings:string[],
//     reason?: string
//   }
//
// PrimerPick:
//   { name, seq, strand:1|-1, start, end, tm, gc, length,
//     distanceFromTarget, readStart, readEnd,
//     targetCoverage:{ start:number, end:number, length:number }[] }
//
// Geometry:
// - Coordinates are 0-based half-open on the forward template. Circular primer
//   intervals and read spans may wrap, reported as start > end.
// - Forward primer binds upstream of targetStart and reads clockwise/increasing
//   coordinates from its 3' end. Reverse primer binds downstream of targetEnd,
//   is returned as the reverse-complement oligo, and reads counter-clockwise
//   from the binding start.
// - `targetCoverage` is target-relative: 0 is targetStart and targetLength is
//   targetEnd along the selected topology. This keeps UI coverage rendering
//   independent of circular origin wrapping.
// - Tm is nearestNeighborTm (SantaLucia NN model already golden-tested). Read
//   length/readableStart are deterministic product heuristics, not a quality
//   guarantee for any instrument or vendor workflow.

import { normalizeSeq, reverseComplement } from "../analysis/codonTable.js";
import { nearestNeighborTm } from "../analysis/nnTm.js";

const DEFAULTS = Object.freeze({
  minLength: 18,
  maxLength: 30,
  minTm: 55,
  maxTm: 65,
  minGc: 40,
  maxGc: 60,
  maxTmDiff: 4,
  maxPrimerDistance: 120,
  readLength: 700,
  readableStart: 30,
  primerConc: 0.25e-6,
  naConc: 0.05,
  mgConc: 0,
  requireGcClamp: false,
  maxHomopolymerRun: 4,
  preferredLength: 22,
  preferredTm: 60,
  preferredGc: 50,
});

const fail = (reason) => ({
  forward: null,
  reverse: null,
  primers: [],
  coverage: null,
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
  return round1((gc * 100) / seq.length);
};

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

const circularSlice = (seq, start, len) => {
  let out = "";
  for (let i = 0; i < len; i++) out += seq[mod(start + i, seq.length)];
  return out;
};

const segment = (seq, start, len, circular) => {
  if (circular) {
    const s = mod(start, seq.length);
    return {
      seq: circularSlice(seq, s, len),
      start: s,
      end: mod(s + len, seq.length),
    };
  }
  if (start < 0 || start + len > seq.length) return null;
  return { seq: seq.slice(start, start + len), start, end: start + len };
};

const targetLength = (start, end, n, circular) =>
  circular ? (end > start ? end - start : n - start + end) : end - start;

const validate = (seq, params, cfg) => {
  if (!seq.length) return "sequencingPrimerPicker: sequence must contain DNA";
  const start = coerceInt(params?.targetStart);
  const end = coerceInt(params?.targetEnd);
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    return "sequencingPrimerPicker: targetStart and targetEnd must be integers";
  }
  if (params.circular) {
    if (start < 0 || start >= seq.length || end < 0 || end >= seq.length) {
      return "sequencingPrimerPicker: circular target coordinates must be within the sequence";
    }
    if (start === end) {
      return "sequencingPrimerPicker: target cannot span the whole circle";
    }
  } else if (start < 0 || end > seq.length || start >= end) {
    return "sequencingPrimerPicker: linear target must satisfy 0 <= start < end <= length";
  }
  if (cfg.minLength < 12 || cfg.maxLength > 40) {
    return "sequencingPrimerPicker: primer length range must stay within NN Tm window 12-40";
  }
  if (cfg.minLength > cfg.maxLength) {
    return "sequencingPrimerPicker: minLength must be <= maxLength";
  }
  if (cfg.readableStart < 0 || cfg.readLength <= cfg.readableStart) {
    return "sequencingPrimerPicker: readLength must be greater than readableStart";
  }
  return null;
};

const targetOffset = (pos, targetStart, targetLen, n, circular) => {
  const offset = circular ? mod(pos - targetStart, n) : pos - targetStart;
  return offset >= 0 && offset < targetLen ? offset : null;
};

const coveredOffsets = ({
  primer,
  targetStart,
  targetLen,
  templateLength,
  circular,
  readableStart,
  readLength,
}) => {
  const offsets = new Set();
  if (primer.strand === 1) {
    for (let delta = readableStart; delta < readLength; delta++) {
      const pos = circular
        ? mod(primer.end + delta, templateLength)
        : primer.end + delta;
      if (!circular && pos >= templateLength) break;
      const offset = targetOffset(
        pos,
        targetStart,
        targetLen,
        templateLength,
        circular,
      );
      if (offset != null) offsets.add(offset);
    }
  } else {
    for (let delta = readableStart; delta < readLength; delta++) {
      const pos = circular
        ? mod(primer.start - 1 - delta, templateLength)
        : primer.start - 1 - delta;
      if (!circular && pos < 0) break;
      const offset = targetOffset(
        pos,
        targetStart,
        targetLen,
        templateLength,
        circular,
      );
      if (offset != null) offsets.add(offset);
    }
  }
  return offsets;
};

const rangesFromOffsets = (offsets) => {
  const sorted = Array.from(offsets).sort((a, b) => a - b);
  const ranges = [];
  let start = null;
  let prev = null;
  for (const offset of sorted) {
    if (start == null) {
      start = offset;
      prev = offset;
    } else if (offset === prev + 1) {
      prev = offset;
    } else {
      ranges.push(
        Object.freeze({ start, end: prev + 1, length: prev + 1 - start }),
      );
      start = offset;
      prev = offset;
    }
  }
  if (start != null) {
    ranges.push(
      Object.freeze({ start, end: prev + 1, length: prev + 1 - start }),
    );
  }
  return ranges;
};

const readSpan = (primer, cfg, n, circular) => {
  if (primer.strand === 1) {
    return {
      readStart: circular
        ? mod(primer.end + cfg.readableStart, n)
        : primer.end + cfg.readableStart,
      readEnd: circular
        ? mod(primer.end + cfg.readLength, n)
        : Math.min(n, primer.end + cfg.readLength),
    };
  }
  return {
    readStart: circular
      ? mod(primer.start - cfg.readableStart, n)
      : Math.max(0, primer.start - cfg.readableStart),
    readEnd: circular
      ? mod(primer.start - cfg.readLength, n)
      : Math.max(0, primer.start - cfg.readLength),
  };
};

const makeCandidate = ({
  name,
  strand,
  rawSegment,
  distanceFromTarget,
  targetStart,
  targetLen,
  templateLength,
  circular,
  cfg,
}) => {
  const seq = strand === 1 ? rawSegment.seq : reverseComplement(rawSegment.seq);
  if (seq.includes("N")) return null;
  if (cfg.requireGcClamp && !/[GC]$/.test(seq)) return null;
  if (longestHomopolymerRun(seq) > cfg.maxHomopolymerRun) return null;

  const tm = nearestNeighborTm(seq, {
    primerConc: cfg.primerConc,
    naConc: cfg.naConc,
    mgConc: cfg.mgConc,
  });
  if (tm == null || tm < cfg.minTm || tm > cfg.maxTm) return null;

  const gc = gcPercent(seq);
  if (gc < cfg.minGc || gc > cfg.maxGc) return null;

  const base = {
    name,
    seq,
    strand,
    start: rawSegment.start,
    end: rawSegment.end,
    tm,
    gc,
    length: seq.length,
    distanceFromTarget,
  };
  const offsets = coveredOffsets({
    primer: base,
    targetStart,
    targetLen,
    templateLength,
    circular,
    readableStart: cfg.readableStart,
    readLength: cfg.readLength,
  });
  const span = readSpan(base, cfg, templateLength, circular);
  return Object.freeze({
    ...base,
    ...span,
    targetCoverage: Object.freeze(rangesFromOffsets(offsets)),
    _coveredOffsets: offsets,
    _score:
      -offsets.size * 1000 +
      Math.abs(tm - cfg.preferredTm) * 10 +
      Math.abs(gc - cfg.preferredGc) +
      Math.abs(seq.length - cfg.preferredLength) * 2 +
      distanceFromTarget,
  });
};

const collectCandidates = (
  seq,
  targetStart,
  targetEnd,
  targetLen,
  circular,
  cfg,
) => {
  const forward = [];
  const reverse = [];
  for (let distance = 0; distance <= cfg.maxPrimerDistance; distance++) {
    for (let len = cfg.minLength; len <= cfg.maxLength; len++) {
      const upstream = segment(
        seq,
        targetStart - distance - len,
        len,
        circular,
      );
      if (upstream) {
        const candidate = makeCandidate({
          name: "forward-seq",
          strand: 1,
          rawSegment: upstream,
          distanceFromTarget: distance,
          targetStart,
          targetLen,
          templateLength: seq.length,
          circular,
          cfg,
        });
        if (candidate) forward.push(candidate);
      }

      const downstream = segment(seq, targetEnd + distance, len, circular);
      if (downstream) {
        const candidate = makeCandidate({
          name: "reverse-seq",
          strand: -1,
          rawSegment: downstream,
          distanceFromTarget: distance,
          targetStart,
          targetLen,
          templateLength: seq.length,
          circular,
          cfg,
        });
        if (candidate) reverse.push(candidate);
      }
    }
  }
  return {
    forward: forward.sort((a, b) => a._score - b._score),
    reverse: reverse.sort((a, b) => a._score - b._score),
  };
};

const mergeCoverage = (primers, targetLen) => {
  const covered = new Set();
  for (const primer of primers) {
    for (const offset of primer._coveredOffsets) covered.add(offset);
  }
  const gaps = [];
  let gapStart = null;
  for (let offset = 0; offset < targetLen; offset++) {
    if (covered.has(offset)) {
      if (gapStart != null) {
        gaps.push(
          Object.freeze({
            start: gapStart,
            end: offset,
            length: offset - gapStart,
          }),
        );
        gapStart = null;
      }
    } else if (gapStart == null) {
      gapStart = offset;
    }
  }
  if (gapStart != null) {
    gaps.push(
      Object.freeze({
        start: gapStart,
        end: targetLen,
        length: targetLen - gapStart,
      }),
    );
  }
  return { covered, gaps };
};

const publicPrimer = (primer) => {
  if (!primer) return null;
  const publicFields = { ...primer };
  delete publicFields._coveredOffsets;
  delete publicFields._score;
  return Object.freeze(publicFields);
};

const choosePair = (forward, reverse, cfg) => {
  if (!forward.length && !reverse.length)
    return { forward: null, reverse: null };
  if (!forward.length) return { forward: null, reverse: reverse[0] };
  if (!reverse.length) return { forward: forward[0], reverse: null };

  let best = null;
  for (const fwd of forward.slice(0, 40)) {
    for (const rev of reverse.slice(0, 40)) {
      const tmDiff = Math.abs(fwd.tm - rev.tm);
      if (tmDiff > cfg.maxTmDiff) continue;
      const covered = new Set(fwd._coveredOffsets);
      for (const offset of rev._coveredOffsets) covered.add(offset);
      const coveredBases = covered.size;
      const score =
        -coveredBases * 1000 + tmDiff * 20 + fwd._score + rev._score;
      if (!best || score < best.score)
        best = { forward: fwd, reverse: rev, score };
    }
  }
  return best || { forward: forward[0], reverse: reverse[0] };
};

export const sequencingPrimerPicker = (sequence, params = {}) => {
  const seq = normalizeSeq(sequence);
  const cfg = Object.freeze({ ...DEFAULTS, ...(params.opts || {}) });
  const invalid = validate(seq, params, cfg);
  if (invalid) return fail(invalid);

  const circular = !!params.circular;
  const start = coerceInt(params.targetStart);
  const end = coerceInt(params.targetEnd);
  const tLen = targetLength(start, end, seq.length, circular);
  const candidates = collectCandidates(seq, start, end, tLen, circular, cfg);
  const selected = choosePair(candidates.forward, candidates.reverse, cfg);
  const selectedPrimers = [selected.forward, selected.reverse].filter(Boolean);
  if (selectedPrimers.length === 0) {
    return fail(
      "sequencingPrimerPicker: no sequencing primer satisfies the constraints",
    );
  }

  const merged = mergeCoverage(selectedPrimers, tLen);
  const warnings = [];
  if (!selected.forward) warnings.push("no forward sequencing primer found");
  if (!selected.reverse) warnings.push("no reverse sequencing primer found");
  if (merged.gaps.length > 0) {
    warnings.push(
      `target coverage has ${merged.gaps.length} gap(s); add internal sequencing primers`,
    );
  }
  if (
    selected.forward &&
    selected.reverse &&
    Math.abs(selected.forward.tm - selected.reverse.tm) > cfg.maxTmDiff
  ) {
    warnings.push(
      "forward/reverse sequencing primer Tm difference exceeds maxTmDiff",
    );
  }

  return {
    forward: publicPrimer(selected.forward),
    reverse: publicPrimer(selected.reverse),
    primers: Object.freeze(selectedPrimers.map(publicPrimer)),
    coverage: Object.freeze({
      targetStart: start,
      targetEnd: end,
      targetLength: tLen,
      coveredBases: merged.covered.size,
      fraction: round1((merged.covered.size * 100) / tLen) / 100,
      gaps: Object.freeze(merged.gaps),
    }),
    warnings: Array.from(new Set(warnings)),
  };
};

export default sequencingPrimerPicker;
