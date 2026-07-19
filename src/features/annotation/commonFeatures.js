export const COMMON_FEATURES_DATA_SOURCE = Object.freeze({
  id: "common-features-v0.1",
  lastChecked: "2026-06-23",
  policy:
    "Project-authored seed list of short, factual oligo motifs. No pLannotate, SnapGene private feature database, REBASE data, or third-party feature table was copied.",
  sources: [
    {
      id: "addgene-sequencing-primers",
      title: "Addgene Sequencing Primers reference",
      url: "https://www.addgene.org/mol-bio-reference/sequencing-primers/",
    },
    {
      id: "genelink-t7-t3-sp6-primer-sheet",
      title: "Gene Link T7, T3 & SP6 sequencing primer sheet",
      url: "https://www.genelink.com/Literature/ps/T7_T3_seq_primer_COA_V3.1.pdf",
    },
    {
      id: "promega-t7-primer-design-note",
      title: "Promega T7 primer design note",
      url: "https://www.promega.com/resources/pubhub/enotes/important-design-features-of-primers-used-to-generate-dna-template-for-tnt-systems/",
    },
  ],
});

export const COMMON_FEATURES = Object.freeze([
  {
    id: "t7-promoter",
    name: "T7 promoter",
    sequence: "TAATACGACTCACTATAGGG",
    type: "promoter",
    sourceIds: [
      "addgene-sequencing-primers",
      "genelink-t7-t3-sp6-primer-sheet",
      "promega-t7-primer-design-note",
    ],
  },
  {
    id: "t3-promoter",
    name: "T3 promoter",
    sequence: "AATTAACCCTCACTAAAGGG",
    type: "promoter",
    sourceIds: ["genelink-t7-t3-sp6-primer-sheet"],
  },
  {
    id: "sp6-promoter",
    name: "SP6 promoter",
    sequence: "ATTTAGGTGACACTATAG",
    type: "promoter",
    sourceIds: [
      "addgene-sequencing-primers",
      "genelink-t7-t3-sp6-primer-sheet",
    ],
  },
  {
    id: "m13-forward-21",
    name: "M13 Forward (-21) primer site",
    sequence: "TGTAAAACGACGGCCAGT",
    type: "primer_bind",
    sourceIds: ["addgene-sequencing-primers"],
  },
  {
    id: "m13-reverse",
    name: "M13 Reverse primer site",
    sequence: "CAGGAAACAGCTATGAC",
    type: "primer_bind",
    sourceIds: ["addgene-sequencing-primers"],
  },
  {
    id: "t7-terminator",
    name: "T7 terminator",
    sequence: "GCTAGTTATTGCTCAGCGGT",
    type: "terminator",
    sourceIds: ["genelink-t7-t3-sp6-primer-sheet"],
  },
]);

const COMPLEMENT = Object.freeze({
  A: "T",
  C: "G",
  G: "C",
  T: "A",
  U: "A",
  N: "N",
});

const normalizeDnaSequence = (sequence) =>
  String(sequence || "")
    .toUpperCase()
    .replace(/[^ACGTUN]/g, "");

const mod = (value, length) => ((value % length) + length) % length;
const normalizeFeatureStrand = (feature = {}) =>
  feature.strand ?? (feature.forward === false ? -1 : 1);

const featureKey = ({ end, name, start, strand, type }) =>
  [
    Number(start),
    Number(end),
    normalizeFeatureStrand({ strand }),
    String(type || "misc_feature").toLowerCase(),
    String(name || "")
      .trim()
      .toLowerCase(),
  ].join("|");

const existingFeatureKeys = (features) => {
  const list = Array.isArray(features)
    ? features
    : Object.values(features ?? {});
  return new Set(
    list
      .filter(
        (feature) =>
          Number.isFinite(feature?.start) && Number.isFinite(feature?.end),
      )
      .map((feature) =>
        featureKey({
          end: feature.end,
          name: feature.name,
          start: feature.start,
          strand: normalizeFeatureStrand(feature),
          type: feature.type,
        }),
      ),
  );
};

const findTargetRanges = ({ circular, sequence, target }) => {
  const seqLen = sequence.length;
  if (!seqLen || !target || target.length > seqLen) return [];

  const haystack = circular
    ? sequence + sequence.slice(0, Math.max(0, target.length - 1))
    : sequence;
  const ranges = [];
  let fromIndex = 0;

  while (fromIndex < haystack.length) {
    const start = haystack.indexOf(target, fromIndex);
    if (start === -1 || start >= seqLen) break;
    const endUnwrapped = start + target.length - 1;
    if (!circular && endUnwrapped >= seqLen) break;
    ranges.push({
      end: mod(endUnwrapped, seqLen),
      endUnwrapped,
      start,
    });
    fromIndex = start + 1;
  }

  return ranges;
};

export const reverseComplementDnaSequence = (sequence) =>
  normalizeDnaSequence(sequence)
    .split("")
    .reverse()
    .map((base) => COMPLEMENT[base] || "N")
    .join("");

export const findCommonFeatureMatches = (
  sequenceData = {},
  features = COMMON_FEATURES,
) => {
  const sequence = normalizeDnaSequence(sequenceData.sequence);
  const seqLen = sequence.length;
  if (!seqLen) return [];

  const circular = Boolean(sequenceData.circular);
  const reverseComplement = reverseComplementDnaSequence(sequence);
  const matches = [];

  for (const feature of features) {
    const target = normalizeDnaSequence(feature.sequence);
    for (const range of findTargetRanges({ circular, sequence, target })) {
      matches.push({
        end: range.end,
        featureId: feature.id,
        name: feature.name,
        sourceIds: feature.sourceIds,
        start: range.start,
        strand: 1,
        type: feature.type,
      });
    }

    for (const range of findTargetRanges({
      circular,
      sequence: reverseComplement,
      target,
    })) {
      matches.push({
        end: mod(seqLen - 1 - range.start, seqLen),
        featureId: feature.id,
        name: feature.name,
        sourceIds: feature.sourceIds,
        start: mod(seqLen - 1 - range.endUnwrapped, seqLen),
        strand: -1,
        type: feature.type,
      });
    }
  }

  return matches.sort(
    (a, b) =>
      a.start - b.start || a.end - b.end || a.name.localeCompare(b.name),
  );
};

export const buildCommonFeatureAnnotations = (sequenceData = {}) =>
  buildCommonFeatureAnnotationsWithOptions(sequenceData);

export const buildCommonFeatureAnnotationsWithOptions = (
  sequenceData = {},
  { skipExisting = false } = {},
) => {
  const existing = skipExisting
    ? existingFeatureKeys(sequenceData.features)
    : new Set();
  return findCommonFeatureMatches(sequenceData)
    .filter(
      (match) =>
        !skipExisting ||
        !existing.has(
          featureKey({
            end: match.end,
            name: match.name,
            start: match.start,
            strand: match.strand,
            type: match.type,
          }),
        ),
    )
    .map((match) => {
      const feature = COMMON_FEATURES.find(({ id }) => id === match.featureId);
      return {
        description: `${COMMON_FEATURES_DATA_SOURCE.id}; ${match.sourceIds.join(
          ", ",
        )}`,
        end: match.end,
        featureId: match.featureId,
        forward: match.strand !== -1,
        matchType: "dna",
        name: match.name,
        sequence: feature?.sequence || "",
        sourceFeatureId: match.featureId,
        start: match.start,
        strand: match.strand,
        type: match.type,
      };
    });
};

export const getCommonFeatureAutoAnnotateList = (
  props = {},
  { title = "ibioflow common features" } = {},
) => {
  if (props.annotationType && props.annotationType !== "feature") {
    return undefined;
  }

  return {
    list: COMMON_FEATURES.map((feature) => ({
      description: `${COMMON_FEATURES_DATA_SOURCE.id}; ${feature.sourceIds.join(
        ", ",
      )}`,
      isRegex: false,
      matchType: "dna",
      name: feature.name,
      sequence: feature.sequence,
      type: feature.type,
    })),
    matchAnnotations: ({ sequenceData } = {}) =>
      buildCommonFeatureAnnotationsWithOptions(sequenceData, {
        skipExisting: true,
      }),
    title,
  };
};
