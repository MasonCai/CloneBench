// Golden tests for simulatePcr.js.
//
// Fixture source/license: all templates are synthetic, project-authored DNA
// strings for this test file (CC0/no third-party sequence content). No REBASE,
// pLannotate, SnapGene private content, Apple font, or external primer database
// is bundled.
//
// Expected values are hand-derived from the engine contract:
// - coordinates are 0-based half-open on the forward template;
// - forward primer binds the forward strand and extends rightward;
// - reverse primer is provided 5'->3' and binds where its reverse complement
//   matches the forward template;
// - product length is forward-binding start through reverse-binding end, or the
//   equivalent clockwise path on circular templates;
// - Tm metadata is nearestNeighborTm under default NN conditions.
//
// Boundary coverage: exact linear product, circular product crossing the origin,
// repeated off-target products, missing binding, and nonproductive orientation.
import assert from "node:assert/strict";
import { test } from "node:test";

import { reverseComplement } from "../../src/features/analysis/codonTable.js";
import { nearestNeighborTm } from "../../src/features/analysis/nnTm.js";
import { simulatePcr } from "../../src/features/primers/simulatePcr.js";

const LEFT_FLANK = "TTGACCGTACGATCGTACGCTAGCTGACGATCGTACGCTG";
const TARGET = "ATGAAACCCGGGTTTAAACCCGGGAAATTTCCCGGGAAATTTCCCGGG";
const RIGHT_FLANK = "CGATCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAAT";
const TEMPLATE = LEFT_FLANK + TARGET + RIGHT_FLANK;
const FORWARD = "GCTAGCTGACGATCGTACGCTG";
const REVERSE = "CGATCGTACGCTAACGTACGATCG";
const REVERSE_TEMPLATE = reverseComplement(REVERSE);
const EXPECTED_AMPLICON =
  "GCTAGCTGACGATCGTACGCTGATGAAACCCGGGTTTAAACCCGGGAAATTTCCCGGGAAATTTCCCGGGCGATCGTACGTTAGCGTACGATCG";

const circularSlice = (seq, start, len) => {
  let out = "";
  for (let i = 0; i < len; i++) {
    out += seq[(((start + i) % seq.length) + seq.length) % seq.length];
  }
  return out;
};

test("predicts one exact linear PCR product with NN primer metadata", () => {
  const result = simulatePcr(TEMPLATE, {
    forward: FORWARD,
    reverse: REVERSE,
  });

  assert.equal(result.reason, undefined);
  assert.equal(result.products.length, 1);
  assert.equal(result.summary.productCount, 1);
  const [product] = result.products;
  assert.equal(product.sequence, EXPECTED_AMPLICON);
  assert.equal(product.start, 18);
  assert.equal(product.end, 112);
  assert.equal(product.length, 94);
  assert.equal(product.circular, false);
  assert.deepEqual(result.warnings, []);

  assert.equal(product.forwardBinding.start, 18);
  assert.equal(product.forwardBinding.end, 40);
  assert.equal(product.forwardBinding.strand, 1);
  assert.equal(product.forwardBinding.tm, 60.5);
  assert.equal(product.forwardBinding.tm, nearestNeighborTm(FORWARD));
  assert.equal(product.forwardBinding.gc, 59.1);
  assert.equal(product.reverseBinding.start, 88);
  assert.equal(product.reverseBinding.end, 112);
  assert.equal(product.reverseBinding.strand, -1);
  assert.equal(product.reverseBinding.templateSeq, REVERSE_TEMPLATE);
  assert.equal(product.reverseBinding.tm, 60.3);
  assert.equal(product.reverseBinding.tm, nearestNeighborTm(REVERSE));
  assert.equal(product.reverseBinding.gc, 54.2);
});

test("supports a circular PCR product that crosses the origin", () => {
  const prefix = FORWARD.slice(-5);
  const suffix = FORWARD.slice(0, -5);
  const circularTemplate = prefix + TARGET + RIGHT_FLANK + suffix;

  const result = simulatePcr(
    circularTemplate,
    { forward: FORWARD, reverse: REVERSE },
    { circular: true },
  );

  assert.equal(result.reason, undefined);
  assert.equal(result.products.length, 1);
  const [product] = result.products;
  assert.equal(product.start, 94);
  assert.equal(product.end, 77);
  assert.equal(product.length, 94);
  assert.equal(product.circular, true);
  assert.ok(product.start > product.end, "product wraps the origin");
  assert.deepEqual(product.warnings, ["product crosses circular origin"]);
  assert.equal(product.sequence, EXPECTED_AMPLICON);
  assert.equal(
    product.sequence,
    circularSlice(circularTemplate, product.start, product.length),
  );
  assert.equal(product.forwardBinding.start, 94);
  assert.equal(product.forwardBinding.end, 5);
  assert.equal(product.reverseBinding.start, 53);
  assert.equal(product.reverseBinding.end, 77);
});

test("reports repeated primer binding as off-target multiple products", () => {
  const spacer = "TTTTGGGGCCCCAAAATTTT";
  const duplicatedTemplate = EXPECTED_AMPLICON + spacer + EXPECTED_AMPLICON;

  const result = simulatePcr(
    duplicatedTemplate,
    { forward: FORWARD, reverse: REVERSE },
    { maxAmpliconLength: EXPECTED_AMPLICON.length },
  );

  assert.equal(result.reason, undefined);
  assert.equal(result.products.length, 2);
  assert.equal(result.summary.forwardBindingCount, 2);
  assert.equal(result.summary.reverseBindingCount, 2);
  assert.deepEqual(
    result.products.map((product) => product.length),
    [94, 94],
  );
  assert.ok(
    result.warnings.some((warning) => /forward primer binds 2/.test(warning)),
  );
  assert.ok(
    result.warnings.some((warning) => /reverse primer binds 2/.test(warning)),
  );
  assert.ok(
    result.warnings.some((warning) => /multiple PCR products/.test(warning)),
  );
});

test("invalid maxProducts falls back to the default instead of dropping all products", () => {
  // Regression: maxProducts as NaN (empty UI field parsed to NaN) or an
  // explicit undefined made Math.max(1, Math.trunc(NaN)) NaN, so slice(0, NaN)
  // returned zero products for a valid PCR. Invalid caps fall back to the
  // default; a valid cap still truncates.
  const spacer = "TTTTGGGGCCCCAAAATTTT";
  const duplicatedTemplate = EXPECTED_AMPLICON + spacer + EXPECTED_AMPLICON;
  const run = (extra) =>
    simulatePcr(
      duplicatedTemplate,
      { forward: FORWARD, reverse: REVERSE },
      { maxAmpliconLength: EXPECTED_AMPLICON.length, ...extra },
    );

  assert.equal(run({}).products.length, 2);
  assert.equal(run({ maxProducts: Number.NaN }).products.length, 2);
  assert.equal(run({ maxProducts: undefined }).products.length, 2);
  assert.equal(
    run({ maxProducts: Number.parseInt("", 10) }).products.length,
    2,
  );

  const capped = run({ maxProducts: 1 });
  assert.equal(capped.products.length, 1);
  assert.ok(
    capped.warnings.some((warning) => /truncated at maxProducts/.test(warning)),
  );
});

test("invalid maxAmpliconLength falls back to the default instead of rejecting all products", () => {
  // Regression: an empty "Max amplicon" field read as Number("") === 0 (or a
  // negative/NaN value) made `length > 0` true for every product, so a valid
  // PCR reported "no productive orientation". A non-positive cap falls back to
  // the default; a valid cap still filters by length.
  const spacer = "TTTTGGGGCCCCAAAATTTT";
  const template = EXPECTED_AMPLICON + spacer + EXPECTED_AMPLICON;
  const run = (extra) =>
    simulatePcr(template, { forward: FORWARD, reverse: REVERSE }, extra);

  for (const bad of [
    { maxAmpliconLength: 0 },
    { maxAmpliconLength: -5 },
    { maxAmpliconLength: Number.NaN },
  ]) {
    const result = run(bad);
    assert.equal(
      result.reason,
      undefined,
      `${JSON.stringify(bad)} should not fail`,
    );
    assert.ok(
      result.products.length >= 1,
      `${JSON.stringify(bad)} should still find products`,
    );
  }

  // A valid cap still filters by length (excludes the long origin-spanning
  // product, keeping the two exact-amplicon hits).
  assert.equal(
    run({ maxAmpliconLength: EXPECTED_AMPLICON.length }).products.length,
    2,
  );
});

test("missing primer binding returns a clear reason and no products", () => {
  const result = simulatePcr(TEMPLATE, {
    forward: FORWARD,
    reverse: "CGATCGTACGCTAACGTACGATCC",
  });

  assert.equal(result.products.length, 0);
  assert.equal(result.summary.forwardBindingCount, 1);
  assert.equal(result.summary.reverseBindingCount, 0);
  assert.match(result.reason, /reverse primer has no exact binding site/);
});

test("nonproductive linear orientation is rejected instead of faking a product", () => {
  const template = REVERSE_TEMPLATE + "AACCGGTTAACCGGTTAA" + FORWARD;

  const result = simulatePcr(template, {
    forward: FORWARD,
    reverse: REVERSE,
  });

  assert.equal(result.products.length, 0);
  assert.equal(result.summary.forwardBindingCount, 1);
  assert.equal(result.summary.reverseBindingCount, 1);
  assert.match(result.reason, /no primer pair has a productive orientation/);
});
