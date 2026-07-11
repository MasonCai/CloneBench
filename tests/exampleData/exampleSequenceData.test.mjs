// Golden test for the built-in editor example sequence
// (src/exampleData/exampleSequenceData.jsx), loaded at /editor/example.
//
// Fixture source/license: pUC19, NCBI GenBank L09137.2 — a public reference DNA
// sequence (a nucleotide sequence is not itself copyrightable). No third-party
// Teselagen/OVE, SnapGene, or vendor content is bundled. The AmpR, lacZ-alpha,
// and MCS feature coordinates were derived directly from this sequence, so this
// test re-derives the CDS translations to guarantee they stay in-frame if the
// data is ever edited.
//
// Expected results (verified against the reference):
//   2686 bp, circular, GC 50.6%, name "pUC19".
//   AmpR  CDS 1625..2485 (rev strand) -> 286 aa, starts "MSIQHFRVAL" (TEM-1 bla).
//   lacZa CDS 145..468   (rev strand) -> 107 aa, starts "MTMITPSL"   (lacZ alpha).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const src = await readFile(
  new URL("../../src/exampleData/exampleSequenceData.jsx", import.meta.url),
  "utf8",
);
const seq = (src.match(/sequence:\s*"([acgt]+)"/) || [])[1] || "";

const comp = { a: "t", t: "a", g: "c", c: "g" };
const rc = (s) =>
  [...s]
    .reverse()
    .map((b) => comp[b])
    .join("");
const CODON = (() => {
  const bases = "TCAG";
  const aas =
    "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
  const m = {};
  let i = 0;
  for (const a of bases)
    for (const b of bases) for (const c of bases) m[a + b + c] = aas[i++];
  return m;
})();
const translate = (s) => {
  let p = "";
  for (let i = 0; i + 3 <= s.length; i += 3)
    p += CODON[s.slice(i, i + 3).toUpperCase()] ?? "X";
  return p;
};
// start/end are 0-based inclusive, matching the OVE feature convention.
const cds = (start, end, strand) => {
  const sub = seq.slice(start, end + 1);
  return translate(strand === -1 ? rc(sub) : sub);
};

test("example is pUC19, 2686 bp, and fully debranded", () => {
  assert.equal(seq.length, 2686, "sequence length");
  assert.match(src, /name:\s*"pUC19"/);
  assert.match(src, /size:\s*2686/);
  assert.match(src, /circular:\s*true/);
  assert.doesNotMatch(src, /teselagen_/i, "no teselagen_* metadata fields");
  const gc =
    ([...seq].filter((b) => b === "g" || b === "c").length / seq.length) * 100;
  assert.ok(Math.abs(gc - 50.6) < 0.2, `GC% ${gc.toFixed(1)}`);
});

test("AmpR and lacZ-alpha CDS features stay in-frame", () => {
  const amp = cds(1625, 2485, -1);
  assert.ok(amp.startsWith("MSIQHFRVAL"), `AmpR starts ${amp.slice(0, 12)}`);
  assert.equal(amp.replace(/\*$/, "").length, 286, "AmpR length");
  assert.ok(!amp.slice(0, -1).includes("*"), "no internal stop in AmpR");

  const lac = cds(145, 468, -1);
  assert.ok(lac.startsWith("MTMITPSL"), `lacZa starts ${lac.slice(0, 12)}`);
  assert.equal(lac.replace(/\*$/, "").length, 107, "lacZa length");
  assert.ok(!lac.slice(0, -1).includes("*"), "no internal stop in lacZa");
});
