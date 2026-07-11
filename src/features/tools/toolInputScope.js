// Deterministic input-scope helpers shared by editor tool surfaces.
// Coordinates are 0-based inclusive, matching OVE selection layers. The helper
// never guesses invalid ranges and explicitly supports circular origin crossing.

import { reverseComplement } from "../analysis/codonTable.js";

export const INPUT_SCOPES = Object.freeze([
  "whole_sequence",
  "selection",
  "feature",
  "manual",
]);

/**
 * @param {string} sequence
 * @param {{start?: number, end?: number, circular?: boolean}} options
 * @returns {{ok: false, reason: string} | {ok: true, circular: boolean, crossesOrigin: boolean, end: number, length: number, sequence: string, start: number}}
 */
export const extractSelectionSequence = (
  sequence,
  { start, end, circular = false } = {},
) => {
  const source = typeof sequence === "string" ? sequence : "";
  if (!source) return { ok: false, reason: "empty-sequence" };
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    return { ok: false, reason: "invalid-coordinates" };
  }
  if (start < 0 || end < 0 || start >= source.length || end >= source.length) {
    return { ok: false, reason: "out-of-range" };
  }
  if (start > end && !circular) {
    return { ok: false, reason: "reversed-linear-range" };
  }
  const crossesOrigin = start > end;
  const selected = crossesOrigin
    ? source.slice(start) + source.slice(0, end + 1)
    : source.slice(start, end + 1);
  return {
    circular: Boolean(circular),
    crossesOrigin,
    end,
    length: selected.length,
    ok: true,
    sequence: selected,
    start,
  };
};

const asFeatureList = (features) =>
  Array.isArray(features) ? features : Object.values(features ?? {});

const normalizeStrand = (feature) =>
  feature?.strand === -1 || feature?.forward === false ? -1 : 1;

const normalizeCodonStart = (feature) => {
  if (
    Number.isInteger(feature?.codonStart) &&
    feature.codonStart >= 0 &&
    feature.codonStart <= 2
  ) {
    return feature.codonStart;
  }
  const raw = feature?.notes?.codon_start;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number.parseInt(value, 10);
  return parsed >= 1 && parsed <= 3 ? parsed - 1 : 0;
};

const sameOptionalValue = (left, right) =>
  left === undefined || left === null || String(left) === String(right ?? "");

/**
 * Resolves the feature represented by the current OVE selection. OVE map
 * clicks preserve annotation metadata, while side-panel jumps only preserve
 * coordinates. Ambiguous coordinate-only matches return null rather than
 * guessing which overlapping feature the user meant.
 *
 * @param {unknown[] | Record<string, unknown>} features
 * @param {{start?: number, end?: number, id?: unknown, name?: unknown, type?: unknown, strand?: unknown} | null | undefined} selection
 * @returns {Record<string, unknown> | null}
 */
export const resolveSelectedFeature = (features, selection) => {
  if (
    !Number.isInteger(selection?.start) ||
    !Number.isInteger(selection?.end)
  ) {
    return null;
  }
  const candidates = asFeatureList(features).filter(
    (feature) =>
      feature &&
      Number(feature.start) === selection.start &&
      Number(feature.end) === selection.end,
  );
  if (candidates.length === 0) return null;

  const metadataMatch = candidates.filter(
    (feature) =>
      sameOptionalValue(selection.id, feature.id) &&
      sameOptionalValue(selection.name, feature.name) &&
      sameOptionalValue(selection.type, feature.type) &&
      (selection.strand === undefined ||
        Number(selection.strand) === normalizeStrand(feature)),
  );
  if (metadataMatch.length === 1) return metadataMatch[0];
  if (candidates.length === 1) return candidates[0];
  return null;
};

/**
 * Extracts a feature in biological 5'-to-3' orientation. Minus-strand feature
 * sequence is reverse-complemented after circular range extraction. codonStart
 * is a zero-based offset derived from OVE `codonStart` or GenBank codon_start.
 *
 * @param {string} sequence
 * @param {Record<string, unknown>} feature
 * @param {{circular?: boolean}} options
 * @returns {{ok: false, reason: string} | {ok: true, circular: boolean, codonStart: number, crossesOrigin: boolean, end: number, id: unknown, length: number, name: string, sequence: string, start: number, strand: 1|-1, type: string}}
 */
export const extractFeatureSequence = (
  sequence,
  feature,
  { circular = false } = {},
) => {
  if (!feature || typeof feature !== "object") {
    return { ok: false, reason: "invalid-feature" };
  }
  const extracted = extractSelectionSequence(sequence, {
    circular,
    end: feature.end,
    start: feature.start,
  });
  if (!extracted.ok) return extracted;

  const strand = normalizeStrand(feature);
  const type = String(feature.type || "misc_feature");
  return {
    ...extracted,
    codonStart: normalizeCodonStart(feature),
    id: feature.id ?? null,
    name: String(feature.name || type),
    sequence:
      strand === -1
        ? reverseComplement(extracted.sequence)
        : extracted.sequence,
    strand,
    type,
  };
};

/**
 * @param {{allowedInputScopes?: string[], availableScopes?: Record<string, boolean>, defaultInputScope?: string}} options
 * @returns {string}
 */
export const chooseAvailableInputScope = ({
  allowedInputScopes = ["manual"],
  availableScopes = {},
  defaultInputScope,
} = {}) => {
  const allowed = allowedInputScopes.filter((scope) =>
    INPUT_SCOPES.includes(scope),
  );
  const preferred = allowed.includes(defaultInputScope)
    ? defaultInputScope
    : allowed[0];
  if (preferred && availableScopes[preferred] !== false) return preferred;
  return allowed.find((scope) => availableScopes[scope] !== false) ?? "manual";
};
