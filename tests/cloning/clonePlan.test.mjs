// Golden tests for clonePlan.js.
//
// Fixture source/license: all constructs are synthetic, hand-written cloning
// examples for this file (CC0/no third-party sequence content). They reuse only
// canonical enzyme geometry already present in this repository's self-built
// enzyme tests. No REBASE-derived data, pLannotate output, SnapGene private
// content, Apple font, or external parameter table is bundled.
//
// Expected values are hand-derived from the underlying golden-tested engines:
// - restriction single-enzyme cloning can be non-directional and must preserve
//   multiple valid products as an ambiguity warning;
// - Gibson order/orientation/overlap metadata is carried through unchanged;
// - Golden Gate output remains scarless and carries Type IIS step provenance;
// - failures return ok:false, product:null, and a reason rather than a guessed
//   construct.
import assert from "node:assert/strict";
import { test } from "node:test";

import { planClone } from "../../src/features/cloning/clonePlan.js";
import {
  fromBlunt,
  length,
  reverseComplement,
} from "../../src/features/cloning/dseq.js";
import { findCutSites } from "../../src/features/enzymes/findCutSites.js";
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

const COMPLEMENT = { A: "T", T: "A", G: "C", C: "G" };
const rc = (seq) =>
  seq
    .split("")
    .reverse()
    .map((base) => COMPLEMENT[base])
    .join("");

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

test("restriction plan preserves non-directional products and warning", () => {
  const cargo = "ATGCCCAAATTT";
  const plan = planClone({
    strategy: "restriction",
    vector: { sequence: "GAATTC" + "CCCCAAAAGGGGTTTT", circular: true },
    insert: "GAATTC" + cargo + "GAATTC",
    enzymes: [ENZ.EcoRI],
  });

  assert.equal(plan.ok, true);
  assert.equal(plan.toolId, "clone-plan-validator");
  assert.equal(plan.strategy, "restriction");
  assert.equal(plan.reason, undefined);
  assert.equal(plan.product.circular, true);
  assert.equal(plan.summary.product.length, 40);
  assert.equal(plan.summary.productCount, 2);
  assert.equal(plan.summary.enzymeCount, 1);
  assert.equal(plan.products.length, 2);
  assert.ok(
    plan.products.some((entry) => entry.product.watson.includes(cargo)),
  );
  assert.ok(
    plan.products.some((entry) => entry.product.watson.includes(rc(cargo))),
  );
  assert.deepEqual(
    plan.steps.map((step) => step.op),
    ["digest-vector", "digest-insert", "ligate"],
  );
  assert.deepEqual(plan.provenance.inputs.enzymes, ["EcoRI"]);
  assert.ok(
    plan.warnings.some((warning) => /2 valid products/.test(warning)),
    `warnings: ${plan.warnings.join("; ")}`,
  );
});

test("Gibson plan carries order, orientation, overlaps, and product summary", () => {
  const oAB = "AACCGGTTAACCGGT";
  const oBA = "TTGGCCAATTGGCCA";
  const aUnique = "GATCTAGC";
  const bUnique = "CGATGCTA";
  const fragmentA = fromBlunt(oBA + aUnique + oAB);
  const fragmentBStoredReverse = reverseComplement(
    fromBlunt(oAB + bUnique + oBA),
  );

  const plan = planClone({
    strategy: "gibson",
    fragments: [fragmentA, fragmentBStoredReverse],
    minOverlap: 15,
  });

  assert.equal(plan.ok, true);
  assert.equal(plan.reason, undefined);
  assert.equal(plan.strategy, "gibson");
  assert.equal(plan.product.circular, true);
  assert.equal(length(plan.product), 46);
  assert.equal(plan.summary.product.length, 46);
  assert.equal(plan.summary.fragmentCount, 2);
  assert.equal(plan.summary.overlapCount, 2);
  assert.deepEqual(plan.order, [0, 1]);
  assert.deepEqual(plan.orientations, [1, -1]);
  assert.deepEqual(plan.overlaps, [
    { len: 15, seq: oAB },
    { len: 15, seq: oBA },
  ]);
  assert.deepEqual(
    plan.steps.map((step) => step.op),
    ["find-terminal-overlaps", "assemble-overlaps"],
  );
});

test("Golden Gate plan is scarless and includes Type IIS provenance", () => {
  const part1 = bsaIPart("AATG", "CCCAAATTT", "GCTT");
  const part2 = bsaIPart("GCTT", "GGGTTTAAA", "AATG");

  const plan = planClone({
    strategy: "goldenGate",
    parts: [part1, part2],
    enzyme: BsaI,
  });

  assert.equal(plan.ok, true);
  assert.equal(plan.reason, undefined);
  assert.equal(plan.strategy, "goldenGate");
  assert.equal(plan.product.circular, true);
  assert.equal(plan.product.watson, "AATGCCCAAATTTGCTTGGGTTTAAA");
  assert.equal(plan.summary.product.length, 26);
  assert.equal(plan.summary.partCount, 2);
  assert.equal(plan.summary.enzyme, "BsaI");
  assert.deepEqual(plan.summary.insertLengths, [13, 13]);
  assert.deepEqual(plan.order, [0, 1]);
  assert.deepEqual(plan.orientations, [1, 1]);
  assert.deepEqual(
    plan.steps.map((step) => step.op),
    ["type-iis-digest", "overhang-order", "scarless-ligate"],
  );
  assert.deepEqual(
    findCutSites(plan.product.watson, BsaI, { circular: true }),
    [],
  );
});

test("underlying failures are surfaced as ok:false without a product", () => {
  const part1 = bsaIPart("AATG", "CCCAAATTT", "GCTT");
  const incompatiblePart2 = bsaIPart("TTTT", "GGGTTTAAA", "AATG");

  const plan = planClone({
    strategy: "goldenGate",
    parts: [part1, incompatiblePart2],
    enzyme: BsaI,
  });

  assert.equal(plan.ok, false);
  assert.equal(plan.product, null);
  assert.deepEqual(plan.products, []);
  assert.match(plan.reason, /no compatible Type IIS overhang assembly/);
  assert.equal(plan.summary.product, null);
  assert.equal(plan.summary.productCount, 0);
  assert.deepEqual(
    plan.steps.map((step) => step.op),
    ["type-iis-digest", "overhang-order", "scarless-ligate"],
  );
});

test("unknown strategy is rejected with a clear reason", () => {
  const plan = planClone({ strategy: "gateway" });

  assert.equal(plan.ok, false);
  assert.equal(plan.product, null);
  assert.equal(plan.strategy, "gateway");
  assert.match(
    plan.reason,
    /strategy must be restriction, gibson, or goldenGate/,
  );
  assert.deepEqual(plan.steps, []);
});
