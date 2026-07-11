// Sequencing verification verdict engine (v0.2 / T9).
//
// Aligns one or more sequencing reads back to a design reference (via the T8
// circular-aware engine) and produces an overall verdict with evidence:
//   PASS                — every read aligns cleanly, the reference is fully
//                         covered, and there are no variants.
//   PASS_WITH_WARNINGS  — no variants, but coverage is incomplete or a read did
//                         not align (off-target).
//   FAIL                — at least one substitution/insertion/deletion vs. the
//                         reference.
//
// This is a conservative EXACT-MATCH baseline: any variant fails verification.
// A quality-tolerance threshold (a noisy-but-clean read warning instead of
// failing on sequencing-error indels) belongs with the nanopore homopolymer
// error model + multi-read consensus, recorded as a follow-up — it is NOT
// implemented here, since under exact-match every mismatch is already a variant.
// Variant calling and coordinates (origin-correct) come from circularAlign.

import { alignReadToReference, normalizeSeq } from "./circularAlign.js";

export const VERDICT = Object.freeze({
  PASS: "PASS",
  PASS_WITH_WARNINGS: "PASS_WITH_WARNINGS",
  FAIL: "FAIL",
});

const asRead = (read, index) => {
  const fallbackId = `read-${index + 1}`;
  const isObj = read && typeof read === "object";
  // Preserve any DEFINED caller id (incl. 0 / "") verbatim — only synthesize
  // for null/undefined — so variant attribution can't be silently remapped.
  const id = isObj ? (read.id ?? fallbackId) : fallbackId;
  const sequence = isObj ? read.sequence : read;
  if (sequence != null && typeof sequence !== "string") {
    throw new TypeError("verifySequencing: read sequence must be a string");
  }
  return { id, sequence: sequence ?? "" };
};

export const verifySequencing = (
  reference,
  reads,
  {
    circular = true,
    minAlignable = 0.7, // below this the read is treated as not aligned
    scoring,
  } = {},
) => {
  if (typeof reference !== "string") {
    throw new TypeError("verifySequencing: reference must be a string");
  }
  const refLen = normalizeSeq(reference).length;
  const readList = (Array.isArray(reads) ? reads : [reads]).map(asRead);

  const perRead = readList.map(({ id, sequence }) => {
    const a = normalizeSeq(sequence).length
      ? alignReadToReference(reference, sequence, { circular, scoring })
      : null;
    if (!a || a.identity < minAlignable) {
      return {
        id,
        aligned: false,
        identity: a ? a.identity : 0,
        variants: [],
      };
    }
    return { id, aligned: true, ...a };
  });

  // Reference coverage from the aligned reads (origin-crossing aware).
  const covered = new Uint8Array(refLen);
  for (const r of perRead) {
    if (!r.aligned) continue;
    for (let p = r.refStart; p < r.refEnd; p++) {
      covered[circular ? p % refLen : p] = 1;
    }
  }
  let coveredCount = 0;
  for (let p = 0; p < refLen; p++) coveredCount += covered[p];
  const coverage = refLen ? coveredCount / refLen : 0;

  const variants = perRead.flatMap((r) =>
    (r.variants || []).map((v) => ({ ...v, readId: r.id })),
  );
  const unalignedReads = perRead.filter((r) => !r.aligned).map((r) => r.id);

  let verdict;
  if (variants.length > 0) {
    verdict = VERDICT.FAIL;
  } else if (unalignedReads.length > 0 || coverage < 1) {
    verdict = VERDICT.PASS_WITH_WARNINGS;
  } else {
    verdict = VERDICT.PASS;
  }

  return {
    verdict,
    reads: perRead,
    variants,
    evidence: {
      referenceLength: refLen,
      circular,
      totalReads: perRead.length,
      alignedReads: perRead.length - unalignedReads.length,
      unalignedReads,
      coverage,
      variantCount: variants.length,
      variantsByType: {
        snv: variants.filter((v) => v.type === "snv").length,
        insertion: variants.filter((v) => v.type === "insertion").length,
        deletion: variants.filter((v) => v.type === "deletion").length,
      },
    },
  };
};
