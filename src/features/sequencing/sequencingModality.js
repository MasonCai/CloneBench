// Deterministic sequencing-modality contract for Data / Tasks UI consumers.
//
// This module inspects metadata only. It never opens a sequencing file, infers
// biology from sequence content, binds a reference, or silently confirms a
// platform. FASTQ alone is deliberately ambiguous: short-read vs long-read is
// suggested only when a filename convention provides evidence, and callers
// must keep that suggestion editable.

export const SEQUENCING_METHOD = Object.freeze({
  LONG_READ: "long_read",
  SANGER: "sanger",
  SHORT_READ: "short_read",
  UNKNOWN: "unknown",
});

export const OBSERVATION_KIND = Object.freeze({
  CONSENSUS: "consensus_sequence",
  MIXED: "mixed",
  PAIRED_READS: "paired_read_set",
  READS: "read_set",
  REFERENCE: "reference",
  TRACE: "trace",
  UNKNOWN: "unknown",
});

export const MODALITY_CONFIDENCE = Object.freeze({
  HIGH: "high",
  MEDIUM: "medium",
  NONE: "none",
});

export const ANALYSIS_AVAILABILITY = Object.freeze({
  BLOCKED: "blocked",
  PLANNED: "planned",
  READY: "ready",
});

const SANGER_EXTENSIONS = new Set(["ab", "ab1", "abif"]);
const FASTQ_EXTENSIONS = new Set(["fastq", "fq"]);
const CONSENSUS_EXTENSIONS = new Set([
  "fa",
  "fas",
  "fasta",
  "fna",
  "gb",
  "gbk",
  "genbank",
  "seq",
  "txt",
]);

const SHORT_READ_MARKERS = new Set([
  "illumina",
  "miseq",
  "nextseq",
  "novaseq",
  "r1",
  "r2",
]);

const LONG_READ_MARKERS = new Set([
  "ccs",
  "gridion",
  "hifi",
  "minion",
  "nanopore",
  "ont",
  "pacbio",
  "promethion",
  "revio",
  "sequel",
]);

const confidenceRank = Object.freeze({
  [MODALITY_CONFIDENCE.NONE]: 0,
  [MODALITY_CONFIDENCE.MEDIUM]: 1,
  [MODALITY_CONFIDENCE.HIGH]: 2,
});

const unique = (items) => [...new Set(items)];

const fileParts = (name) => {
  const raw = typeof name === "string" ? name.trim() : "";
  const uncompressed = raw.replace(/\.(?:gz|bgz)$/i, "");
  const extensionMatch = uncompressed.match(/\.([^.]+)$/);
  const baseName = extensionMatch
    ? uncompressed.slice(0, -extensionMatch[0].length)
    : uncompressed;
  return {
    extension: extensionMatch ? extensionMatch[1].toLowerCase() : "",
    raw,
    tokens: baseName
      .split(/[\s._-]+/)
      .map((token) => token.toLowerCase())
      .filter(Boolean),
  };
};

const markersIn = (tokens, markers) =>
  unique(tokens.filter((token) => markers.has(token)));

const unknownInspection = (name, reasons, conflicts = []) => ({
  confidence: MODALITY_CONFIDENCE.NONE,
  conflicts,
  mate: null,
  method: SEQUENCING_METHOD.UNKNOWN,
  name,
  observationKind: OBSERVATION_KIND.UNKNOWN,
  reasons,
});

export const inspectSequencingAsset = (asset) => {
  const { extension, raw, tokens } = fileParts(asset?.name);
  if (!raw) return unknownInspection("", ["missing_file_name"]);
  if (asset?.role === "reference") {
    return {
      confidence: MODALITY_CONFIDENCE.HIGH,
      conflicts: [],
      mate: null,
      method: SEQUENCING_METHOD.UNKNOWN,
      name: raw,
      observationKind: OBSERVATION_KIND.REFERENCE,
      reasons: ["explicit_reference_role"],
    };
  }
  if (!extension) {
    return unknownInspection(raw, ["missing_file_extension"]);
  }

  if (SANGER_EXTENSIONS.has(extension)) {
    return {
      confidence: MODALITY_CONFIDENCE.HIGH,
      conflicts: [],
      mate: null,
      method: SEQUENCING_METHOD.SANGER,
      name: raw,
      observationKind: OBSERVATION_KIND.TRACE,
      reasons: ["sanger_trace_extension"],
    };
  }

  const shortMarkers = markersIn(tokens, SHORT_READ_MARKERS);
  const longMarkers = markersIn(tokens, LONG_READ_MARKERS);
  if (shortMarkers.length > 0 && longMarkers.length > 0) {
    return unknownInspection(
      raw,
      ["conflicting_platform_markers"],
      ["conflicting_platform_markers"],
    );
  }

  if (FASTQ_EXTENSIONS.has(extension)) {
    const mate = shortMarkers.includes("r1")
      ? 1
      : shortMarkers.includes("r2")
        ? 2
        : null;
    if (longMarkers.length > 0) {
      return {
        confidence: MODALITY_CONFIDENCE.MEDIUM,
        conflicts: [],
        mate: null,
        method: SEQUENCING_METHOD.LONG_READ,
        name: raw,
        observationKind: OBSERVATION_KIND.READS,
        reasons: ["fastq_extension", "long_read_filename_marker"],
      };
    }
    if (shortMarkers.length > 0) {
      return {
        confidence: MODALITY_CONFIDENCE.MEDIUM,
        conflicts: [],
        mate,
        method: SEQUENCING_METHOD.SHORT_READ,
        name: raw,
        observationKind: OBSERVATION_KIND.READS,
        reasons: ["fastq_extension", "short_read_filename_marker"],
      };
    }
    return {
      confidence: MODALITY_CONFIDENCE.NONE,
      conflicts: [],
      mate: null,
      method: SEQUENCING_METHOD.UNKNOWN,
      name: raw,
      observationKind: OBSERVATION_KIND.READS,
      reasons: ["fastq_method_ambiguous"],
    };
  }

  if (CONSENSUS_EXTENSIONS.has(extension)) {
    const method =
      longMarkers.length > 0
        ? SEQUENCING_METHOD.LONG_READ
        : shortMarkers.length > 0
          ? SEQUENCING_METHOD.SHORT_READ
          : SEQUENCING_METHOD.UNKNOWN;
    return {
      confidence:
        method === SEQUENCING_METHOD.UNKNOWN
          ? MODALITY_CONFIDENCE.NONE
          : MODALITY_CONFIDENCE.MEDIUM,
      conflicts: [],
      mate: null,
      method,
      name: raw,
      observationKind: OBSERVATION_KIND.CONSENSUS,
      reasons: [
        "consensus_sequence_extension",
        ...(method === SEQUENCING_METHOD.UNKNOWN
          ? ["consensus_method_ambiguous"]
          : ["platform_marker_in_filename"]),
      ],
    };
  }

  return unknownInspection(raw, ["unsupported_file_extension"]);
};

const aggregateObservationKind = (observations) => {
  const kinds = unique(observations.map((asset) => asset.observationKind));
  if (kinds.length === 0) return OBSERVATION_KIND.UNKNOWN;
  if (kinds.length > 1) return OBSERVATION_KIND.MIXED;
  if (kinds[0] !== OBSERVATION_KIND.READS) return kinds[0];
  const mates = new Set(
    observations.map((asset) => asset.mate).filter(Boolean),
  );
  return mates.has(1) && mates.has(2)
    ? OBSERVATION_KIND.PAIRED_READS
    : OBSERVATION_KIND.READS;
};

export const suggestSequencingModality = (input) => {
  const assets = (Array.isArray(input) ? input : []).map(
    inspectSequencingAsset,
  );
  const observations = assets.filter(
    (asset) => asset.observationKind !== OBSERVATION_KIND.REFERENCE,
  );
  const knownMethods = observations
    .map((asset) => asset.method)
    .filter((method) => method !== SEQUENCING_METHOD.UNKNOWN);
  const methods = unique(knownMethods);
  const conflicts = unique(assets.flatMap((asset) => asset.conflicts));
  if (methods.length > 1) conflicts.push("mixed_sequencing_methods");

  const suggestedMethod =
    methods.length === 1 ? methods[0] : SEQUENCING_METHOD.UNKNOWN;
  const knownConfidences = observations
    .filter((asset) => asset.method !== SEQUENCING_METHOD.UNKNOWN)
    .map((asset) => asset.confidence);
  const confidence =
    suggestedMethod === SEQUENCING_METHOD.UNKNOWN ||
    knownConfidences.length === 0
      ? MODALITY_CONFIDENCE.NONE
      : knownConfidences.reduce((lowest, candidate) =>
          confidenceRank[candidate] < confidenceRank[lowest]
            ? candidate
            : lowest,
        );
  const unresolvedAssets = observations.filter(
    (asset) => asset.method === SEQUENCING_METHOD.UNKNOWN,
  );

  return {
    assets,
    confidence,
    conflicts: unique(conflicts),
    observationKind: aggregateObservationKind(observations),
    reasons: unique(assets.flatMap((asset) => asset.reasons)),
    requiresReview:
      suggestedMethod === SEQUENCING_METHOD.UNKNOWN ||
      conflicts.length > 0 ||
      unresolvedAssets.length > 0 ||
      confidence !== MODALITY_CONFIDENCE.HIGH,
    schemaVersion: 1,
    suggestedMethod,
  };
};

export const resolveSequencingMethod = (suggestion, manualMethod = null) => {
  const allowed = Object.values(SEQUENCING_METHOD);
  if (
    manualMethod !== null &&
    (!allowed.includes(manualMethod) ||
      manualMethod === SEQUENCING_METHOD.UNKNOWN)
  ) {
    throw new TypeError(
      "manual sequencing method must be sanger, short_read, or long_read",
    );
  }
  if (manualMethod) {
    return { confirmed: true, method: manualMethod, source: "manual" };
  }
  return {
    confirmed: false,
    method: suggestion?.suggestedMethod ?? SEQUENCING_METHOD.UNKNOWN,
    source: "suggested",
  };
};

/**
 * @param {{
 *   hasReference?: boolean,
 *   method?: string | null,
 *   modality?: {
 *     observationKind?: string,
 *     suggestedMethod?: string,
 *   } | null,
 * }} [input]
 */
export const selectSequencingAnalysisProfile = ({
  hasReference = false,
  method: selectedMethod = null,
  modality,
} = {}) => {
  const kind = modality?.observationKind ?? OBSERVATION_KIND.UNKNOWN;
  const method =
    selectedMethod ?? modality?.suggestedMethod ?? SEQUENCING_METHOD.UNKNOWN;

  if (kind === OBSERVATION_KIND.TRACE) {
    if (method !== SEQUENCING_METHOD.SANGER) {
      return {
        availability: ANALYSIS_AVAILABILITY.BLOCKED,
        profileId: null,
        reasons: ["method_observation_incompatible"],
      };
    }
    return hasReference
      ? {
          availability: ANALYSIS_AVAILABILITY.READY,
          profileId: "sanger_reference_compare",
          reasons: [],
        }
      : {
          availability: ANALYSIS_AVAILABILITY.BLOCKED,
          profileId: "sanger_reference_compare",
          reasons: ["reference_required"],
        };
  }
  if (kind === OBSERVATION_KIND.CONSENSUS) {
    return hasReference
      ? {
          availability: ANALYSIS_AVAILABILITY.READY,
          profileId: "consensus_reference_compare",
          reasons: [],
        }
      : {
          availability: ANALYSIS_AVAILABILITY.BLOCKED,
          profileId: "consensus_reference_compare",
          reasons: ["reference_required_for_current_engine"],
        };
  }
  if (
    kind === OBSERVATION_KIND.READS ||
    kind === OBSERVATION_KIND.PAIRED_READS
  ) {
    if (method === SEQUENCING_METHOD.UNKNOWN) {
      return {
        availability: ANALYSIS_AVAILABILITY.BLOCKED,
        profileId: null,
        reasons: ["sequencing_method_required"],
      };
    }
    if (method === SEQUENCING_METHOD.SANGER) {
      return {
        availability: ANALYSIS_AVAILABILITY.BLOCKED,
        profileId: null,
        reasons: ["method_observation_incompatible"],
      };
    }
    return {
      availability: ANALYSIS_AVAILABILITY.PLANNED,
      profileId:
        method === SEQUENCING_METHOD.LONG_READ
          ? hasReference
            ? "long_read_reference_compare"
            : "long_read_de_novo"
          : "short_read_reference_compare",
      reasons: ["raw_read_analysis_not_implemented"],
    };
  }
  return {
    availability: ANALYSIS_AVAILABILITY.BLOCKED,
    profileId: null,
    reasons: ["sequencing_modality_unresolved"],
  };
};
