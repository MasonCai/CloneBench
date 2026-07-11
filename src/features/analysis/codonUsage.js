// Deterministic codon-usage statistics for coding DNA/RNA.
//
// Interface contract for UI/command callers:
//   codonUsage(seq, {
//     frame = 0,             // nucleotide offset, normalized into 0/1/2
//     includeStops = true    // include stop codons in total fractions + GC3
//   }) -> {
//     frame: 0|1|2,
//     sequenceLength: number,
//     totalCodons: number,          // complete triplets after frame offset
//     countedCodons: number,        // standard codons included in denominators
//     ambiguousCodons: number,      // codons containing N / not in table
//     stopCodons: number,
//     excludedStopCodons: number,
//     trailingBases: number,
//     gc3: number | null,           // percent over counted codons
//     codons: [{
//       codon, aminoAcid, count, fraction, aminoAcidFraction, included, gc3Base
//     }],
//     aminoAcids: [{ aminoAcid, count, fraction, codons }],
//     warnings: string[],
//     reason?: string
//   }
//
// Geometry/conventions:
// - Coordinates are not emitted; the only positional convention is `frame`,
//   the 0-based nucleotide offset into the normalized sequence.
// - Input is normalized by codonTable.normalizeSeq: uppercase, RNA U -> DNA T,
//   junk characters stripped, and N preserved as ambiguity.
// - Codon identities use the NCBI standard genetic code (transl_table=1)
//   already defined in codonTable.js. No organism-specific frequency table is
//   bundled; this engine measures only the sequence supplied by the caller.

import { normalizeSeq, STANDARD_CODON_TABLE } from "./codonTable.js";

const CODON_ORDER = Object.freeze(Object.keys(STANDARD_CODON_TABLE));
const AMINO_ACID_ORDER = Object.freeze([
  "A",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "K",
  "L",
  "M",
  "N",
  "P",
  "Q",
  "R",
  "S",
  "T",
  "V",
  "W",
  "Y",
  "*",
]);

const round4 = (value) => Math.round(value * 10_000) / 10_000;
const round1 = (value) => Math.round(value * 10) / 10;

const coerceFrame = (frame) => {
  const raw = Number.isFinite(frame) ? Math.trunc(frame) : 0;
  return ((raw % 3) + 3) % 3;
};

const zeroCounts = (keys) => Object.fromEntries(keys.map((key) => [key, 0]));

const isGc = (base) => base === "G" || base === "C";

export const codonUsage = (seq, { frame = 0, includeStops = true } = {}) => {
  const normalized = normalizeSeq(seq);
  const offset = coerceFrame(frame);
  const codonCounts = zeroCounts(CODON_ORDER);
  const aminoAcidCounts = zeroCounts(AMINO_ACID_ORDER);
  const includedAminoAcidCounts = zeroCounts(AMINO_ACID_ORDER);
  let totalCodons = 0;
  let countedCodons = 0;
  let ambiguousCodons = 0;
  let stopCodons = 0;
  let excludedStopCodons = 0;
  let gc3Count = 0;

  for (let i = offset; i + 3 <= normalized.length; i += 3) {
    totalCodons += 1;
    const codon = normalized.slice(i, i + 3);
    const aminoAcid = STANDARD_CODON_TABLE[codon];
    if (!aminoAcid) {
      ambiguousCodons += 1;
      continue;
    }

    codonCounts[codon] += 1;
    aminoAcidCounts[aminoAcid] += 1;
    if (aminoAcid === "*") stopCodons += 1;

    const included = includeStops || aminoAcid !== "*";
    if (!included) {
      excludedStopCodons += 1;
      continue;
    }

    countedCodons += 1;
    includedAminoAcidCounts[aminoAcid] += 1;
    if (isGc(codon[2])) gc3Count += 1;
  }

  const trailingBases =
    normalized.length > offset ? (normalized.length - offset) % 3 : 0;
  const codons = CODON_ORDER.map((codon) => {
    const aminoAcid = STANDARD_CODON_TABLE[codon];
    const count = codonCounts[codon];
    const aaTotal = aminoAcidCounts[aminoAcid];
    const included = includeStops || aminoAcid !== "*";
    return Object.freeze({
      codon,
      aminoAcid,
      count,
      fraction:
        included && countedCodons > 0 ? round4(count / countedCodons) : 0,
      aminoAcidFraction: aaTotal > 0 ? round4(count / aaTotal) : 0,
      included,
      gc3Base: isGc(codon[2]),
    });
  });

  const aminoAcids = AMINO_ACID_ORDER.map((aminoAcid) => {
    const included = includeStops || aminoAcid !== "*";
    const count = included
      ? includedAminoAcidCounts[aminoAcid]
      : aminoAcidCounts[aminoAcid];
    return Object.freeze({
      aminoAcid,
      count,
      fraction:
        included && countedCodons > 0 ? round4(count / countedCodons) : 0,
      codons: CODON_ORDER.filter(
        (codon) => STANDARD_CODON_TABLE[codon] === aminoAcid,
      ),
    });
  });

  const warnings = [];
  if (trailingBases > 0) {
    warnings.push(
      `ignored ${trailingBases} trailing base(s) outside full codons`,
    );
  }
  if (ambiguousCodons > 0) {
    warnings.push(`ignored ${ambiguousCodons} ambiguous codon(s)`);
  }
  if (!includeStops && excludedStopCodons > 0) {
    warnings.push(
      `excluded ${excludedStopCodons} stop codon(s) from fractions`,
    );
  }
  if (countedCodons === 0) {
    warnings.push("no standard codons available for usage fractions");
  }

  return {
    frame: offset,
    sequenceLength: normalized.length,
    totalCodons,
    countedCodons,
    ambiguousCodons,
    stopCodons,
    excludedStopCodons,
    trailingBases,
    gc3: countedCodons > 0 ? round1((100 * gc3Count) / countedCodons) : null,
    codons,
    aminoAcids,
    warnings,
    reason:
      countedCodons === 0
        ? "codonUsage: no standard complete codons in the selected frame"
        : undefined,
  };
};

export default codonUsage;
