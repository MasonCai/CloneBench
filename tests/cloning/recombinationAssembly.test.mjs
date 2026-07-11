// Golden tests for recombinationAssembly.js.
//
// Fixture source/license: all recombination sites and parts are synthetic DNA
// strings authored for this test file (CC0/no third-party sequence content).
// No commercial recombination system names, vendor site libraries, REBASE data,
// pLannotate output, SnapGene private content, or Apple font is bundled.
//
// Expected values are hand-derived from the documented generic site geometry:
// - each adjacent junction keeps one copy of the shared caller-supplied site;
// - circular products drop the closing terminal site duplicate;
// - reverse-complemented stored parts may be oriented by the engine;
// - failures report explicit reasons for missing sites, ambiguous orders, and
//   duplicate caller site definitions.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  fromBlunt,
  length,
  reverseComplement,
} from "../../src/features/cloning/dseq.js";
import { recombinationAssembly } from "../../src/features/cloning/recombinationAssembly.js";

const S1 = "AAGGTTCC";
const S2 = "CCGGAATT";
const S3 = "TTCCAAGG";
const SITES = [
  { name: "RS1", sequence: S1 },
  { name: "RS2", sequence: S2 },
  { name: "RS3", sequence: S3 },
];

test("assembles three caller-supplied recombination-site parts into a circular product", () => {
  const parts = [
    S3 + "AAAACCCC" + S1,
    S1 + "GGGGTTTT" + S2,
    S2 + "CCCCAAAA" + S3,
  ];
  const result = recombinationAssembly(parts, SITES);

  assert.equal(result.reason, undefined);
  assert.equal(result.product.circular, true);
  assert.equal(length(result.product), 48);
  assert.equal(
    result.product.watson,
    S3 + "AAAACCCC" + S1 + "GGGGTTTT" + S2 + "CCCCAAAA",
  );
  assert.deepEqual(result.order, [0, 1, 2]);
  assert.deepEqual(result.orientations, [1, 1, 1]);
  assert.deepEqual(result.junctions, [
    { pos: 16, site: "RS1", seq: S1, leftPart: 0, rightPart: 1 },
    { pos: 32, site: "RS2", seq: S2, leftPart: 1, rightPart: 2 },
    { pos: 0, site: "RS3", seq: S3, leftPart: 2, rightPart: 0 },
  ]);
});

test("orients a reverse-complemented stored part when terminal sites become unique", () => {
  const forwardPart1 = fromBlunt(S1 + "GGGGTTTT" + S2);
  const result = recombinationAssembly(
    [
      fromBlunt(S3 + "AAAACCCC" + S1),
      reverseComplement(forwardPart1),
      fromBlunt(S2 + "CCCCAAAA" + S3),
    ],
    SITES,
  );

  assert.equal(result.reason, undefined);
  assert.equal(result.product.circular, true);
  assert.deepEqual(result.order, [0, 1, 2]);
  assert.deepEqual(result.orientations, [1, -1, 1]);
  assert.equal(
    result.product.watson,
    S3 + "AAAACCCC" + S1 + "GGGGTTTT" + S2 + "CCCCAAAA",
  );
});

test("supports linear site assembly without forcing closure", () => {
  const result = recombinationAssembly(
    [S1 + "AAAACCCC" + S2, S2 + "GGGGTTTT" + S3],
    SITES,
    { circular: false },
  );

  assert.equal(result.reason, undefined);
  assert.equal(result.product.circular, false);
  assert.equal(length(result.product), 40);
  assert.equal(result.product.watson, S1 + "AAAACCCC" + S2 + "GGGGTTTT" + S3);
  assert.deepEqual(result.order, [0, 1]);
  assert.deepEqual(result.junctions, [
    { pos: 16, site: "RS2", seq: S2, leftPart: 0, rightPart: 1 },
  ]);
});

test("rejects missing closure and missing terminal sites with explicit reasons", () => {
  const noClosure = recombinationAssembly(
    [S1 + "AAAA" + S2, S2 + "CCCC" + S3],
    SITES,
    { circular: true },
  );
  assert.equal(noClosure.product, null);
  assert.match(noClosure.reason, /no closed compatible site order/);

  const missingSite = recombinationAssembly(
    [S1 + "AAAA" + S2, "NNNN" + "CCCC" + S3],
    SITES,
    { circular: false },
  );
  assert.equal(missingSite.product, null);
  assert.match(
    missingSite.reason,
    /part 1 does not have unique terminal sites/,
  );
});

test("rejects ambiguous orders instead of guessing between equivalent site paths", () => {
  const result = recombinationAssembly(
    [S1 + "AAAA" + S2, S1 + "CCCC" + S2, S2 + "GGGG" + S1, S2 + "TTTT" + S1],
    SITES,
  );

  assert.equal(result.product, null);
  assert.match(result.reason, /site order is ambiguous/);
});

test("rejects duplicate caller site definitions and invalid inputs", () => {
  const duplicate = recombinationAssembly(
    [S1 + "AAAA" + S2, S2 + "CCCC" + S1],
    [
      { name: "RS1", sequence: S1 },
      { name: "RS1", sequence: S2 },
    ],
  );
  assert.equal(duplicate.product, null);
  assert.match(duplicate.reason, /duplicate site/);

  const noParts = recombinationAssembly([], SITES);
  assert.equal(noParts.product, null);
  assert.match(noParts.reason, /parts must be/);

  const onePart = recombinationAssembly([S1 + "AAAA" + S1], SITES);
  assert.equal(onePart.product, null);
  assert.match(onePart.reason, /at least two parts/);

  const noSites = recombinationAssembly(
    [S1 + "AAAA" + S2, S2 + "CCCC" + S1],
    [],
  );
  assert.equal(noSites.product, null);
  assert.match(noSites.reason, /at least one valid site/);
});
