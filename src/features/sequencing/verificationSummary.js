// Deterministic sequencing-verification summary for Tools > Verify.
//
// Interface contract for UI consumers:
//   summarizeVerification(verdict, referenceSeq, opts?) -> {
//     ok: boolean,
//     verdict: string|undefined,
//     summary: {
//       referenceLength:number, totalReads:number, alignedReads:number,
//       unalignedReads:any[], coveredBases:number, coverage:number,
//       coveragePercent:number, minDepth:number, maxDepth:number,
//       meanDepth:number, variantCount:number, variantsByType:object,
//       failReasons:string[]
//     },
//     coverageByPosition:number[],
//     coveredRanges:{start:number,end:number}[],
//     uncoveredRanges:{start:number,end:number}[],
//     readSummaries:{
//       id:any, aligned:boolean, identity:number, refStart?:number, refEnd?:number,
//       strand?:1|-1, crossesOrigin?:boolean, coveredBases:number,
//       variantCount:number, status:string
//     }[],
//     variantTable:{
//       readId:any, type:string, refPos:number, ref?:string, read?:string,
//       bases?:string, length:number, label:string
//     }[],
//     warnings:string[],
//     reason?:string
//   }
//
// Geometry convention:
// - referenceSeq is normalized with the sequencing engine alphabet.
// - Ranges are 0-based half-open [start, end) on the normalized linear
//   reference frame. Circular origin-crossing reads increment coverage modulo
//   reference length, then ranges are reported in that same linear frame.
// - This is an adapter/summarizer only: it does not realign reads or invent
//   biological calls. Variant truth remains owned by verifySequencing.

import { normalizeSeq } from "./circularAlign.js";

const VARIANT_TYPES = ["snv", "insertion", "deletion"];

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const mod = (value, length) => ((value % length) + length) % length;

const emptySummary = (reason, warnings = []) => ({
  ok: false,
  verdict: undefined,
  summary: null,
  coverageByPosition: [],
  coveredRanges: [],
  uncoveredRanges: [],
  readSummaries: [],
  variantTable: [],
  warnings,
  reason,
});

const rangesByPredicate = (values, predicate) => {
  const ranges = [];
  let start = null;
  for (let i = 0; i < values.length; i += 1) {
    if (predicate(values[i]) && start == null) {
      start = i;
    } else if (!predicate(values[i]) && start != null) {
      ranges.push({ start, end: i });
      start = null;
    }
  }
  if (start != null) ranges.push({ start, end: values.length });
  return ranges;
};

const normalizeReadVariants = (verdict) => {
  if (Array.isArray(verdict.variants)) return verdict.variants;
  return (verdict.reads ?? []).flatMap((read) =>
    (read.variants ?? []).map((variant) => ({
      ...variant,
      readId: read.id,
    })),
  );
};

const variantLength = (variant) => {
  if (variant.type === "snv") return 1;
  return String(variant.bases ?? "").length;
};

const variantLabel = (variant) => {
  if (variant.type === "snv")
    return `${variant.ref ?? "?"}>${variant.read ?? "?"}`;
  if (variant.type === "insertion") return `+${variant.bases ?? ""}`;
  if (variant.type === "deletion") return `-${variant.bases ?? ""}`;
  return variant.type ?? "variant";
};

const makeVariantTable = (variants, refLen, circular) =>
  variants
    .filter((variant) => isObject(variant) && variant.type)
    .map((variant) => {
      const refPos =
        refLen && Number.isFinite(variant.refPos)
          ? circular
            ? mod(variant.refPos, refLen)
            : variant.refPos
          : variant.refPos;
      return {
        readId: variant.readId,
        type: variant.type,
        refPos,
        ref: variant.ref,
        read: variant.read,
        bases: variant.bases,
        length: variantLength(variant),
        label: variantLabel(variant),
      };
    })
    .sort((a, b) => {
      const posA = Number.isFinite(a.refPos)
        ? a.refPos
        : Number.MAX_SAFE_INTEGER;
      const posB = Number.isFinite(b.refPos)
        ? b.refPos
        : Number.MAX_SAFE_INTEGER;
      if (posA !== posB) return posA - posB;
      if (a.type !== b.type)
        return String(a.type).localeCompare(String(b.type));
      return String(a.readId).localeCompare(String(b.readId));
    });

const coverageForRead = (read, coverageByPosition, circular) => {
  if (!read?.aligned) return 0;
  const refLen = coverageByPosition.length;
  if (!refLen) return 0;
  const start = read.refStart;
  const end = read.refEnd;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;

  const touched = new Set();
  for (let p = start; p < end; p += 1) {
    const pos = circular ? mod(p, refLen) : p;
    if (pos < 0 || pos >= refLen) continue;
    coverageByPosition[pos] += 1;
    touched.add(pos);
  }
  return touched.size;
};

export const summarizeVerification = (
  verdict,
  referenceSeq,
  { circular = verdict?.evidence?.circular ?? true } = {},
) => {
  if (!isObject(verdict) || !Array.isArray(verdict.reads)) {
    return emptySummary("summarizeVerification requires a sequencing verdict");
  }
  if (typeof referenceSeq !== "string") {
    return emptySummary("summarizeVerification requires a reference sequence");
  }

  const reference = normalizeSeq(referenceSeq);
  const refLen = reference.length;
  if (!refLen) return emptySummary("reference sequence is empty");

  const warnings = [];
  const coverageByPosition = Array(refLen).fill(0);
  const readCoverage = new Map();
  for (const read of verdict.reads) {
    const covered = coverageForRead(read, coverageByPosition, circular);
    readCoverage.set(read.id, covered);
    if (read.aligned && covered === 0) {
      warnings.push(`${read.id}: aligned read has no in-range covered bases`);
    }
  }

  const variants = makeVariantTable(
    normalizeReadVariants(verdict),
    refLen,
    circular,
  );
  const variantsByRead = new Map();
  for (const variant of variants) {
    variantsByRead.set(
      variant.readId,
      (variantsByRead.get(variant.readId) ?? 0) + 1,
    );
  }

  const readSummaries = verdict.reads.map((read) => {
    const variantCount = variantsByRead.get(read.id) ?? 0;
    const aligned = Boolean(read.aligned);
    const status = !aligned
      ? "unaligned"
      : variantCount > 0
        ? "variant"
        : "clean";
    return {
      id: read.id,
      aligned,
      identity: Number.isFinite(read.identity) ? read.identity : 0,
      refStart: read.refStart,
      refEnd: read.refEnd,
      strand: read.strand,
      crossesOrigin: Boolean(read.crossesOrigin),
      coveredBases: readCoverage.get(read.id) ?? 0,
      variantCount,
      status,
    };
  });

  const coveredBases = coverageByPosition.filter((depth) => depth > 0).length;
  const depthSum = coverageByPosition.reduce((sum, depth) => sum + depth, 0);
  const maxDepth = coverageByPosition.reduce(
    (max, depth) => Math.max(max, depth),
    0,
  );
  const minDepth = coverageByPosition.reduce(
    (min, depth) => Math.min(min, depth),
    Number.POSITIVE_INFINITY,
  );
  const unalignedReads = readSummaries
    .filter((read) => !read.aligned)
    .map((read) => read.id);
  const variantCounts = Object.fromEntries(
    VARIANT_TYPES.map((type) => [
      type,
      variants.filter((variant) => variant.type === type).length,
    ]),
  );

  const failReasons = [];
  if (variants.length) failReasons.push("variants_detected");
  if (unalignedReads.length) failReasons.push("unaligned_reads");
  if (coveredBases < refLen) failReasons.push("incomplete_coverage");

  return {
    ok: true,
    verdict: verdict.verdict,
    summary: {
      referenceLength: refLen,
      totalReads: verdict.reads.length,
      alignedReads: readSummaries.length - unalignedReads.length,
      unalignedReads,
      coveredBases,
      coverage: coveredBases / refLen,
      coveragePercent: (coveredBases / refLen) * 100,
      minDepth: Number.isFinite(minDepth) ? minDepth : 0,
      maxDepth,
      meanDepth: depthSum / refLen,
      variantCount: variants.length,
      variantsByType: variantCounts,
      failReasons,
    },
    coverageByPosition,
    coveredRanges: rangesByPredicate(coverageByPosition, (depth) => depth > 0),
    uncoveredRanges: rangesByPredicate(
      coverageByPosition,
      (depth) => depth === 0,
    ),
    readSummaries,
    variantTable: variants,
    warnings,
  };
};
