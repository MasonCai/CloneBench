import {
  canonicalSequence,
  sequenceChecksum,
} from "../tools/resultArtifactContext.js";

const ROLES = new Set(["vector", "insert", "part", "template"]);
const SOURCE_KINDS = new Set(["library", "draft", "manual"]);

export const createCloneInputSource = ({
  circular = false,
  documentId = null,
  documentName = "Manual input",
  documentVersion = null,
  end,
  role,
  sequence,
  sourceKind = "manual",
  start = 0,
} = {}) => {
  const normalized = canonicalSequence(sequence);
  if (!ROLES.has(role)) throw new TypeError("unsupported clone input role");
  if (!normalized) throw new TypeError("clone input sequence is required");
  if (!SOURCE_KINDS.has(sourceKind)) {
    throw new TypeError("unsupported clone input source kind");
  }
  const resolvedEnd = end ?? normalized.length - 1;
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(resolvedEnd) ||
    start < 0 ||
    start >= normalized.length ||
    resolvedEnd < 0 ||
    resolvedEnd >= normalized.length
  ) {
    throw new RangeError("clone input coordinates are outside the source");
  }
  return Object.freeze({
    circular: Boolean(circular),
    documentId:
      typeof documentId === "string" && documentId.trim()
        ? documentId.trim()
        : null,
    documentName: String(documentName || "Manual input"),
    documentVersion:
      Number.isInteger(documentVersion) && documentVersion > 0
        ? documentVersion
        : null,
    end: resolvedEnd,
    length: normalized.length,
    role,
    sequence: normalized,
    checksum: sequenceChecksum(normalized),
    sourceKind,
    start,
    wrapsOrigin: Boolean(circular && resolvedEnd < start),
  });
};

export const cloneInputDescriptor = (source) => {
  if (!source?.checksum || !ROLES.has(source.role)) {
    throw new TypeError("valid clone input source is required");
  }
  return Object.freeze({
    checksum: source.checksum,
    circular: source.circular,
    documentId: source.documentId,
    documentName: source.documentName,
    documentVersion: source.documentVersion,
    end: source.end,
    length: source.length,
    role: source.role,
    sourceKind: source.sourceKind,
    start: source.start,
    wrapsOrigin: source.wrapsOrigin,
  });
};

export const buildConstructionHistory = ({
  assumptions = [],
  enzymes = [],
  junctions = [],
  method,
  primers = [],
  sources = [],
  steps = [],
  warnings = [],
} = {}) => {
  if (typeof method !== "string" || !method.trim()) {
    throw new TypeError("construction method is required");
  }
  return Object.freeze({
    assumptions: Object.freeze([...assumptions]),
    createdAt: new Date().toISOString(),
    enzymes: Object.freeze([...enzymes]),
    junctions: Object.freeze(
      junctions.map((item) => Object.freeze({ ...item })),
    ),
    method: method.trim(),
    primers: Object.freeze(primers.map((item) => Object.freeze({ ...item }))),
    schemaVersion: 1,
    sources: Object.freeze(sources.map(cloneInputDescriptor)),
    steps: Object.freeze(steps.map((item) => Object.freeze({ ...item }))),
    warnings: Object.freeze([...warnings]),
  });
};
