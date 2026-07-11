// Golden tests for cloneWorkflow.js.
//
// Fixture source/license: all constructs are synthetic, hand-written examples
// for this file (CC0/no third-party sequence content). They reuse only local
// deterministic cloning engines and this repository's self-built enzyme table.
// No REBASE-derived data, pLannotate output, SnapGene private content, Apple
// font, commercial kit recipe, or external vendor database content is bundled.
//
// Expected values are hand-derived from the documented workflow adapter model:
// - workflow graphs consume planClone/history evidence and do not re-run
//   cloning biology;
// - all three supported cloning strategies produce predictable input,
//   operation, terminal, edge, and checklist structures;
// - failed plans surface a failure node/reason instead of a guessed product;
// - history entries that include a local product sequence are redacted in the
//   workflow graph metadata.
//
// Boundary coverage: Golden Gate success, restriction ambiguity warning,
// Gibson reverse-complement orientation evidence, failed Type IIS assembly,
// history-entry input with product sequence redaction, and invalid input.
import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCloneHistoryEntry } from "../../src/features/cloning/cloneHistory.js";
import { planClone } from "../../src/features/cloning/clonePlan.js";
import { buildCloneWorkflow } from "../../src/features/cloning/cloneWorkflow.js";
import {
  fromBlunt,
  reverseComplement,
} from "../../src/features/cloning/dseq.js";
import { ENZYMES } from "../../src/features/enzymes/restrictionEnzymes.js";

const ENZ = {
  EcoRI: {
    name: "EcoRI",
    site: "GAATTC",
    cutTop: 1,
    cutBottom: 5,
    overhang: "5'",
  },
};

const BsaI = ENZYMES.find((enzyme) => enzyme.name === "BsaI");
const BSAI_RC_SITE = "GAGACC";
const bsaIPart = (leftOverhang, cargo, rightTopOverhang) =>
  BsaI.site +
  "A" +
  leftOverhang +
  cargo +
  rightTopOverhang +
  "T" +
  BSAI_RC_SITE;

const goldenGatePlan = () =>
  planClone({
    strategy: "goldenGate",
    parts: [
      bsaIPart("AATG", "CCCAAATTT", "GCTT"),
      bsaIPart("GCTT", "GGGTTTAAA", "AATG"),
    ],
    enzyme: BsaI,
  });

const restrictionPlan = () =>
  planClone({
    strategy: "restriction",
    vector: { sequence: "GAATTC" + "CCCCAAAAGGGGTTTT", circular: true },
    insert: "GAATTC" + "ATGCCCAAATTT" + "GAATTC",
    enzymes: [ENZ.EcoRI],
  });

const gibsonPlan = () => {
  const oAB = "AACCGGTTAACCGGT";
  const oBA = "TTGGCCAATTGGCCA";
  const fragmentA = fromBlunt(oBA + "GATCTAGC" + oAB);
  const fragmentBStoredReverse = reverseComplement(
    fromBlunt(oAB + "CGATGCTA" + oBA),
  );
  return planClone({
    strategy: "gibson",
    fragments: [fragmentA, fragmentBStoredReverse],
    minOverlap: 15,
  });
};

test("Golden Gate success plan becomes a deterministic workflow graph", () => {
  const plan = goldenGatePlan();
  const result = buildCloneWorkflow(plan);

  assert.equal(result.ok, true, result.reason);
  const workflow = result.workflow;
  assert.match(workflow.id, /^workflow-[0-9a-f]{8}$/);
  assert.equal(workflow.schemaVersion, 1);
  assert.equal(workflow.strategy, "goldenGate");
  assert.equal(workflow.status, "success");
  assert.equal(workflow.reason, undefined);
  assert.deepEqual(workflow.compliance, {
    noBundledRestrictedData: true,
    noVendorPrivateContent: true,
    sequenceRedacted: true,
  });

  assert.deepEqual(
    workflow.nodes.map((node) => [node.id, node.type, node.status]),
    [
      ["input:1:part-1", "input", "available"],
      ["input:2:part-2", "input", "available"],
      ["step:1:type-iis-digest", "operation", "done"],
      ["step:2:overhang-order", "operation", "done"],
      ["step:3:scarless-ligate", "operation", "done"],
      ["product", "product", "done"],
    ],
  );
  assert.deepEqual(
    workflow.edges.map((edge) => [edge.from, edge.to, edge.kind]),
    [
      ["input:1:part-1", "step:1:type-iis-digest", "input"],
      ["input:2:part-2", "step:1:type-iis-digest", "input"],
      ["step:1:type-iis-digest", "step:2:overhang-order", "sequence"],
      ["step:2:overhang-order", "step:3:scarless-ligate", "sequence"],
      ["step:3:scarless-ligate", "product", "output"],
    ],
  );
  assert.deepEqual(
    workflow.checklist.map((item) => [item.op, item.status]),
    [
      ["type-iis-digest", "done"],
      ["overhang-order", "done"],
      ["scarless-ligate", "done"],
    ],
  );

  const product = workflow.nodes.find((node) => node.id === "product");
  assert.deepEqual(product.meta.product, {
    length: 26,
    circular: true,
    digest: null,
  });
  assert.equal(product.meta.productCount, 1);
});

test("history entries provide parent labels and redact local product sequence", () => {
  const plan = goldenGatePlan();
  const history = buildCloneHistoryEntry(plan, {
    label: "scarless two-part construct",
    parentIds: ["part-A", "part-B"],
    includeSequence: true,
  }).entry;
  const result = buildCloneWorkflow(history);

  assert.equal(result.ok, true, result.reason);
  const workflow = result.workflow;
  assert.equal(workflow.id, `workflow-${history.id}`);
  assert.equal(workflow.title, "scarless two-part construct");
  assert.deepEqual(
    workflow.nodes
      .filter((node) => node.type === "input")
      .map((node) => [node.label, node.meta.sourceId]),
    [
      ["part-A", "part-A"],
      ["part-B", "part-B"],
    ],
  );

  const product = workflow.nodes.find((node) => node.id === "product");
  assert.equal(product.meta.product.digest, history.product.digest);
  assert.equal("sequence" in product.meta.product, false);
  assert.equal(
    JSON.stringify(workflow).includes(history.product.sequence),
    false,
  );
});

test("restriction workflow preserves ambiguity warning and vector/insert inputs", () => {
  const result = buildCloneWorkflow(restrictionPlan());

  assert.equal(result.ok, true, result.reason);
  const workflow = result.workflow;
  assert.equal(workflow.strategy, "restriction");
  assert.equal(workflow.status, "success");
  assert.deepEqual(
    workflow.nodes
      .filter((node) => node.type === "input")
      .map((node) => node.label),
    ["Vector", "Insert"],
  );
  assert.deepEqual(
    workflow.checklist.map((item) => item.op),
    ["digest-vector", "digest-insert", "ligate"],
  );
  assert.ok(
    workflow.warnings.some((warning) => /2 valid products/.test(warning)),
    `warnings: ${workflow.warnings.join("; ")}`,
  );
  assert.equal(
    workflow.nodes.find((node) => node.id === "product").meta.product.length,
    40,
  );
});

test("Gibson workflow carries fragment count and reverse-complement evidence", () => {
  const result = buildCloneWorkflow(gibsonPlan());

  assert.equal(result.ok, true, result.reason);
  const workflow = result.workflow;
  assert.equal(workflow.strategy, "gibson");
  assert.deepEqual(
    workflow.nodes
      .filter((node) => node.type === "input")
      .map((node) => node.label),
    ["Fragment 1", "Fragment 2"],
  );
  assert.deepEqual(
    workflow.checklist.map((item) => item.op),
    ["find-terminal-overlaps", "assemble-overlaps"],
  );
  assert.deepEqual(
    workflow.nodes
      .filter((node) => node.type === "operation")
      .map((node) => node.status),
    ["done", "done"],
  );
  assert.deepEqual(gibsonPlan().orientations, [1, -1]);
  assert.equal(
    workflow.nodes.find((node) => node.id === "product").meta.product.length,
    46,
  );
});

test("failed Type IIS plans expose a failure node and non-verified steps", () => {
  const failedPlan = planClone({
    strategy: "goldenGate",
    parts: [
      bsaIPart("AATG", "CCCAAATTT", "GCTT"),
      bsaIPart("TTTT", "GGGTTTAAA", "AATG"),
    ],
    enzyme: BsaI,
  });
  const result = buildCloneWorkflow(failedPlan);

  assert.equal(result.ok, true, result.reason);
  const workflow = result.workflow;
  assert.equal(workflow.status, "failed");
  assert.match(workflow.reason, /no compatible Type IIS overhang assembly/);
  assert.equal(
    workflow.nodes.some((node) => node.id === "product"),
    false,
  );
  assert.equal(
    workflow.nodes.some((node) => node.id === "failure"),
    true,
  );
  assert.deepEqual(
    workflow.nodes
      .filter((node) => node.type === "operation")
      .map((node) => node.status),
    ["planned", "planned", "planned"],
  );
  assert.deepEqual(
    workflow.checklist.map((item) => [item.op, item.status]),
    [
      ["type-iis-digest", "planned"],
      ["overhang-order", "planned"],
      ["scarless-ligate", "planned"],
      ["failure", "failed"],
    ],
  );
  assert.deepEqual(workflow.edges.at(-1), {
    id: "edge:failure:step-3-scarless-ligate:failure",
    from: "step:3:scarless-ligate",
    to: "failure",
    kind: "failure",
  });
});

test("bad inputs return an explicit reason and no workflow", () => {
  const result = buildCloneWorkflow(null);

  assert.equal(result.ok, false);
  assert.equal(result.workflow, null);
  assert.match(result.reason, /requires a clone plan or history entry/);
});
