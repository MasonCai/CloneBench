// Deterministic mutagenesis workflow for Tools > Clone.
//
// Interface contract for UI/command callers:
//   mutagenesisWorkflow({
//     template:string|Dseq|{sequence:string, circular?:boolean},
//     mutation:{ pos?:number, ref?:string, alt?:string, insert?:string,
//       start?:number, end?:number, alt?:string },
//     circular?:boolean,
//     primerOptions?:object
//   }) -> {
//     ok:boolean,
//     toolId:"mutagenesis-workflow",
//     product:Dseq|null,
//     primers:{ forward:object|null, reverse:object|null, pairTmDiff:number|null },
//     mutation:object|null,
//     steps:{ op:string, note:string, ... }[],
//     summary:{
//       inputLength:number, productLength:number|null, lengthDelta:number|null,
//       circular:boolean, mutationType:string|null, warningCount:number
//     },
//     warnings:string[],
//     reason?:string,
//     provenance:{ engine:string, inputs:object, assumptions:string[] }
//   }
//
// Model and boundary:
// - This is a pure orchestrator over the already golden-tested
//   designMutagenesisPrimers engine. It packages the edited template as a Dseq
//   product and exposes a reviewable workflow plan.
// - It does not simulate QuikChange/DpnI/PCR kinetics or claim wet-lab success.
//   Exact PCR-product simulation remains in src/features/primers/simulatePcr.js
//   for ordinary flanking-primer PCR and is intentionally not reused here.
// - Coordinates follow designMutagenesisPrimers: 0-based half-open mutation
//   spans on the original template; primer windows are on the mutated template.

import { designMutagenesisPrimers } from "../primers/designMutagenesisPrimers.js";
import { normalizeSeq } from "../sequencing/circularAlign.js";
import { circularize, fromBlunt, length } from "./dseq.js";

const TOOL_ID = "mutagenesis-workflow";

const templateSequence = (template) => {
  if (typeof template === "string") return normalizeSeq(template);
  if (template?.watson) return normalizeSeq(template.watson);
  if (typeof template?.sequence === "string")
    return normalizeSeq(template.sequence);
  return "";
};

const templateCircular = (template, explicit) => {
  if (explicit != null) return !!explicit;
  if (template?.circular != null) return !!template.circular;
  return false;
};

const fail = (reason, inputLength = 0, circular = false, steps = []) => ({
  ok: false,
  toolId: TOOL_ID,
  product: null,
  primers: { forward: null, reverse: null, pairTmDiff: null },
  mutation: null,
  steps,
  summary: {
    inputLength,
    productLength: null,
    lengthDelta: null,
    circular,
    mutationType: null,
    warningCount: 0,
  },
  warnings: [],
  reason,
  provenance: provenanceFor({ inputLength, circular }),
});

const provenanceFor = (inputs = {}) => ({
  engine: TOOL_ID,
  inputs,
  assumptions: [
    "mutagenic primers and edited sequence come from designMutagenesisPrimers",
    "workflow does not model PCR kinetics, DpnI digestion, transformation, or colony screening",
    "warnings must be reviewed before treating the design as wet-lab ready",
  ],
});

const workflowSteps = (mutation, circular, result = null) => [
  {
    op: "validate-mutation",
    note: "Validate mutation coordinates and reference allele against the template.",
    mutationType: mutation?.type || null,
  },
  {
    op: "design-mutagenic-primers",
    note: "Design opposite-strand mutagenic primers with nearest-neighbor Tm.",
    forwardLength: result?.forward?.length ?? null,
    reverseLength: result?.reverse?.length ?? null,
  },
  {
    op: "assemble-edited-template",
    note: "Package the edited template sequence as the expected clone product.",
    circular,
  },
  {
    op: "review-qc-warnings",
    note: "Review primer and mutation warnings before wet-lab execution.",
    warningCount: result?.warnings?.length ?? 0,
  },
];

const productFromSequence = (sequence, circular) => {
  const product = fromBlunt(sequence);
  return circular ? circularize(product) : product;
};

export const mutagenesisWorkflow = ({
  template,
  mutation,
  circular,
  primerOptions = {},
} = {}) => {
  const seq = templateSequence(template);
  const isCircular = templateCircular(template, circular);
  if (!seq.length) {
    return fail("mutagenesisWorkflow: template is empty", 0, isCircular);
  }
  if (!mutation || typeof mutation !== "object") {
    return fail(
      "mutagenesisWorkflow: mutation object is required",
      seq.length,
      isCircular,
    );
  }

  const result = designMutagenesisPrimers(seq, mutation, {
    circular: isCircular,
    ...primerOptions,
  });
  if (result.reason) {
    return fail(
      result.reason,
      seq.length,
      isCircular,
      workflowSteps(null, isCircular, result),
    );
  }

  const product = productFromSequence(result.mutatedSequence, isCircular);
  const productLength = length(product);
  const lengthDelta = productLength - seq.length;
  const steps = workflowSteps(result.mutation, isCircular, result);

  return {
    ok: true,
    toolId: TOOL_ID,
    product,
    primers: {
      forward: result.forward,
      reverse: result.reverse,
      pairTmDiff: result.pairTmDiff,
    },
    mutation: result.mutation,
    steps,
    summary: {
      inputLength: seq.length,
      productLength,
      lengthDelta,
      circular: isCircular,
      mutationType: result.mutation.type,
      warningCount: result.warnings.length,
    },
    warnings: result.warnings,
    provenance: provenanceFor({
      inputLength: seq.length,
      circular: isCircular,
      mutationType: result.mutation.type,
      primerOptions: Object.keys(primerOptions).sort(),
    }),
  };
};

export default mutagenesisWorkflow;
