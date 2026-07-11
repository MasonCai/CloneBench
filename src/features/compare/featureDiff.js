// Deterministic feature/annotation diff engine for Tools > Compare.
//
// Interface contract for UI/command callers:
//   featureDiff(referenceFeatures, queryFeatures, {
//     circular = false,
//     sequenceLength?: number
//   }) -> {
//     ok: boolean,
//     toolId: "feature-diff",
//     unchanged: NormalizedFeature[],
//     changed: [{ before, after, changes: [{ field, before, after }] }],
//     added: NormalizedFeature[],
//     removed: NormalizedFeature[],
//     summary: { referenceCount, queryCount, unchangedCount, changedCount,
//                addedCount, removedCount, skippedReference, skippedQuery },
//     warnings: string[],
//     reason?: string
//   }
//
// Feature convention:
// - Coordinates are 0-based half-open. Linear features must satisfy
//   start <= end. Circular origin-crossing features may have start > end when
//   circular=true.
// - The stable comparison key is `id` when present, otherwise `name + type`.
//   If the same key appears multiple times on either side, the engine refuses
//   to guess a changed pairing and reports those records as added/removed with
//   an ambiguity warning.
// - Visual fields such as color are intentionally ignored; this is a biological
//   annotation diff, not a style diff.

const TOOL_ID = "feature-diff";

const IGNORED_TOP_LEVEL = new Set([
  "id",
  "name",
  "label",
  "type",
  "kind",
  "start",
  "end",
  "strand",
  "color",
  "arrowheadType",
]);

const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
};

const normalizeStrand = (strand) => {
  if (strand === -1 || strand === "-" || strand === "reverse") return -1;
  if (strand === 1 || strand === "+" || strand === "forward") return 1;
  return null;
};

const coerceInt = (value) =>
  Number.isInteger(value)
    ? value
    : Number.isFinite(value)
      ? Math.trunc(value)
      : NaN;

const normalizeQualifiers = (feature) => {
  const qualifiers = {};
  if (feature.qualifiers && typeof feature.qualifiers === "object") {
    Object.assign(qualifiers, feature.qualifiers);
  }
  for (const [key, value] of Object.entries(feature)) {
    if (IGNORED_TOP_LEVEL.has(key) || value == null) continue;
    if (typeof value === "function") continue;
    if (typeof value === "object" && key !== "notes") continue;
    qualifiers[key] = value;
  }
  return Object.freeze(
    Object.fromEntries(
      Object.entries(qualifiers).sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
};

const validBounds = (start, end, sequenceLength, circular) => {
  if (!Number.isInteger(start) || !Number.isInteger(end)) return false;
  if (start < 0 || end < 0) return false;
  if (Number.isInteger(sequenceLength)) {
    if (start > sequenceLength || end > sequenceLength) return false;
  }
  return circular ? start !== end : start <= end;
};

const normalizeFeature = (feature, index, side, opts) => {
  if (!feature || typeof feature !== "object") {
    return { reason: `${side}[${index}] is not a feature object` };
  }
  const start = coerceInt(feature.start);
  const end = coerceInt(feature.end);
  if (!validBounds(start, end, opts.sequenceLength, opts.circular)) {
    return { reason: `${side}[${index}] has invalid coordinates` };
  }
  const name = String(feature.name || feature.label || "").trim();
  const type = String(feature.type || feature.kind || "").trim();
  const id = feature.id == null ? null : String(feature.id);
  const strand = normalizeStrand(feature.strand);
  const qualifiers = normalizeQualifiers(feature);
  const normalized = Object.freeze({
    id,
    name,
    type,
    start,
    end,
    strand,
    qualifiers,
    key: id ? `id:${id}` : `name:${name}|type:${type}`,
    signature: stableStringify({
      id,
      name,
      type,
      start,
      end,
      strand,
      qualifiers,
    }),
  });
  return { feature: normalized };
};

const normalizeList = (features, side, opts) => {
  const normalized = [];
  const warnings = [];
  for (const [index, feature] of (features || []).entries()) {
    const result = normalizeFeature(feature, index, side, opts);
    if (result.reason) {
      warnings.push(`skipped ${result.reason}`);
    } else {
      normalized.push(result.feature);
    }
  }
  return { features: normalized, warnings };
};

const publicFeature = (feature) =>
  Object.freeze({
    id: feature.id,
    name: feature.name,
    type: feature.type,
    start: feature.start,
    end: feature.end,
    strand: feature.strand,
    qualifiers: feature.qualifiers,
  });

const multimap = (features) => {
  const map = new Map();
  for (const feature of features) {
    const list = map.get(feature.key) || [];
    list.push(feature);
    map.set(feature.key, list);
  }
  return map;
};

const changeFields = (before, after) => {
  const fields = ["id", "name", "type", "start", "end", "strand"];
  const changes = [];
  for (const field of fields) {
    if (before[field] !== after[field]) {
      changes.push({ field, before: before[field], after: after[field] });
    }
  }
  if (
    stableStringify(before.qualifiers) !== stableStringify(after.qualifiers)
  ) {
    changes.push({
      field: "qualifiers",
      before: before.qualifiers,
      after: after.qualifiers,
    });
  }
  return changes;
};

export const featureDiff = (
  referenceFeatures,
  queryFeatures,
  { circular = false, sequenceLength = null } = {},
) => {
  const opts = { circular, sequenceLength };
  const reference = normalizeList(referenceFeatures, "reference", opts);
  const query = normalizeList(queryFeatures, "query", opts);
  const warnings = [...reference.warnings, ...query.warnings];
  const unmatchedReference = new Set(reference.features);
  const unmatchedQuery = new Set(query.features);
  const unchanged = [];
  const changed = [];
  const added = [];
  const removed = [];

  for (const ref of reference.features) {
    const exact = query.features.find(
      (candidate) =>
        unmatchedQuery.has(candidate) && candidate.signature === ref.signature,
    );
    if (exact) {
      unchanged.push(publicFeature(ref));
      unmatchedReference.delete(ref);
      unmatchedQuery.delete(exact);
    }
  }

  const refByKey = multimap([...unmatchedReference]);
  const queryByKey = multimap([...unmatchedQuery]);
  for (const [key, refs] of refByKey) {
    const queries = queryByKey.get(key) || [];
    if (refs.length === 1 && queries.length === 1) {
      const before = refs[0];
      const after = queries[0];
      changed.push(
        Object.freeze({
          before: publicFeature(before),
          after: publicFeature(after),
          changes: Object.freeze(changeFields(before, after)),
        }),
      );
      unmatchedReference.delete(before);
      unmatchedQuery.delete(after);
    } else if (refs.length > 1 || queries.length > 1) {
      warnings.push(`ambiguous feature key not paired as changed: ${key}`);
    }
  }

  for (const feature of unmatchedReference)
    removed.push(publicFeature(feature));
  for (const feature of unmatchedQuery) added.push(publicFeature(feature));

  return {
    ok: true,
    toolId: TOOL_ID,
    unchanged,
    changed,
    added,
    removed,
    summary: {
      referenceCount: reference.features.length,
      queryCount: query.features.length,
      unchangedCount: unchanged.length,
      changedCount: changed.length,
      addedCount: added.length,
      removedCount: removed.length,
      skippedReference: reference.warnings.length,
      skippedQuery: query.warnings.length,
    },
    warnings,
  };
};

export default featureDiff;
