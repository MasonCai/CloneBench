// Golden tests for mutagenesisWorkflow.js.
//
// Fixture source/license: all templates are synthetic project-authored DNA
// strings (CC0/no third-party sequence content). No REBASE-derived data,
// pLannotate output, SnapGene private content, Apple font, public motif table,
// or commercial mutagenesis kit recipe is bundled.
//
// Expected values are hand-derived from the workflow contract and from the
// already-golden designMutagenesisPrimers fixture values:
// - product is the edited template exactly once, packaged as Dseq;
// - circular input produces a circular Dseq product;
// - SNV length is unchanged, insertion/deletion length deltas are explicit;
// - underlying primer-design failures return product:null with a reason;
// - the workflow records that it does not simulate PCR/DpnI/wet-lab success.
//
// Boundary coverage: SNV, insertion, deletion, circular origin-wrapping primer
// window, Dseq-shaped template input, missing mutation, and ref mismatch.
import assert from "node:assert/strict";
import { test } from "node:test";

import { fromBlunt, length } from "../../src/features/cloning/dseq.js";
import { mutagenesisWorkflow } from "../../src/features/cloning/mutagenesisWorkflow.js";

const TEMPLATE =
  "TTGACCGTACGATCGTACGCTAGCTGACGATCGTACGCTGATGAAACCCGGGTTTAAACCCGGGAAATTTCCCGGGAAATTTCCCGGGCGATCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAAT";

const CIRCULAR_TEMPLATE =
  "GGGAAATTTCCCGGGCGATCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAATTTGACCGTACGATCGTACGCTAGCTGACGATCGTACGCTGATGAAACCCGGGTTTAAACCC";

test("packages an SNV mutagenesis design as a circular Dseq product", () => {
  const workflow = mutagenesisWorkflow({
    template: { sequence: TEMPLATE, circular: true },
    mutation: { pos: 70, ref: "C", alt: "A" },
  });

  assert.equal(workflow.ok, true, workflow.reason);
  assert.equal(workflow.toolId, "mutagenesis-workflow");
  assert.equal(workflow.product.circular, true);
  assert.equal(length(workflow.product), 129);
  assert.equal(
    workflow.product.watson,
    `${TEMPLATE.slice(0, 70)}A${TEMPLATE.slice(71)}`,
  );
  assert.deepEqual(workflow.summary, {
    inputLength: 129,
    productLength: 129,
    lengthDelta: 0,
    circular: true,
    mutationType: "snv",
    warningCount: workflow.warnings.length,
  });
  assert.deepEqual(
    workflow.steps.map((step) => step.op),
    [
      "validate-mutation",
      "design-mutagenic-primers",
      "assemble-edited-template",
      "review-qc-warnings",
    ],
  );
  assert.equal(
    workflow.primers.forward.seq,
    "GGTTTAAACCCGGGAAATTTACCGGGAAATTTCCCGGG",
  );
  assert.equal(workflow.primers.forward.tm, 68.1);
  assert.equal(
    workflow.primers.reverse.seq,
    "CCCGGGAAATTTCCCGGTAAATTTCCCGGGTTTAAACC",
  );
  assert.equal(workflow.primers.pairTmDiff, 0);
  assert.ok(
    workflow.provenance.assumptions.some((item) =>
      /does not model PCR/.test(item),
    ),
  );
});

test("reports insertion and deletion product length deltas without hiding warnings", () => {
  const insertion = mutagenesisWorkflow({
    template: TEMPLATE,
    mutation: { pos: 64, insert: "GGTACC" },
  });
  assert.equal(insertion.ok, true, insertion.reason);
  assert.equal(insertion.product.circular, false);
  assert.equal(insertion.summary.productLength, 135);
  assert.equal(insertion.summary.lengthDelta, 6);
  assert.equal(insertion.mutation.type, "insertion");
  assert.ok(
    insertion.warnings.some((warning) => /insertion mutagenesis/.test(warning)),
  );
  assert.equal(
    insertion.product.watson,
    `${TEMPLATE.slice(0, 64)}GGTACC${TEMPLATE.slice(64)}`,
  );

  const deletion = mutagenesisWorkflow({
    template: TEMPLATE,
    mutation: { start: 62, end: 68, alt: "" },
  });
  assert.equal(deletion.ok, true, deletion.reason);
  assert.equal(deletion.summary.productLength, 123);
  assert.equal(deletion.summary.lengthDelta, -6);
  assert.equal(deletion.mutation.type, "deletion");
  assert.ok(
    deletion.warnings.some((warning) => /deletion mutagenesis/.test(warning)),
  );
  assert.equal(
    deletion.product.watson,
    `${TEMPLATE.slice(0, 62)}${TEMPLATE.slice(68)}`,
  );
});

test("preserves circular origin-wrapping primer windows", () => {
  const workflow = mutagenesisWorkflow({
    template: { sequence: CIRCULAR_TEMPLATE, circular: true },
    mutation: { pos: 3, ref: "A", alt: "G" },
  });

  assert.equal(workflow.ok, true, workflow.reason);
  assert.equal(workflow.product.circular, true);
  assert.equal(length(workflow.product), 117);
  assert.equal(
    workflow.product.watson,
    `${CIRCULAR_TEMPLATE.slice(0, 3)}G${CIRCULAR_TEMPLATE.slice(4)}`,
  );
  assert.equal(workflow.primers.forward.start, 106);
  assert.equal(workflow.primers.forward.end, 19);
  assert.ok(
    workflow.primers.forward.start > workflow.primers.forward.end,
    "primer window crosses origin",
  );
  assert.equal(workflow.primers.forward.seq, "GGTTTAAACCCGGGGAATTTCCCGGGCGAT");
});

test("accepts a Dseq-shaped template input and respects explicit circular override", () => {
  const workflow = mutagenesisWorkflow({
    template: fromBlunt(TEMPLATE),
    circular: true,
    mutation: { pos: 70, ref: "C", alt: "A" },
  });

  assert.equal(workflow.ok, true, workflow.reason);
  assert.equal(workflow.product.circular, true);
  assert.equal(workflow.summary.circular, true);
  assert.equal(workflow.summary.productLength, 129);
});

test("invalid mutation inputs fail without producing a product", () => {
  const mismatch = mutagenesisWorkflow({
    template: TEMPLATE,
    mutation: { pos: 70, ref: "G", alt: "A" },
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.product, null);
  assert.equal(mismatch.primers.forward, null);
  assert.match(mismatch.reason, /ref mismatch/);
  assert.deepEqual(
    mismatch.steps.map((step) => step.op),
    [
      "validate-mutation",
      "design-mutagenic-primers",
      "assemble-edited-template",
      "review-qc-warnings",
    ],
  );

  const missingMutation = mutagenesisWorkflow({ template: TEMPLATE });
  assert.equal(missingMutation.ok, false);
  assert.equal(missingMutation.product, null);
  assert.match(missingMutation.reason, /mutation object is required/);

  const emptyTemplate = mutagenesisWorkflow({
    template: "---",
    mutation: { pos: 0, ref: "", alt: "A" },
  });
  assert.equal(emptyTemplate.ok, false);
  assert.match(emptyTemplate.reason, /template is empty/);
});
