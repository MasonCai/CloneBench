// Deterministic primer-batch QC for Tools > Primers.
//
// Interface contract for UI consumers:
//   analyzePrimerBatch(primers, opts?) -> {
//     ok:boolean,
//     primers:{
//       id:any,index:number,sequence:string,length:number,gc:number|null,
//       tm:object,mass:object,warnings:string[],reason?:string
//     }[],
//     pairs:{
//       leftId:any,rightId:any,tmDiff:number|null,compatibleTm:boolean,
//       threePrimeComplementarity:number,warnings:string[]
//     }[],
//     summary:{
//       totalPrimers:number,validPrimers:number,nnTmCount:number,
//       minTm:number|null,maxTm:number|null,tmSpread:number|null,
//       warningCount:number,pairWarningCount:number
//     },
//     warnings:string[],
//     reason?:string
//   }
//
// Options:
//   maxPairTmDiff = 3
//   maxBatchTmSpread = 5
//   threePrimeWarn = 4
//   primerProperties options: primerConc, naConc, mgConc
//
// Conventions:
// - Per-primer properties are delegated to primerProperties.js, so Tm/mass/GC
//   conventions stay identical to the single-primer tool.
// - Pair complementarity is a conservative string signal only: longest suffix
//   of either primer whose reverse complement appears anywhere in the partner.
//   It is a warning aid, not a thermodynamic dimer model.

import { reverseComplement } from "../analysis/codonTable.js";
import { primerProperties } from "./primerProperties.js";

const fail = (reason, warnings = []) => ({
  ok: false,
  primers: [],
  pairs: [],
  summary: {
    totalPrimers: 0,
    validPrimers: 0,
    nnTmCount: 0,
    minTm: null,
    maxTm: null,
    tmSpread: null,
    warningCount: 0,
    pairWarningCount: 0,
  },
  warnings,
  reason,
});

const round1 = (value) => Math.round(value * 10) / 10;

const asPrimerInput = (input, index) => {
  if (typeof input === "string") {
    return { id: `primer-${index + 1}`, sequence: input };
  }
  if (input && typeof input === "object") {
    return {
      id: input.id ?? input.name ?? `primer-${index + 1}`,
      sequence: input.sequence,
    };
  }
  return { id: `primer-${index + 1}`, sequence: "" };
};

const longestThreePrimeComplementarity = (left, right) => {
  const max = Math.min(12, left.length, right.length);
  let best = 0;
  for (let len = 1; len <= max; len += 1) {
    const leftTail = reverseComplement(left.slice(-len));
    const rightTail = reverseComplement(right.slice(-len));
    if (right.includes(leftTail) || left.includes(rightTail)) best = len;
  }
  return best;
};

const finiteTm = (primer) =>
  Number.isFinite(primer.tm?.recommended) ? primer.tm.recommended : null;

const pairPrimerSummaries = (primers, { maxPairTmDiff, threePrimeWarn }) => {
  const pairs = [];
  for (let i = 0; i < primers.length; i += 1) {
    for (let j = i + 1; j < primers.length; j += 1) {
      const left = primers[i];
      const right = primers[j];
      const leftTm = finiteTm(left);
      const rightTm = finiteTm(right);
      const tmDiff =
        leftTm != null && rightTm != null
          ? round1(Math.abs(leftTm - rightTm))
          : null;
      const threePrimeComplementarity = longestThreePrimeComplementarity(
        left.sequence,
        right.sequence,
      );
      const warnings = [];
      if (tmDiff == null) {
        warnings.push("pair Tm difference unavailable");
      } else if (tmDiff > maxPairTmDiff) {
        warnings.push(`pair Tm difference exceeds ${maxPairTmDiff} C`);
      }
      if (threePrimeComplementarity >= threePrimeWarn) {
        warnings.push(
          `3' complementarity signal of ${threePrimeComplementarity} bases`,
        );
      }
      pairs.push({
        leftId: left.id,
        rightId: right.id,
        tmDiff,
        compatibleTm: tmDiff != null && tmDiff <= maxPairTmDiff,
        threePrimeComplementarity,
        warnings,
      });
    }
  }
  return pairs;
};

export const analyzePrimerBatch = (
  primers,
  {
    maxPairTmDiff = 3,
    maxBatchTmSpread = 5,
    threePrimeWarn = 4,
    primerConc,
    naConc,
    mgConc,
  } = {},
) => {
  if (!Array.isArray(primers) || primers.length === 0) {
    return fail("analyzePrimerBatch requires at least one primer");
  }

  const warnings = [];
  const primerSummaries = [];
  for (const [index, input] of primers.entries()) {
    const source = asPrimerInput(input, index);
    const props = primerProperties(source.sequence, {
      primerConc,
      naConc,
      mgConc,
    });
    if (!props.sequence.length) {
      warnings.push(`${source.id}: empty primer skipped`);
      continue;
    }
    primerSummaries.push({
      id: source.id,
      index,
      sequence: props.sequence,
      length: props.length,
      gc: props.gc,
      tm: props.tm,
      mass: props.mass,
      warnings: props.warnings,
      reason: props.reason,
    });
  }

  if (!primerSummaries.length) return fail("no non-empty primers", warnings);

  const tms = primerSummaries.map(finiteTm).filter((tm) => tm != null);
  const minTm = tms.length ? Math.min(...tms) : null;
  const maxTm = tms.length ? Math.max(...tms) : null;
  const tmSpread =
    minTm != null && maxTm != null ? round1(maxTm - minTm) : null;
  if (tmSpread != null && tmSpread > maxBatchTmSpread) {
    warnings.push(`batch Tm spread exceeds ${maxBatchTmSpread} C`);
  }

  const pairs = pairPrimerSummaries(primerSummaries, {
    maxPairTmDiff,
    threePrimeWarn,
  });
  const pairWarningCount = pairs.filter((pair) => pair.warnings.length).length;
  const warningCount =
    warnings.length +
    primerSummaries.reduce((sum, primer) => sum + primer.warnings.length, 0);

  return {
    ok: true,
    primers: primerSummaries,
    pairs,
    summary: {
      totalPrimers: primers.length,
      validPrimers: primerSummaries.length,
      nnTmCount: primerSummaries.filter(
        (primer) => primer.tm.method === "nearest-neighbor",
      ).length,
      minTm,
      maxTm,
      tmSpread,
      warningCount,
      pairWarningCount,
    },
    warnings,
  };
};
