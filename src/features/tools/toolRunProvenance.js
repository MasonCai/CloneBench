const INPUT_SCOPES = new Set([
  "feature",
  "manual",
  "selection",
  "whole_sequence",
]);

const normalizeParameterValue = (value) => {
  if (typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => normalizeParameterValue(item))
      .filter((item) => item !== undefined)
      .join(", ");
  }
  return undefined;
};

const normalizeParameters = (parameters) =>
  Object.freeze(
    Object.fromEntries(
      Object.entries(parameters ?? {}).flatMap(([key, value]) => {
        const name = String(key).trim();
        const normalized = normalizeParameterValue(value);
        return name && normalized !== undefined ? [[name, normalized]] : [];
      }),
    ),
  );

const normalizeRange = (range) => {
  if (!Number.isInteger(range?.start) || !Number.isInteger(range?.end)) {
    return null;
  }
  return Object.freeze({ end: range.end, start: range.start });
};

const normalizeFeature = (feature) => {
  if (!feature) return null;
  const id = String(feature.id ?? "").trim();
  const name = String(feature.name ?? "").trim();
  const type = String(feature.type ?? "").trim();
  if (!id && !name && !type) return null;
  return Object.freeze({
    id: id || undefined,
    name: name || undefined,
    type: type || undefined,
  });
};

/**
 * Creates a sequence-free snapshot of how a deterministic tool result was
 * produced. The source sequence itself stays out of the artifact; the existing
 * DocumentContext checksum binds the result to exact bases.
 *
 * @param {{
 *   createdAt?: string,
 *   documentName?: string,
 *   documentVersion?: number,
 *   feature?: {id?: string, name?: string, type?: string} | null,
 *   frame?: number,
 *   inputLength: number,
 *   inputRange?: {start: number, end: number} | null,
 *   inputScope: string,
 *   parameters?: Record<string, unknown>,
 *   strand?: number,
 *   toolId: string
 * }} options
 */
export const createToolRunProvenance = ({
  createdAt = new Date().toISOString(),
  documentName,
  documentVersion,
  feature,
  frame,
  inputLength,
  inputRange,
  inputScope,
  parameters,
  strand,
  toolId,
}) => {
  const id = String(toolId ?? "").trim();
  if (!id) throw new TypeError("toolId is required");
  if (!INPUT_SCOPES.has(inputScope)) {
    throw new TypeError("inputScope is invalid");
  }
  if (!Number.isInteger(inputLength) || inputLength < 0) {
    throw new TypeError("inputLength must be a non-negative integer");
  }
  const timestamp = new Date(createdAt);
  if (Number.isNaN(timestamp.getTime())) {
    throw new TypeError("createdAt must be a valid date");
  }
  const normalizedFrame = [0, 1, 2].includes(frame) ? frame : null;
  const normalizedStrand = strand === -1 || strand === 1 ? strand : null;
  const version = Number(documentVersion);
  return Object.freeze({
    createdAt: timestamp.toISOString(),
    documentName: String(documentName ?? "").trim() || undefined,
    documentVersion:
      Number.isInteger(version) && version >= 0 ? version : undefined,
    feature: normalizeFeature(feature),
    frame: normalizedFrame,
    inputLength,
    inputRange: normalizeRange(inputRange),
    inputScope,
    parameters: normalizeParameters(parameters),
    schemaVersion: 1,
    strand: normalizedStrand,
    toolId: id,
  });
};

export const isToolRunProvenance = (value) =>
  Boolean(
    value &&
      value.schemaVersion === 1 &&
      typeof value.toolId === "string" &&
      value.toolId.length > 0 &&
      INPUT_SCOPES.has(value.inputScope) &&
      Number.isInteger(value.inputLength) &&
      value.inputLength >= 0 &&
      typeof value.createdAt === "string" &&
      !Number.isNaN(new Date(value.createdAt).getTime()) &&
      value.parameters &&
      typeof value.parameters === "object" &&
      !Array.isArray(value.parameters),
  );
