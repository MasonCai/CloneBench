// Deterministic clone workflow graph adapter.
//
// Interface contract for UI/AI consumers:
//   buildCloneWorkflow(planOrHistoryEntry, opts?) -> {
//     ok:boolean,
//     workflow:{
//       schemaVersion:1,
//       id:string,
//       strategy:string,
//       status:"success"|"failed",
//       title:string,
//       nodes:{
//         id:string,
//         type:"input"|"operation"|"product"|"failure",
//         label:string,
//         status:"available"|"planned"|"done"|"failed",
//         meta:object
//       }[],
//       edges:{ id:string, from:string, to:string, kind:string, label?:string }[],
//       checklist:{
//         id:string,
//         op:string,
//         label:string,
//         status:"planned"|"done"|"failed",
//         evidence:object,
//         warnings:string[]
//       }[],
//       warnings:string[],
//       reason?:string,
//       compliance:{
//         noBundledRestrictedData:true,
//         noVendorPrivateContent:true,
//         sequenceRedacted:true
//       }
//     }|null,
//     reason?:string
//   }
//
// Conventions:
// - This adapter never re-runs cloning biology. It consumes the existing
//   planClone result or cloneHistory entry and turns its evidence into a
//   UI-ready workflow graph for Tools > Clone.
// - Operation nodes reflect deterministic pipeline steps, not inferred wet-lab
//   success. If the source plan failed, steps are marked "planned" and a
//   separate failure node/checklist item carries the reason.
// - Product sequence material is redacted from graph metadata. Workflow product
//   nodes carry only length/topology/digest-style metadata already present in
//   plan summaries or history entries.
// - No vendor workflow names, proprietary kit recipes, SnapGene private
//   content, REBASE-derived data, or external biological database content is
//   bundled here.

import { length } from "./dseq.js";

const SCHEMA_VERSION = 1;

const STRATEGY_LABELS = Object.freeze({
  restriction: "Restriction cloning",
  gibson: "Terminal homology assembly",
  goldenGate: "Type IIS scarless assembly",
});

const STEP_LABELS = Object.freeze({
  "digest-vector": "Digest vector",
  "digest-insert": "Digest insert",
  ligate: "Ligate compatible ends",
  "find-terminal-overlaps": "Find terminal overlaps",
  "assemble-overlaps": "Assemble overlaps",
  "type-iis-digest": "Digest Type IIS parts",
  "overhang-order": "Resolve overhang order",
  "scarless-ligate": "Ligate scarless product",
});

const empty = (reason) => ({ ok: false, workflow: null, reason });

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

// 32-bit FNV-1a. Stable graph identity only; not a security primitive.
const fnv1a = (text) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
};

const asArray = (value) => (Array.isArray(value) ? value : []);

const uniqueStrings = (items) => [
  ...new Set(items.filter((item) => typeof item === "string" && item)),
];

const cleanIdPart = (value) =>
  String(value ?? "unknown")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "unknown";

const productFromPlan = (plan) => {
  const summaryProduct = isObject(plan.summary?.product)
    ? plan.summary.product
    : null;
  if (summaryProduct) {
    return {
      length: summaryProduct.length ?? null,
      circular: summaryProduct.circular ?? null,
      digest: summaryProduct.digest ?? null,
    };
  }
  if (plan.product) {
    return {
      length: length(plan.product),
      circular: Boolean(plan.product.circular),
      digest: null,
    };
  }
  return { length: null, circular: null, digest: null };
};

const productFromHistory = (entry) => ({
  length: entry.product?.length ?? null,
  circular: entry.product?.circular ?? null,
  digest: entry.product?.digest ?? null,
});

const evidenceFromPlan = (plan) => ({
  summary: sortedPlain(plan.summary ?? {}),
  steps: asArray(plan.steps).map(sortedPlain),
  junctions: asArray(plan.junctions).map(sortedPlain),
  overlaps: asArray(plan.overlaps).map(sortedPlain),
  order: asArray(plan.order),
  orientations: asArray(plan.orientations),
  warnings: asArray(plan.warnings),
  reason: plan.reason,
});

const evidenceFromHistory = (entry) => ({
  summary: sortedPlain(entry.evidence?.summary ?? {}),
  steps: asArray(entry.evidence?.steps).map(sortedPlain),
  junctions: asArray(entry.evidence?.junctions).map(sortedPlain),
  overlaps: asArray(entry.evidence?.overlaps).map(sortedPlain),
  order: asArray(entry.evidence?.order),
  orientations: asArray(entry.evidence?.orientations),
  warnings: asArray(entry.evidence?.warnings),
  reason: entry.evidence?.reason,
});

const countFrom = (evidence, provenanceInputs, keys) => {
  for (const key of keys) {
    const value = evidence.summary?.[key] ?? provenanceInputs?.[key];
    if (Number.isInteger(value) && value > 0) return value;
  }
  if (Array.isArray(evidence.order) && evidence.order.length > 0) {
    return evidence.order.length;
  }
  return 0;
};

const defaultInputLabels = (strategy, evidence, provenanceInputs) => {
  if (strategy === "restriction") return ["Vector", "Insert"];
  if (strategy === "gibson") {
    const count = countFrom(evidence, provenanceInputs, ["fragmentCount"]);
    return Array.from({ length: count }, (_, index) => `Fragment ${index + 1}`);
  }
  if (strategy === "goldenGate") {
    const count = countFrom(evidence, provenanceInputs, ["partCount"]);
    return Array.from({ length: count }, (_, index) => `Part ${index + 1}`);
  }
  return [];
};

const normalizeSource = (source, opts) => {
  if (!isObject(source)) return null;

  if ("ok" in source) {
    const evidence = evidenceFromPlan(source);
    const provenanceInputs = sortedPlain(source.provenance?.inputs ?? {});
    const status = source.ok ? "success" : "failed";
    const strategy = source.strategy ?? "unknown";
    return {
      id:
        opts.id ??
        `workflow-${fnv1a(
          stableStringify({
            source: "plan",
            strategy,
            status,
            evidence,
            product: productFromPlan(source),
            provenanceInputs,
          }),
        )}`,
      status,
      strategy,
      title:
        opts.title ??
        `${STRATEGY_LABELS[strategy] ?? strategy} ${
          status === "success" ? "workflow" : "failure"
        }`,
      parentIds: asArray(opts.parentIds),
      product: productFromPlan(source),
      evidence,
      provenanceInputs,
    };
  }

  if ("evidence" in source && "status" in source) {
    const evidence = evidenceFromHistory(source);
    const provenanceInputs = sortedPlain(source.provenance?.inputs ?? {});
    const status = source.status === "success" ? "success" : "failed";
    const strategy = source.strategy ?? "unknown";
    return {
      id: opts.id ?? `workflow-${source.id ?? fnv1a(stableStringify(source))}`,
      status,
      strategy,
      title:
        opts.title ??
        source.label ??
        `${STRATEGY_LABELS[strategy] ?? strategy} ${
          status === "success" ? "workflow" : "failure"
        }`,
      parentIds: asArray(source.parentIds),
      product: productFromHistory(source),
      evidence,
      provenanceInputs,
    };
  }

  return null;
};

const inputNodes = (source) => {
  const labels =
    source.parentIds.length > 0
      ? source.parentIds.map((id) => String(id))
      : defaultInputLabels(
          source.strategy,
          source.evidence,
          source.provenanceInputs,
        );

  return labels.map((label, index) => ({
    id: `input:${index + 1}:${cleanIdPart(label)}`,
    type: "input",
    label,
    status: "available",
    meta: {
      index,
      sourceId: source.parentIds[index] ?? null,
      strategy: source.strategy,
    },
  }));
};

const operationNodes = (source) =>
  source.evidence.steps.map((step, index) => ({
    id: `step:${index + 1}:${cleanIdPart(step.op ?? "operation")}`,
    type: "operation",
    label: STEP_LABELS[step.op] ?? step.note ?? step.op ?? "Operation",
    status: source.status === "success" ? "done" : "planned",
    meta: {
      index,
      step: sortedPlain(step),
    },
  }));

const terminalNode = (source) => {
  if (source.status === "success") {
    return {
      id: "product",
      type: "product",
      label: "Product",
      status: "done",
      meta: {
        product: sortedPlain(source.product),
        productCount: source.evidence.summary?.productCount ?? null,
      },
    };
  }
  return {
    id: "failure",
    type: "failure",
    label: "No valid product",
    status: "failed",
    meta: {
      reason: source.evidence.reason ?? "clone workflow failed",
    },
  };
};

const edgeId = (from, to, kind) =>
  `edge:${cleanIdPart(kind)}:${cleanIdPart(from)}:${cleanIdPart(to)}`;

const buildEdges = (inputs, operations, terminal, status) => {
  const edges = [];
  if (operations.length > 0) {
    for (const input of inputs) {
      edges.push({
        id: edgeId(input.id, operations[0].id, "input"),
        from: input.id,
        to: operations[0].id,
        kind: "input",
      });
    }
    for (let i = 0; i < operations.length - 1; i += 1) {
      edges.push({
        id: edgeId(operations[i].id, operations[i + 1].id, "sequence"),
        from: operations[i].id,
        to: operations[i + 1].id,
        kind: "sequence",
      });
    }
    edges.push({
      id: edgeId(
        operations[operations.length - 1].id,
        terminal.id,
        status === "success" ? "output" : "failure",
      ),
      from: operations[operations.length - 1].id,
      to: terminal.id,
      kind: status === "success" ? "output" : "failure",
    });
    return edges;
  }

  for (const input of inputs) {
    edges.push({
      id: edgeId(
        input.id,
        terminal.id,
        status === "success" ? "output" : "failure",
      ),
      from: input.id,
      to: terminal.id,
      kind: status === "success" ? "output" : "failure",
    });
  }
  return edges;
};

const checklistFor = (source) => {
  const items = source.evidence.steps.map((step, index) => ({
    id: `check:${index + 1}:${cleanIdPart(step.op ?? "operation")}`,
    op: step.op ?? "operation",
    label: STEP_LABELS[step.op] ?? step.note ?? step.op ?? "Operation",
    status: source.status === "success" ? "done" : "planned",
    evidence: sortedPlain(step),
    warnings: [],
  }));

  if (source.status === "failed") {
    items.push({
      id: "check:failure",
      op: "failure",
      label: "Workflow failed",
      status: "failed",
      evidence: {
        reason: source.evidence.reason ?? "clone workflow failed",
      },
      warnings: [],
    });
  }

  return items;
};

export const buildCloneWorkflow = (planOrHistoryEntry, opts = {}) => {
  const source = normalizeSource(planOrHistoryEntry, opts);
  if (!source) {
    return empty("buildCloneWorkflow requires a clone plan or history entry");
  }

  const inputs = inputNodes(source);
  const operations = operationNodes(source);
  const terminal = terminalNode(source);
  const warnings = uniqueStrings(source.evidence.warnings);

  return {
    ok: true,
    workflow: {
      schemaVersion: SCHEMA_VERSION,
      id: source.id,
      strategy: source.strategy,
      status: source.status,
      title: source.title,
      nodes: [...inputs, ...operations, terminal],
      edges: buildEdges(inputs, operations, terminal, source.status),
      checklist: checklistFor(source),
      warnings,
      reason: source.status === "failed" ? source.evidence.reason : undefined,
      compliance: {
        noBundledRestrictedData: true,
        noVendorPrivateContent: true,
        sequenceRedacted: true,
      },
    },
  };
};

export default buildCloneWorkflow;
