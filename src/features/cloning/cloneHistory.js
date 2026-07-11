// Deterministic cloning provenance/history helper.
//
// Interface contract for UI/AI consumers:
//   buildCloneHistoryEntry(plan, opts?) -> {
//     ok:boolean,
//     entry:{
//       schemaVersion:1,
//       id:string,
//       status:"success"|"failed",
//       strategy:string,
//       label:string,
//       parentIds:any[],
//       product:{ length:number|null, circular:boolean|null, digest:string|null, sequence?:string },
//       evidence:{
//         summary:object, steps:object[], junctions:object[], overlaps:object[],
//         order:number[], orientations:(1|-1)[], warnings:string[], reason?:string
//       },
//       provenance:{
//         engine:string, inputs:object, assumptions:string[],
//         compliance:{ noBundledRestrictedData:true, noVendorPrivateContent:true, sequenceRedacted:boolean }
//       },
//       notes:string
//     }|null,
//     reason?:string
//   }
//   appendCloneHistory(history, entry) -> { ok, history, added:boolean, reason? }
//   summarizeCloneHistory(history) -> { total, successes, failures, strategies }
//
// Conventions:
// - This helper does not re-run or reinterpret cloning biology. It consumes the
//   already golden-tested planClone/restriction/Gibson/Golden Gate outputs and
//   records enough evidence for a UI history/workflow panel.
// - Sequence material is redacted by default: entries store a deterministic
//   digest over the Dseq strands/topology plus length/circular metadata. Set
//   includeSequence:true only for explicit local export or UI handoff.
// - The entry id is deterministic from biological/evidence fields and parent
//   ids, not from editable labels/notes, so users can rename a history node
//   without changing its identity.

import { length } from "./dseq.js";

const SCHEMA_VERSION = 1;

const empty = (reason) => ({ ok: false, entry: null, reason });

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const sortedPlain = (value) => {
  if (Array.isArray(value)) return value.map(sortedPlain);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined && typeof item !== "function")
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, sortedPlain(item)]),
  );
};

const stableStringify = (value) => JSON.stringify(sortedPlain(value));

// 32-bit FNV-1a. This is a stable identifier/dedupe digest, not a security hash.
const fnv1a = (text) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
};

const dseqDigest = (product) => {
  if (!product) return null;
  return `fnv1a:${fnv1a(
    stableStringify({
      watson: product.watson,
      crick: product.crick,
      ovhg: product.ovhg,
      circular: Boolean(product.circular),
    }),
  )}`;
};

const productInfo = (product, includeSequence) => {
  if (!product) {
    return {
      length: null,
      circular: null,
      digest: null,
    };
  }
  const base = {
    length: length(product),
    circular: Boolean(product.circular),
    digest: dseqDigest(product),
  };
  return includeSequence ? { ...base, sequence: product.watson } : base;
};

const copyArray = (value) =>
  Array.isArray(value) ? value.map(sortedPlain) : [];

const evidenceFor = (plan) => ({
  summary: sortedPlain(plan.summary ?? {}),
  steps: copyArray(plan.steps),
  junctions: copyArray(plan.junctions),
  overlaps: copyArray(plan.overlaps),
  order: Array.isArray(plan.order) ? [...plan.order] : [],
  orientations: Array.isArray(plan.orientations) ? [...plan.orientations] : [],
  warnings: Array.isArray(plan.warnings) ? [...plan.warnings] : [],
  reason: plan.reason,
});

const provenanceFor = (plan, sequenceRedacted) => ({
  engine: plan.provenance?.engine ?? plan.toolId ?? "unknown",
  inputs: sortedPlain(plan.provenance?.inputs ?? {}),
  assumptions: Array.isArray(plan.provenance?.assumptions)
    ? [...plan.provenance.assumptions]
    : [],
  compliance: {
    noBundledRestrictedData: true,
    noVendorPrivateContent: true,
    sequenceRedacted,
  },
});

const identityPayload = ({ plan, parentIds, product, evidence }) => ({
  schemaVersion: SCHEMA_VERSION,
  status: plan.ok ? "success" : "failed",
  strategy: plan.strategy,
  parentIds,
  product,
  evidence,
  provenanceInputs: sortedPlain(plan.provenance?.inputs ?? {}),
});

export const buildCloneHistoryEntry = (
  plan,
  { label, parentIds = [], notes = "", includeSequence = false } = {},
) => {
  if (!isObject(plan) || !("ok" in plan)) {
    return empty("buildCloneHistoryEntry requires a clone plan result");
  }

  const status = plan.ok ? "success" : "failed";
  const product = productInfo(plan.product, includeSequence);
  const redactedProduct = productInfo(plan.product, false);
  const evidence = evidenceFor(plan);
  const normalizedParentIds = Array.isArray(parentIds) ? [...parentIds] : [];
  const id = `clone-${fnv1a(
    stableStringify(
      identityPayload({
        plan,
        parentIds: normalizedParentIds,
        product: redactedProduct,
        evidence,
      }),
    ),
  )}`;

  return {
    ok: true,
    entry: {
      schemaVersion: SCHEMA_VERSION,
      id,
      status,
      strategy: plan.strategy ?? "unknown",
      label: label ?? `${plan.strategy ?? "unknown"} ${status}`,
      parentIds: normalizedParentIds,
      product,
      evidence,
      provenance: provenanceFor(plan, !includeSequence),
      notes: String(notes ?? ""),
    },
  };
};

export const appendCloneHistory = (history, entry) => {
  if (!Array.isArray(history)) {
    return {
      ok: false,
      history: [],
      added: false,
      reason: "history must be an array",
    };
  }
  if (!isObject(entry) || !entry.id) {
    return {
      ok: false,
      history: [...history],
      added: false,
      reason: "entry must be a clone history entry",
    };
  }
  if (history.some((item) => item?.id === entry.id)) {
    return { ok: true, history: [...history], added: false };
  }
  return { ok: true, history: [...history, entry], added: true };
};

export const summarizeCloneHistory = (history) => {
  const items = Array.isArray(history) ? history.filter(isObject) : [];
  const strategies = {};
  for (const item of items) {
    const key = item.strategy ?? "unknown";
    strategies[key] = (strategies[key] ?? 0) + 1;
  }
  return {
    total: items.length,
    successes: items.filter((item) => item.status === "success").length,
    failures: items.filter((item) => item.status === "failed").length,
    strategies,
  };
};
