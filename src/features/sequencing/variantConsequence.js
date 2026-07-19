// Amino-acid consequence of a verification variant (item 2). Pure functions:
// given the reference sequence, its CDS features, and a nucleotide variant from
// the verdict engine, classify the protein-level effect. Correctness-sensitive
// (translation / frame / strand) — covered by golden fixtures in
// tests/sequencing/variantConsequence.test.mjs.
//
// CDS interface (decoupled from any file format):
//   { name?, start, end, strand: 1 | -1, codonStart?: 0 | 1 | 2 }
// start/end are 0-based INCLUSIVE positions on the + strand; end < start means a
// circular feature that crosses the origin. codonStart is the number of extra
// bases to skip at the coding 5' end before the first codon. The genetic code
// and base helpers are reused from the analysis layer (no re-implementation).

import {
  normalizeSeq,
  reverseComplement,
  STANDARD_CODON_TABLE,
} from "../analysis/codonTable.js";

const aaOf = (codon) => STANDARD_CODON_TABLE[normalizeSeq(codon)] ?? "X";
const compBase = (base) => reverseComplement(normalizeSeq(base)) || "N";

// 0-based + strand reference positions covered by the CDS, in + 5'->3' order.
const spanPositions = (start, end, len, circular) => {
  const idx = [];
  if (end >= start) {
    for (let i = start; i <= end; i += 1) idx.push(i);
  } else if (circular) {
    for (let i = start; i < len; i += 1) idx.push(i);
    for (let i = 0; i <= end; i += 1) idx.push(i);
  }
  return idx;
};

/**
 * Consequence of one variant against one CDS. Returns `region: "noncoding"`
 * when the variant falls outside this CDS.
 */
export const variantConsequence = (
  reference,
  cds,
  variant,
  { circular = true } = {},
) => {
  const ref = normalizeSeq(reference);
  const span = spanPositions(cds.start, cds.end, ref.length, circular);
  const feature = cds.name ?? null;
  const inSpan = span.indexOf(variant.refPos);
  if (inSpan < 0)
    return { region: "noncoding", consequence: "noncoding", feature };

  const strand = cds.strand === -1 ? -1 : 1;
  const codonStart = cds.codonStart ?? 0;
  // Reference positions in TRANSLATION 5'->3' order.
  const codingSpan = strand === 1 ? span : [...span].reverse();
  const codingBaseAt = (i) => {
    const base = ref[codingSpan[i]] ?? "N";
    return strand === 1 ? base : compBase(base);
  };
  const codingIndex = codingSpan.indexOf(variant.refPos);
  const t = codingIndex - codonStart;
  if (t < 0) return { region: "cds", consequence: "utr5", feature };

  const residue = Math.floor(t / 3) + 1;

  if (variant.type === "insertion" || variant.type === "deletion") {
    const n = (variant.bases ?? "").length;
    const consequence = n > 0 && n % 3 === 0 ? "inframe_indel" : "frameshift";
    return { region: "cds", consequence, feature, residue };
  }

  // SNV: compare the single affected codon before/after.
  const codonNo = residue - 1;
  const posInCodon = t % 3;
  const codonStartIdx = codonStart + codonNo * 3;
  if (codonStartIdx + 3 > codingSpan.length) {
    return { region: "cds", consequence: "incomplete", feature, residue };
  }
  const refCodonArr = [0, 1, 2].map((k) => codingBaseAt(codonStartIdx + k));
  const refCodon = refCodonArr.join("");
  const altCodonArr = [...refCodonArr];
  altCodonArr[posInCodon] =
    strand === 1 ? normalizeSeq(variant.read) : compBase(variant.read);
  const altCodon = altCodonArr.join("");
  const refAa = aaOf(refCodon);
  const altAa = aaOf(altCodon);

  let consequence;
  if (refAa === altAa) consequence = "synonymous";
  else if (altAa === "*") consequence = "nonsense";
  else if (refAa === "*") consequence = "stop_lost";
  else if (codonNo === 0 && refAa === "M") consequence = "start_lost";
  else consequence = "missense";

  return {
    region: "cds",
    consequence,
    feature,
    residue,
    refAa,
    altAa,
    refCodon,
    altCodon,
  };
};

/**
 * Annotate each variant with the consequence from the first CDS that contains
 * it (or noncoding). Returns new variant objects with a `consequence` field;
 * never mutates the inputs.
 */
export const annotateVariantConsequences = (
  reference,
  cdsList,
  variants,
  opts = {},
) => {
  const list = Array.isArray(cdsList) ? cdsList : [];
  return (Array.isArray(variants) ? variants : []).map((variant) => {
    for (const cds of list) {
      const c = variantConsequence(reference, cds, variant, opts);
      if (c.region === "cds") return { ...variant, consequence: c };
    }
    return {
      ...variant,
      consequence: {
        region: "noncoding",
        consequence: "noncoding",
        feature: null,
      },
    };
  });
};

// Extract CDS features from a stored OVE `sequenceData` JSON string into the
// CDS interface above. Tolerates both the bio-parsers array shape and OVE's
// id-keyed object map; both use 0-based inclusive start/end and strand 1/-1
// (verified against @teselagen/bio-parsers output). GenBank /codon_start (1..3)
// becomes a 0-based codonStart offset.
export const cdsFeaturesFromSequenceData = (sequenceDataJson) => {
  let data;
  try {
    data = JSON.parse(sequenceDataJson);
  } catch {
    return [];
  }
  const raw = data?.features;
  const list = Array.isArray(raw) ? raw : Object.values(raw ?? {});
  return list
    .filter((f) => f && String(f.type).toUpperCase() === "CDS")
    .map((f) => {
      const cs = f.notes?.codon_start;
      const csVal = Array.isArray(cs) ? cs[0] : cs;
      const codonStart = Math.max(0, (parseInt(csVal, 10) || 1) - 1);
      return {
        name: f.name ?? "CDS",
        start: f.start,
        end: f.end,
        strand: f.strand === -1 ? -1 : 1,
        codonStart,
      };
    })
    .filter((c) => Number.isInteger(c.start) && Number.isInteger(c.end));
};

// Short human label, e.g. "p.K2R (missense)" / "synonymous" / "frameshift".
export const consequenceLabel = (c) => {
  if (!c || c.region !== "cds") return "";
  if (c.consequence === "missense" || c.consequence === "synonymous") {
    return `p.${c.refAa}${c.residue}${c.altAa} (${c.consequence})`;
  }
  if (c.consequence === "nonsense")
    return `p.${c.refAa}${c.residue}* (nonsense)`;
  if (c.residue) return `${c.consequence} @${c.residue}`;
  return c.consequence;
};
