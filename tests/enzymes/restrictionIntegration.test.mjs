// End-to-end golden test for the restriction-site analysis pipeline that powers
// the editor's "Restriction sites" panel: the real curated ENZYMES dataset ->
// findCutSites -> restrictionSummary. Guards against regressions in the dataset,
// the scanner, or the aggregation working together.
import assert from "node:assert/strict";
import { test } from "node:test";

import { restrictionSummary } from "../../src/features/analysis/restrictionMap.js";
import { findCutSites } from "../../src/features/enzymes/findCutSites.js";
import ENZYMES from "../../src/features/enzymes/restrictionEnzymes.js";

const scan = (seq, circular = false) =>
  restrictionSummary(
    seq.length,
    ENZYMES.map((e) => ({
      name: e.name,
      positions: findCutSites(seq, e, { circular }),
    })),
  );

test("crafted sequence: EcoRI and BamHI are found as unique cutters", () => {
  // idx: TTTT(0-3) GAATTC(4-9) A*10(10-19) GGATCC(20-25) TTTT(26-29)
  // EcoRI G^AATTC -> cut at 4+1 = 5; BamHI G^GATCC -> cut at 20+1 = 21.
  const seq = "TTTT" + "GAATTC" + "AAAAAAAAAA" + "GGATCC" + "TTTT";
  const sum = scan(seq);
  const byName = Object.fromEntries(sum.enzymes.map((e) => [e.name, e]));
  assert.deepEqual(byName.EcoRI.positions, [5]);
  assert.deepEqual(byName.BamHI.positions, [21]);
  assert.ok(sum.uniqueCutters.includes("EcoRI"));
  assert.ok(sum.uniqueCutters.includes("BamHI"));
});

test("Type IIS BsaI cuts downstream of its site (GGTCTC(1/5))", () => {
  // GGTCTC at idx 5; top-strand cut is 1 nt past the 6 bp site -> 5+7 = 12.
  const seq = "AAAAA" + "GGTCTC" + "AAAAAAAAAAA";
  const sum = scan(seq);
  const bsa = sum.enzymes.find((e) => e.name === "BsaI");
  assert.deepEqual(bsa.positions, [12]);
});

test("a site spanning the origin is found only when circular", () => {
  // GAATTC split across the origin: "TTCxxxxxxGAA" -> GAA at end + TTC at start.
  const seq = "TTC" + "AAAAAAA" + "GAA"; // len 13; GAATTC wraps from idx 10
  assert.equal(
    scan(seq, true).enzymes.find((e) => e.name === "EcoRI").cutCount,
    1,
  );
  assert.equal(
    scan(seq, false).enzymes.find((e) => e.name === "EcoRI").cutCount,
    0,
  );
});

test("virtual digest: combining two enzymes yields the expected fragment sizes", async () => {
  const { fragmentSizes } = await import(
    "../../src/features/analysis/digestFragments.js"
  );
  // EcoRI GAATTC and BamHI GGATCC on a 40 bp linear sequence (from the earlier
  // crafted case): cuts at 5 and 21 -> fragments 5, 16, 19 (sorted desc 19,16,5).
  const seq = "TTTT" + "GAATTC" + "AAAAAAAAAA" + "GGATCC" + "TTTT"; // len 30
  const eco = findCutSites(
    seq,
    ENZYMES.find((e) => e.name === "EcoRI"),
    {},
  );
  const bam = findCutSites(
    seq,
    ENZYMES.find((e) => e.name === "BamHI"),
    {},
  );
  const sizes = fragmentSizes(seq.length, [...eco, ...bam], {
    circular: false,
  });
  // cuts 5 and 21 on len 30 -> [0,5),[5,21),[21,30) = 5,16,9 -> desc 16,9,5
  assert.deepEqual(sizes, [16, 9, 5]);
});
