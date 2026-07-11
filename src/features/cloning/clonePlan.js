// Unified deterministic clone-plan validator.
//
// Interface contract for UI/command callers:
//   planClone({
//     strategy: "restriction" | "gibson" | "goldenGate",
//     // restriction:
//     vector?: Dseq | {sequence:string, circular?:boolean} | string,
//     insert?: Dseq | {sequence:string, circular?:boolean} | string,
//     enzymes?: EnzymeEntry | EnzymeEntry[],
//     // gibson:
//     fragments?: Dseq[],
//     minOverlap?: number,
//     circular?: boolean,
//     // goldenGate:
//     parts?: (Dseq | {sequence:string, circular?:boolean} | string)[],
//     enzyme?: EnzymeEntry
//   }) -> {
//     ok: boolean,
//     toolId: "clone-plan-validator",
//     strategy,
//     product: Dseq | null,
//     products: { product:Dseq, junctions?:object[] }[],
//     summary: object,
//     junctions: object[],
//     order: number[],
//     orientations: (1|-1)[],
//     overlaps: { len:number, seq:string }[],
//     steps: { op:string, note:string, ... }[],
//     warnings: string[],
//     reason?: string,
//     provenance: { engine:string, inputs:object, assumptions:string[] }
//   }
//
// Model:
// - This is a strict adapter over the already golden-tested cloning engines:
//   restrictionClone, gibsonAssembly, and goldenGate. It does not reimplement
//   biological geometry or choose hidden fallback strategies.
// - Underlying failure returns ok:false with product:null and the underlying
//   reason. Multiple valid products are preserved and surfaced with a warning.
// - The output shape is designed for Tools > Clone UI consumption and AI
//   explanation, while the biological conclusion remains deterministic.

import { length } from "./dseq.js";
import { gibsonAssembly } from "./gibsonAssembly.js";
import { goldenGate } from "./goldenGate.js";
import { restrictionClone } from "./restrictionClone.js";

const TOOL_ID = "clone-plan-validator";

const STRATEGIES = Object.freeze({
  restriction: "restriction",
  gibson: "gibson",
  goldenGate: "goldenGate",
});

const enzymeNames = (enzymes) =>
  (Array.isArray(enzymes) ? enzymes : enzymes ? [enzymes] : [])
    .filter(Boolean)
    .map((enzyme) => enzyme.name || "unnamed");

const productSummary = (product) =>
  product
    ? {
        length: length(product),
        circular: !!product.circular,
      }
    : null;

const emptyResult = (strategy, reason, steps = [], warnings = []) => ({
  ok: false,
  toolId: TOOL_ID,
  strategy,
  product: null,
  products: [],
  summary: { product: null, productCount: 0 },
  junctions: [],
  order: [],
  orientations: [],
  overlaps: [],
  steps,
  warnings,
  reason,
  provenance: provenanceFor(strategy),
});

const provenanceFor = (strategy, inputs = {}) => ({
  engine: TOOL_ID,
  inputs: {
    strategy,
    ...inputs,
  },
  assumptions: [
    "all sequence products are produced by deterministic cloning engines",
    "UI/AI consumers must not treat warnings as validated wet-lab success criteria",
  ],
});

const successResult = ({
  strategy,
  product,
  products = product ? [{ product, junctions: product.junctions || [] }] : [],
  junctions = product?.junctions || [],
  order = [],
  orientations = [],
  overlaps = [],
  steps,
  warnings = [],
  summary = {},
  provenanceInputs = {},
}) => ({
  ok: true,
  toolId: TOOL_ID,
  strategy,
  product,
  products,
  summary: {
    product: productSummary(product),
    productCount: products.length,
    ...summary,
  },
  junctions,
  order,
  orientations,
  overlaps,
  steps,
  warnings,
  provenance: provenanceFor(strategy, provenanceInputs),
});

const normalizeRestriction = (params) => {
  const strategy = STRATEGIES.restriction;
  const enzymes = enzymeNames(params.enzymes);
  const steps = [
    {
      op: "digest-vector",
      note: "Digest vector with selected restriction enzyme(s).",
      enzymes,
    },
    {
      op: "digest-insert",
      note: "Digest insert with selected restriction enzyme(s).",
      enzymes,
    },
    {
      op: "ligate",
      note: "Ligate compatible vector and insert ends into a circular construct.",
    },
  ];

  const result = restrictionClone(params);
  if (!result.product) {
    return emptyResult(
      strategy,
      result.reason || "restriction cloning failed",
      steps,
    );
  }

  const products = result.products || [
    { product: result.product, junctions: result.junctions || [] },
  ];
  const warnings =
    products.length > 1
      ? [`restriction cloning produced ${products.length} valid products`]
      : [];

  return successResult({
    strategy,
    product: result.product,
    products,
    junctions: result.junctions || [],
    steps,
    warnings,
    summary: {
      enzymeCount: enzymes.length,
      junctionCount: (result.junctions || []).length,
    },
    provenanceInputs: { enzymes },
  });
};

const normalizeGibson = (params) => {
  const strategy = STRATEGIES.gibson;
  const minOverlap = params.minOverlap;
  const circular = params.circular ?? true;
  const steps = [
    {
      op: "find-terminal-overlaps",
      note: "Find exact terminal homology overlaps between oriented fragments.",
      minOverlap,
    },
    {
      op: "assemble-overlaps",
      note: circular
        ? "Assemble one uniquely ordered circular product."
        : "Assemble one uniquely ordered linear product.",
      circular,
    },
  ];

  const result = gibsonAssembly(params.fragments, { minOverlap, circular });
  if (!result.product) {
    return emptyResult(
      strategy,
      result.reason || "Gibson assembly failed",
      steps,
    );
  }

  return successResult({
    strategy,
    product: result.product,
    junctions: result.product.junctions || [],
    order: result.order || [],
    orientations: result.orientations || [],
    overlaps: result.overlaps || [],
    steps,
    summary: {
      fragmentCount: Array.isArray(params.fragments)
        ? params.fragments.length
        : 0,
      overlapCount: (result.overlaps || []).length,
    },
    provenanceInputs: {
      fragmentCount: Array.isArray(params.fragments)
        ? params.fragments.length
        : 0,
      minOverlap,
      circular,
    },
  });
};

const normalizeGoldenGate = (params) => {
  const strategy = STRATEGIES.goldenGate;
  const circular = params.circular ?? true;
  const enzyme = params.enzyme?.name || "unnamed";
  const steps = [
    {
      op: "type-iis-digest",
      note: "Digest each part and keep one released scarless insert per part.",
      enzyme,
    },
    {
      op: "overhang-order",
      note: "Order inserts by compatible Type IIS overhangs.",
      enzyme,
    },
    {
      op: "scarless-ligate",
      note: "Ligate the unique ordered inserts and reject products retaining the recognition site.",
      circular,
      enzyme,
    },
  ];

  const result = goldenGate(params.parts, params.enzyme, { circular });
  if (!result.product) {
    return emptyResult(
      strategy,
      result.reason || "Golden Gate assembly failed",
      steps,
    );
  }

  return successResult({
    strategy,
    product: result.product,
    junctions: result.junctions || [],
    order: result.order || [],
    orientations: result.orientations || [],
    steps,
    summary: {
      partCount: Array.isArray(params.parts) ? params.parts.length : 0,
      enzyme,
      insertLengths: result.insertLengths || [],
    },
    provenanceInputs: {
      partCount: Array.isArray(params.parts) ? params.parts.length : 0,
      enzyme,
      circular,
    },
  });
};

export const planClone = (params = {}) => {
  const strategy = params.strategy;
  if (strategy === STRATEGIES.restriction) return normalizeRestriction(params);
  if (strategy === STRATEGIES.gibson) return normalizeGibson(params);
  if (strategy === STRATEGIES.goldenGate) return normalizeGoldenGate(params);
  return emptyResult(
    strategy || "unknown",
    "planClone: strategy must be restriction, gibson, or goldenGate",
  );
};

export default planClone;
