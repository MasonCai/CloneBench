// Deterministic primer-design engine.
//
// Interface contract for UI/command callers:
//   designPrimers(sequence, {
//     targetStart: number,        // 0-based inclusive
//     targetEnd: number,          // 0-based exclusive; if circular, may be < start
//     circular?: boolean,
//     opts?: {
//       minLength?: number, maxLength?: number,
//       minGc?: number, maxGc?: number,        // percent, 0..100
//       minTm?: number, maxTm?: number,        // degrees C
//       maxTmDiff?: number,
//       primerConc?: number, naConc?: number, mgConc?: number,
//       minTargetLength?: number, maxTargetLength?: number,
//       requireGcClamp?: boolean,
//       maxHomopolymerRun?: number
//     }
//   }) -> {
//     forward: { seq, start, end, tm, gc, length } | null,
//     reverse: { seq, start, end, tm, gc, length } | null,
//     pairTmDiff: number | null,
//     warnings: string[],
//     reason?: string
//   }
//
// Geometry:
// - Forward primer binds within `flankWindow` bp upstream of targetStart and is
//   returned in template-forward orientation. Its 3' end sits at (targetStart -
//   off) for some off in [0, flankWindow]; the amplicon always fully contains
//   [targetStart, targetEnd]. off=0 (immediately abutting the target) is
//   preferred and only relaxed when no primer abuts the boundary, so a target
//   whose immediate flank is primer-hostile (low GC / bad Tm) still yields a
//   usable pair instead of failing.
// - Reverse primer binds within `flankWindow` bp downstream of targetEnd and is
//   returned as the reverse-complement oligo sequence; its start/end still
//   describe the forward-template binding interval.
// - Coordinates are half-open. For circular primers that wrap the origin,
//   start > end marks the wrapped interval.
//
// Design model:
// - Candidate Tm is always computed by nearestNeighborTm (SantaLucia NN model
//   in src/features/analysis/nnTm.js). No additional thermodynamic model is
//   introduced here.
// - Defaults are conservative, overridable design heuristics used by this
//   engine: 18-30 nt, 40-60% GC, 55-65 C Tm, <=3 C pair Tm difference, 3' GC
//   clamp, and no homopolymer longer than four bases. Basic hairpin/dimer/low
//   complexity checks emit warnings; they are not standalone rejection criteria.
// - If hard constraints cannot be satisfied, returns
//   { forward:null, reverse:null, reason } and never fabricates a primer pair.

import { normalizeSeq, reverseComplement } from "../analysis/codonTable.js";
import { nearestNeighborTm } from "../analysis/nnTm.js";

const DEFAULTS = Object.freeze({
  minLength: 18,
  maxLength: 30,
  minGc: 40,
  maxGc: 60,
  minTm: 55,
  maxTm: 65,
  maxTmDiff: 3,
  primerConc: 0.25e-6,
  naConc: 0.05,
  mgConc: 0,
  minTargetLength: 1,
  maxTargetLength: 10_000,
  // How far upstream/downstream of the target the primer 3' end may slide when
  // the exact boundary yields no valid primer. off=0 is always preferred, so
  // this only changes results for targets whose immediate flank is unusable.
  flankWindow: 100,
  requireGcClamp: true,
  maxHomopolymerRun: 4,
  preferredLength: 22,
  preferredTm: 60,
  preferredGc: 50,
});

const fail = (reason) => ({
  forward: null,
  reverse: null,
  pairTmDiff: null,
  warnings: [],
  reason,
});

const round1 = (value) => Math.round(value * 10) / 10;

const mod = (value, length) => ((value % length) + length) % length;

const coerceInt = (value) =>
  Number.isInteger(value)
    ? value
    : Number.isFinite(value)
      ? Math.trunc(value)
      : NaN;

const gcPercent = (seq) => {
  if (!seq.length) return 0;
  let gc = 0;
  for (const base of seq) if (base === "G" || base === "C") gc += 1;
  return round1((100 * gc) / seq.length);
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

const hasGcClamp = (seq) => /[GC]$/.test(seq);

const circularSlice = (seq, start, len) => {
  const n = seq.length;
  let out = "";
  for (let i = 0; i < len; i++) out += seq[mod(start + i, n)];
  return out;
};

const linearSegment = (seq, start, len) => {
  if (start < 0 || start + len > seq.length) return null;
  return {
    seq: seq.slice(start, start + len),
    start,
    end: start + len,
  };
};

const circularSegment = (seq, start, len) => {
  const n = seq.length;
  const s = mod(start, n);
  const e = mod(start + len, n);
  return {
    seq: circularSlice(seq, s, len),
    start: s,
    end: e,
  };
};

const targetLength = (start, end, n, circular) =>
  circular ? (end > start ? end - start : n - start + end) : end - start;

const validateInput = (seq, params, cfg) => {
  if (!seq.length) return "designPrimers: sequence must contain DNA bases";
  // Validate the RAW coordinates: a fractional value like 500.7 must be
  // rejected, not silently truncated to 500 (coerceInt's Math.trunc would
  // defeat this check if applied first — the same class of bug as the custom
  // enzyme cut-offset validation).
  if (
    !Number.isInteger(params?.targetStart) ||
    !Number.isInteger(params?.targetEnd)
  ) {
    return "designPrimers: targetStart and targetEnd must be integers";
  }
  const start = params.targetStart;
  const end = params.targetEnd;
  if (params.circular) {
    if (start < 0 || start >= seq.length || end < 0 || end >= seq.length) {
      return "designPrimers: circular target coordinates must be within the sequence";
    }
    if (start === end) {
      return "designPrimers: target is too short or spans the whole circle";
    }
  } else if (start < 0 || end > seq.length || start >= end) {
    return "designPrimers: linear target must satisfy 0 <= start < end <= length";
  }

  const tLen = targetLength(start, end, seq.length, !!params.circular);
  if (tLen < cfg.minTargetLength) {
    return "designPrimers: target is shorter than minTargetLength";
  }
  if (tLen > cfg.maxTargetLength) {
    return "designPrimers: target is longer than maxTargetLength";
  }
  if (cfg.minLength < 12 || cfg.maxLength > 40) {
    return "designPrimers: primer length range must stay within NN Tm window 12-40";
  }
  if (cfg.minLength > cfg.maxLength) {
    return "designPrimers: minLength must be <= maxLength";
  }
  return null;
};

const makePrimer = (segment, role, cfg) => {
  const seq = role === "reverse" ? reverseComplement(segment.seq) : segment.seq;
  if (seq.includes("N")) return null;
  const tm = nearestNeighborTm(seq, {
    primerConc: cfg.primerConc,
    naConc: cfg.naConc,
    mgConc: cfg.mgConc,
  });
  if (tm == null) return null;

  const gc = gcPercent(seq);
  if (gc < cfg.minGc || gc > cfg.maxGc) return null;
  if (tm < cfg.minTm || tm > cfg.maxTm) return null;
  if (cfg.requireGcClamp && !hasGcClamp(seq)) return null;
  if (longestHomopolymerRun(seq) > cfg.maxHomopolymerRun) return null;

  return Object.freeze({
    seq,
    start: segment.start,
    end: segment.end,
    tm,
    gc,
    length: seq.length,
  });
};

const flankOffsets = (cfg) => {
  const maxOff = Math.max(0, coerceInt(cfg.flankWindow) || 0);
  return maxOff;
};

// Forward candidates: 3' end at (start - off) for off in [0, flankWindow], each
// with lengths [minLength, maxLength]. Tagged with `off` so the pair search can
// prefer primers closest to the target boundary.
const collectForwardCandidates = (seq, start, targetLen, circular, cfg) => {
  const candidates = [];
  const maxOff = flankOffsets(cfg);
  for (let off = 0; off <= maxOff; off++) {
    const anchor = start - off;
    for (let len = cfg.minLength; len <= cfg.maxLength; len++) {
      if (circular && off + len > seq.length - targetLen) continue;
      const segment = circular
        ? circularSegment(seq, anchor - len, len)
        : linearSegment(seq, anchor - len, len);
      if (!segment) continue;
      const primer = makePrimer(segment, "forward", cfg);
      if (primer) candidates.push({ primer, off });
    }
  }
  return candidates;
};

// Reverse candidates: 3' end at (end + off) for off in [0, flankWindow].
const collectReverseCandidates = (seq, end, targetLen, circular, cfg) => {
  const candidates = [];
  const maxOff = flankOffsets(cfg);
  for (let off = 0; off <= maxOff; off++) {
    const anchor = end + off;
    for (let len = cfg.minLength; len <= cfg.maxLength; len++) {
      if (circular && off + len > seq.length - targetLen) continue;
      const segment = circular
        ? circularSegment(seq, anchor, len)
        : linearSegment(seq, anchor, len);
      if (!segment) continue;
      const primer = makePrimer(segment, "reverse", cfg);
      if (primer) candidates.push({ primer, off });
    }
  }
  return candidates;
};

const pairOverlapsCircularFlank = (
  fOff,
  forward,
  rOff,
  reverse,
  targetLen,
  n,
) => fOff + forward.length + targetLen + rOff + reverse.length > n;

const scorePrimer = (primer, cfg) =>
  Math.abs(primer.tm - cfg.preferredTm) * 10 +
  Math.abs(primer.gc - cfg.preferredGc) +
  Math.abs(primer.length - cfg.preferredLength) * 2;

const scorePair = (forward, reverse, cfg) =>
  Math.abs(forward.tm - reverse.tm) * 20 +
  scorePrimer(forward, cfg) +
  scorePrimer(reverse, cfg);

const findBestPair = (
  forwardCandidates,
  reverseCandidates,
  targetLen,
  n,
  circular,
  cfg,
) => {
  let best = null;
  for (const f of forwardCandidates) {
    for (const r of reverseCandidates) {
      if (
        circular &&
        pairOverlapsCircularFlank(
          f.off,
          f.primer,
          r.off,
          r.primer,
          targetLen,
          n,
        )
      ) {
        continue;
      }
      const pairTmDiff = round1(Math.abs(f.primer.tm - r.primer.tm));
      if (pairTmDiff > cfg.maxTmDiff) continue;
      // Lexicographic: keep primers as close to the target as possible
      // (minimize total flank offset), then break ties by primer/pair quality.
      // When an off=0/off=0 pair exists this reduces to the previous
      // score-only selection, so exact-boundary results are unchanged.
      const totalOff = f.off + r.off;
      const score = scorePair(f.primer, r.primer, cfg);
      if (
        !best ||
        totalOff < best.totalOff ||
        (totalOff === best.totalOff && score < best.score)
      ) {
        best = {
          forward: f.primer,
          reverse: r.primer,
          pairTmDiff,
          score,
          totalOff,
        };
      }
    }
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
    const hit = seq.indexOf(rcWord, i + 1);
    if (hit !== -1) return true;
  }
  return false;
};

const hasThreePrimeCrossDimer = (a, b, tailLen = 5) => {
  const aTail = a.slice(a.length - tailLen);
  const bTail = b.slice(b.length - tailLen);
  return (
    b.includes(reverseComplement(aTail)) || a.includes(reverseComplement(bTail))
  );
};

const gcCount = (seq) =>
  seq.split("").filter((base) => base === "G" || base === "C").length;

const primerWarnings = (primer, label) => {
  const warnings = [];
  if (longestHomopolymerRun(primer.seq) >= 4) {
    warnings.push(`${label}: contains a 4-base homopolymer run`);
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

const pairWarnings = (forward, reverse) => {
  const warnings = [
    ...primerWarnings(forward, "forward"),
    ...primerWarnings(reverse, "reverse"),
  ];
  if (hasThreePrimeCrossDimer(forward.seq, reverse.seq)) {
    warnings.push("pair: possible 3' cross-dimer complementarity");
  }
  return Array.from(new Set(warnings));
};

export const designPrimers = (sequence, params = {}) => {
  const seq = normalizeSeq(sequence);
  const cfg = Object.freeze({ ...DEFAULTS, ...(params.opts || {}) });
  const invalid = validateInput(seq, params, cfg);
  if (invalid) return fail(invalid);

  const circular = !!params.circular;
  const start = coerceInt(params.targetStart);
  const end = coerceInt(params.targetEnd);
  const tLen = targetLength(start, end, seq.length, circular);

  const forwardCandidates = collectForwardCandidates(
    seq,
    start,
    tLen,
    circular,
    cfg,
  );
  if (forwardCandidates.length === 0) {
    return fail("designPrimers: no forward primer satisfies the constraints");
  }

  const reverseCandidates = collectReverseCandidates(
    seq,
    end,
    tLen,
    circular,
    cfg,
  );
  if (reverseCandidates.length === 0) {
    return fail("designPrimers: no reverse primer satisfies the constraints");
  }

  const best = findBestPair(
    forwardCandidates,
    reverseCandidates,
    tLen,
    seq.length,
    circular,
    cfg,
  );
  if (!best) {
    return fail(
      "designPrimers: no primer pair satisfies the Tm-difference constraint",
    );
  }

  return {
    forward: best.forward,
    reverse: best.reverse,
    pairTmDiff: best.pairTmDiff,
    warnings: pairWarnings(best.forward, best.reverse),
  };
};

export default designPrimers;
