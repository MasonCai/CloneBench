// Session-only bridge from the sequencing-results workspace to the editor.
//
// A result-file workflow may hold File/Blob objects and large chromatogram
// arrays that must never be smuggled into URLs, localStorage, logs, or the
// durable verification summary. The bridge retains only the already-derived
// comparison result, the exact reference used for it, and sanitized file
// metadata in memory. It is deliberately one-shot and expires quickly.

const HANDOFF_TTL_MS = 10 * 60 * 1000;
const MAX_HANDOFFS = 4;
const pending = new Map();

const makeToken = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

const requiredString = (value, name) => {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
  return value;
};

const sanitizeFiles = (files) =>
  (Array.isArray(files) ? files : [])
    .filter((file) => file && typeof file === "object")
    .map((file) => ({
      bytes:
        typeof file.bytes === "number" && Number.isFinite(file.bytes)
          ? file.bytes
          : 0,
      name:
        typeof file.name === "string" && file.name.length > 0
          ? file.name
          : "unnamed",
      role: "read",
    }));

const optionalString = (value) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

// Navigation/provenance metadata only. Durable task/file identifiers are safe
// to retain in memory; sequence bases and workstation paths are deliberately
// excluded. The editor can therefore return to the exact task without making
// the URL itself carry private evidence.
const sanitizeSource = (source) => {
  if (!source || typeof source !== "object") return null;
  const returnPath = optionalString(source.returnPath);
  if (!returnPath || !/^\/tasks(?:[/?#]|$)/.test(returnPath)) return null;
  return {
    artifactId: optionalString(source.artifactId),
    fileName: optionalString(source.fileName),
    returnPath,
    sampleId: optionalString(source.sampleId),
    sampleName: optionalString(source.sampleName),
    taskId: optionalString(source.taskId),
  };
};

const removeExpired = (now = Date.now()) => {
  for (const [token, handoff] of pending) {
    if (now - handoff.createdAt > HANDOFF_TTL_MS) pending.delete(token);
  }
};

export const stageSequencingEditorHandoff = (input) => {
  if (!input || typeof input !== "object") {
    throw new TypeError("sequencing editor handoff must be an object");
  }
  const token = makeToken();
  const handoff = {
    createdAt: Date.now(),
    inputFiles: sanitizeFiles(input.inputFiles),
    referenceChecksum: requiredString(
      input.referenceChecksum,
      "referenceChecksum",
    ),
    referenceCircular: Boolean(input.referenceCircular),
    referenceSequence: requiredString(
      input.referenceSequence,
      "referenceSequence",
    ),
    result: input.result,
    sequenceId: requiredString(input.sequenceId, "sequenceId"),
    sequenceVersion: input.sequenceVersion,
    source: sanitizeSource(input.source),
  };
  if (
    !Number.isInteger(handoff.sequenceVersion) ||
    handoff.sequenceVersion < 1
  ) {
    throw new TypeError("sequenceVersion must be a positive integer");
  }
  if (!handoff.result || typeof handoff.result !== "object") {
    throw new TypeError("result must be an object");
  }

  removeExpired(handoff.createdAt);
  pending.set(token, handoff);
  while (pending.size > MAX_HANDOFFS) {
    pending.delete(pending.keys().next().value);
  }
  return token;
};

// Reduce an analysis-level result to exactly one already-aligned sequence for
// OVE. This does not re-call variants or invent a consensus: it preserves the
// deterministic alignment for the selected read and recomputes only the
// aggregate counters that now describe that one projection.
export const singleReadResultForEditor = (result, readIndex) => {
  if (!result || typeof result !== "object" || !Array.isArray(result.reads)) {
    throw new TypeError("result must contain reads");
  }
  if (
    !Number.isInteger(readIndex) ||
    readIndex < 0 ||
    readIndex >= result.reads.length
  ) {
    throw new RangeError("readIndex is out of range");
  }
  const read = result.reads[readIndex];
  if (read?.aligned !== true) {
    throw new TypeError("only an aligned sequence can be opened in the editor");
  }
  const referenceLength = Number(result.evidence?.referenceLength);
  if (!Number.isInteger(referenceLength) || referenceLength <= 0) {
    throw new TypeError("result must contain a positive reference length");
  }
  const rawSpan = Number(read.refEnd) - Number(read.refStart);
  const coveredBases = Number.isFinite(rawSpan)
    ? Math.min(referenceLength, Math.max(0, rawSpan))
    : 0;
  const variants = (Array.isArray(read.variants) ? read.variants : []).map(
    (variant) => ({ ...variant, readId: read.id }),
  );
  const coverage = coveredBases / referenceLength;
  const verdict =
    variants.length > 0
      ? "FAIL"
      : coverage === 1
        ? "PASS"
        : "PASS_WITH_WARNINGS";
  const sourceInspect = Array.isArray(result.importReport?.reads)
    ? result.importReport.reads[readIndex]
    : null;
  const inspect = sourceInspect
    ? { ...sourceInspect }
    : {
        blockingErrors: [],
        formatWarnings: [],
        id: read.id,
        lossy: false,
        ok: true,
        severity: "info",
      };

  return {
    ...result,
    evidence: {
      ...result.evidence,
      alignedReads: 1,
      coverage,
      totalReads: 1,
      unalignedReads: [],
      variantCount: variants.length,
      variantsByType: {
        deletion: variants.filter((variant) => variant.type === "deletion")
          .length,
        insertion: variants.filter((variant) => variant.type === "insertion")
          .length,
        snv: variants.filter((variant) => variant.type === "snv").length,
      },
    },
    importReport: {
      ...result.importReport,
      anyLossy: inspect.lossy === true,
      blocked: false,
      reads: [inspect],
    },
    reads: [read],
    variants,
    verdict,
  };
};

export const peekSequencingEditorHandoff = (token, sequenceId) => {
  removeExpired();
  const handoff = pending.get(token) ?? null;
  if (!handoff || handoff.sequenceId !== sequenceId) return null;
  return handoff;
};

export const consumeSequencingEditorHandoff = (token, sequenceId) => {
  const handoff = peekSequencingEditorHandoff(token, sequenceId);
  if (!handoff) return null;
  pending.delete(token);
  return handoff;
};

export const clearSequencingEditorHandoffs = () => pending.clear();
