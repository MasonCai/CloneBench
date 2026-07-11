// Deterministic primer/oligo property calculator.
//
// Interface contract for UI/command callers:
//   primerProperties(seq, {
//     primerConc = 0.25e-6,
//     naConc = 0.05,
//     mgConc = 0
//   }) -> {
//     sequence: string,
//     reverseComplement: string,
//     length: number,
//     counts: { A, C, G, T, N },
//     gc: number | null,       // percent over unambiguous A/C/G/T
//     tm: {
//       nearestNeighbor: number | null,
//       basic: number | null,
//       recommended: number | null,
//       method: "nearest-neighbor" | "basic" | null
//     },
//     mass: { ssDa: number },
//     warnings: string[],
//     reason?: string
//   }
//
// Conventions:
// - Input is normalized by codonTable.normalizeSeq: uppercase, RNA U -> DNA T,
//   junk stripped, and N preserved.
// - nearestNeighbor uses src/features/analysis/nnTm.js and is reported only in
//   its validated 12-40 nt, unambiguous, Na-only window. basic uses the existing
//   documented Wallace/basic-GC estimator as a fallback.
// - ssDa is the same dNMP residue-mass convention used by dnaMass.js; no new
//   thermodynamic or organism-specific parameter table is introduced here.

import { baseComposition } from "../analysis/baseComposition.js";
import { normalizeSeq, reverseComplement } from "../analysis/codonTable.js";
import { dnaMass } from "../analysis/dnaMass.js";
import { nearestNeighborTm } from "../analysis/nnTm.js";
import { basicTm } from "../analysis/primerTm.js";

const round1 = (value) => Math.round(value * 10) / 10;
const round2 = (value) => Math.round(value * 100) / 100;

const gcPercent = (counts) => {
  const unambiguous = counts.A + counts.C + counts.G + counts.T;
  if (!unambiguous) return null;
  return round1(((counts.G + counts.C) * 100) / unambiguous);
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

const collectWarnings = (seq, counts, gc, tm) => {
  const warnings = [];
  if (counts.N > 0) {
    warnings.push("sequence contains N; nearest-neighbor Tm is unavailable");
  }
  if (seq.length < 18 || seq.length > 30) {
    warnings.push("length is outside the common 18-30 nt primer window");
  }
  if (gc != null && (gc < 40 || gc > 60)) {
    warnings.push("GC content is outside the common 40-60% primer window");
  }
  if (seq.length > 0 && !/[GC]$/.test(seq)) {
    warnings.push("3' end lacks a GC clamp");
  }
  if (longestHomopolymerRun(seq) >= 5) {
    warnings.push("contains a homopolymer run of at least 5 bases");
  }
  if (containsTandemRepeat(seq)) {
    warnings.push("low-complexity tandem repeat signal");
  }
  if (hasHairpinSignal(seq)) {
    warnings.push("possible hairpin complementarity");
  }
  if (hasSelfDimerSignal(seq)) {
    warnings.push("possible self-dimer complementarity");
  }
  if (gcCount(seq.slice(-5)) >= 4) {
    warnings.push("GC-rich 3' tail may increase nonspecific priming");
  }
  if (
    tm.nearestNeighbor != null &&
    (tm.nearestNeighbor < 55 || tm.nearestNeighbor > 65)
  ) {
    warnings.push(
      "nearest-neighbor Tm is outside the common 55-65 C PCR window",
    );
  }
  if (tm.nearestNeighbor == null && tm.basic == null && seq.length > 0) {
    warnings.push("no Tm estimate is available for this oligo length/sequence");
  }
  return Array.from(new Set(warnings));
};

export const primerProperties = (
  seq,
  { primerConc = 0.25e-6, naConc = 0.05, mgConc = 0 } = {},
) => {
  const sequence = normalizeSeq(seq);
  const composition = baseComposition(sequence);
  const counts = composition.counts;
  const gc = gcPercent(counts);
  const nn = nearestNeighborTm(sequence, { primerConc, naConc, mgConc });
  const basic = basicTm(sequence);
  const tm = Object.freeze({
    nearestNeighbor: nn,
    basic,
    recommended: nn ?? basic,
    method: nn != null ? "nearest-neighbor" : basic != null ? "basic" : null,
  });
  const warnings = collectWarnings(sequence, counts, gc, tm);

  return {
    sequence,
    reverseComplement: reverseComplement(sequence),
    length: sequence.length,
    counts,
    gc,
    tm,
    mass: Object.freeze({ ssDa: round2(dnaMass(sequence).ssDa) }),
    warnings,
    reason:
      sequence.length === 0 ? "primerProperties: sequence is empty" : undefined,
  };
};

export default primerProperties;
