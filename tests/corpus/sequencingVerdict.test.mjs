// Sequencing-verification golden corpus (v0.2 / T9 acceptance, node --test).
//
// Loads tests/corpus/sequencing-verdicts.json (built by
// scripts/corpus/build-sequencing-corpus.mjs) and asserts the verdict engine
// reproduces each scenario's known-by-construction verdict + variants, with a
// regression misjudgment rate of 0. Real Plasmidsaurus/Sanger samples
// (clone-pass-001, clone-fail-*) extend this set once authorized.
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  VERDICT,
  verifySequencing,
} from "../../src/features/sequencing/verifySequencing.js";
import { loadJson } from "./loadCorpus.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const corpus = loadJson(join(here, "sequencing-verdicts.json"));

// Every expected verdict must be a real engine verdict (guards typos).
const KNOWN = new Set(Object.values(VERDICT));

const run = (sc) =>
  verifySequencing(sc.reference, sc.reads, { circular: sc.circular });

// One expected variant matches a result variant if every specified field equals.
const variantMatches = (expected, actual) =>
  Object.keys(expected).every((k) => expected[k] === actual[k]);

for (const sc of corpus.scenarios) {
  test(`verdict corpus: ${sc.id} (${sc.edgeCase})`, () => {
    assert.ok(
      KNOWN.has(sc.expected.verdict),
      `bad expected verdict in ${sc.id}`,
    );
    const result = run(sc);

    assert.equal(result.verdict, sc.expected.verdict, "verdict");
    assert.equal(
      result.evidence.variantCount,
      sc.expected.variantCount,
      "variantCount",
    );
    assert.deepEqual(
      result.evidence.variantsByType,
      sc.expected.variantsByType,
      "variantsByType",
    );

    if (sc.expected.coverage !== undefined) {
      assert.equal(result.evidence.coverage, sc.expected.coverage, "coverage");
    }
    if (sc.expected.unalignedReads !== undefined) {
      assert.deepEqual(
        result.evidence.unalignedReads,
        sc.expected.unalignedReads,
        "unalignedReads",
      );
    }
    if (sc.expected.crossesOrigin !== undefined) {
      const aligned = result.reads.find((r) => r.aligned);
      assert.equal(
        aligned?.crossesOrigin,
        sc.expected.crossesOrigin,
        "crossesOrigin",
      );
    }
    // Each fully-specified expected variant must appear in the called variants.
    for (const expV of sc.expected.variants ?? []) {
      assert.ok(
        result.variants.some((v) => variantMatches(expV, v)),
        `missing expected variant ${JSON.stringify(expV)} in ${sc.id}; got ${JSON.stringify(result.variants)}`,
      );
    }
  });
}

// The acceptance gate: across the whole regression set, the verdict
// misjudgment rate must be exactly 0.
test("regression misjudgment rate is 0", () => {
  const misjudged = corpus.scenarios
    .filter((sc) => run(sc).verdict !== sc.expected.verdict)
    .map((sc) => sc.id);
  assert.deepEqual(
    misjudged,
    [],
    `misjudged scenarios: ${misjudged.join(", ")}`,
  );
  console.log(
    `sequencing verdict corpus: ${corpus.scenarios.length}/${corpus.scenarios.length} verdicts correct (0 misjudged)`,
  );
});
