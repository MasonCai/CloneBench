// Generate the synthetic sequencing-verification corpus (v0.2 / T9 acceptance).
//
// Emits tests/corpus/sequencing-verdicts.json: a documented set of
// (reference, reads) scenarios whose CORRECT verdict is known BY CONSTRUCTION
// (we introduce the mutations), independent of the verdict engine. The golden
// test (tests/corpus/sequencingVerdict.test.mjs) runs verifySequencing on each
// and asserts it reproduces the hand-specified verdict + variants, with a
// regression misjudgment rate of 0.
//
// Reads are derived here with a tiny inline reverse-complement so the corpus
// DATA never depends on the module under test. Deterministic (no RNG): re-run
// `node scripts/corpus/build-sequencing-corpus.mjs` to regenerate identically.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(
  here,
  "..",
  "..",
  "tests",
  "corpus",
  "sequencing-verdicts.json",
);

// 60 bp non-repetitive synthetic reference (common cloning landmarks).
const REF = "ATGCGTACCGGATTCAAGCTTGGATCCGAGCTCGAGTCTAGAGGGCCCATCGATACGTAA";

const COMP = { A: "T", T: "A", C: "G", G: "C" };
const rc = (s) =>
  s
    .split("")
    .reverse()
    .map((b) => COMP[b])
    .join("");
// Circular slice: `len` bases of `ref` starting at `start`, wrapping the origin.
const cyc = (ref, start, len) => {
  let out = "";
  for (let i = 0; i < len; i++) out += ref[(start + i) % ref.length];
  return out;
};
const sub = (s, i, base) => s.slice(0, i) + base + s.slice(i + 1);
const ins = (s, i, bases) => s.slice(0, i) + bases + s.slice(i);
const del = (s, i, n) => s.slice(0, i) + s.slice(i + n);

const scenarios = [];
const add = (s) => scenarios.push(s);

// 1. Clean read fully covering a circular reference -> PASS.
add({
  id: "clone-pass-full",
  description: "Single perfect read spanning the whole circular reference.",
  edgeCase: "baseline pass",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: REF }],
  expected: {
    verdict: "PASS",
    variantCount: 0,
    variantsByType: { snv: 0, insertion: 0, deletion: 0 },
    coverage: 1,
  },
});

// 2. Forward + reverse-complement reads that together cover everything -> PASS.
add({
  id: "clone-pass-tworead-rc",
  description:
    "A forward read and a reverse-complement read jointly cover the reference.",
  edgeCase: "reverse-complement strand; full coverage from two reads",
  circular: true,
  reference: REF,
  reads: [
    { id: "fwd", sequence: cyc(REF, 0, 40) },
    { id: "rev", sequence: rc(cyc(REF, 20, 40)) },
  ],
  expected: {
    verdict: "PASS",
    variantCount: 0,
    variantsByType: { snv: 0, insertion: 0, deletion: 0 },
    coverage: 1,
  },
});

// 3. One substitution -> FAIL with a single SNV at a known position.
add({
  id: "clone-fail-snv",
  description:
    "Read identical to the reference except one substitution at position 30 (C->A).",
  edgeCase: "single SNV",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: sub(REF, 30, "A") }],
  expected: {
    verdict: "FAIL",
    variantCount: 1,
    variantsByType: { snv: 1, insertion: 0, deletion: 0 },
    variants: [{ type: "snv", refPos: 30, ref: "C", read: "A" }],
  },
});

// 4. Two-base insertion -> FAIL with one insertion.
add({
  id: "clone-fail-insertion",
  description: "Read with a 2 bp insertion (GG) before reference position 25.",
  edgeCase: "affine insertion",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: ins(REF, 25, "GG") }],
  expected: {
    verdict: "FAIL",
    variantCount: 1,
    variantsByType: { snv: 0, insertion: 1, deletion: 0 },
    variants: [{ type: "insertion", refPos: 25, bases: "GG" }],
  },
});

// 5. Two-base deletion -> FAIL with one deletion.
add({
  id: "clone-fail-deletion",
  description: "Read missing 2 bp at reference positions 15-16.",
  edgeCase: "affine deletion",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: del(REF, 15, 2) }],
  expected: {
    verdict: "FAIL",
    variantCount: 1,
    variantsByType: { snv: 0, insertion: 0, deletion: 1 },
    variants: [{ type: "deletion", refPos: 15, bases: REF.slice(15, 17) }],
  },
});

// 6. Substitution + deletion in one read -> FAIL with two variants.
add({
  id: "clone-fail-multi",
  description:
    "Read carrying both an SNV (pos 30) and a 2 bp deletion (pos 15-16).",
  edgeCase: "multiple variants in one read",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: del(sub(REF, 30, "A"), 15, 2) }],
  expected: {
    verdict: "FAIL",
    variantCount: 2,
    variantsByType: { snv: 1, insertion: 0, deletion: 1 },
  },
});

// 7. Origin-crossing read, clean, full length -> PASS.
add({
  id: "cross-origin-pass",
  description:
    "Full-length read starting at position 45, wrapping the origin, no errors.",
  edgeCase: "origin crossing; full coverage",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: cyc(REF, 45, 60) }],
  expected: {
    verdict: "PASS",
    variantCount: 0,
    variantsByType: { snv: 0, insertion: 0, deletion: 0 },
    coverage: 1,
    crossesOrigin: true,
  },
});

// 8. Origin-crossing read with an SNV exactly at the origin (ref position 0).
add({
  id: "cross-origin-fail-snv",
  description:
    "Origin-wrapping read with a substitution at reference position 0 (A->C).",
  edgeCase: "variant coordinate exactly at the origin",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: sub(cyc(REF, 45, 60), 15, "C") }], // read idx 15 -> ref (45+15)%60 = 0
  expected: {
    verdict: "FAIL",
    variantCount: 1,
    variantsByType: { snv: 1, insertion: 0, deletion: 0 },
    variants: [{ type: "snv", refPos: 0, ref: "A", read: "C" }],
  },
});

// 9. Clean read covering only half the reference -> PASS_WITH_WARNINGS.
add({
  id: "partial-coverage-warn",
  description:
    "Clean read covering positions 0-30 only; no variants but coverage incomplete.",
  edgeCase: "incomplete coverage warning",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: cyc(REF, 0, 30) }],
  expected: {
    verdict: "PASS_WITH_WARNINGS",
    variantCount: 0,
    variantsByType: { snv: 0, insertion: 0, deletion: 0 },
    coverage: 0.5,
  },
});

// 10. One clean read + one off-target read -> PASS_WITH_WARNINGS, off-target unaligned.
add({
  id: "offtarget-warn",
  description:
    "A perfect read plus an unrelated off-target read that does not align.",
  edgeCase: "off-target read reported, not failed",
  circular: true,
  reference: REF,
  reads: [
    { id: "ontarget", sequence: REF },
    { id: "offtarget", sequence: "TTTTGGGGCCCCAAAATTTTGGGGCCCCAAAATTTTGGGG" },
  ],
  expected: {
    verdict: "PASS_WITH_WARNINGS",
    variantCount: 0,
    variantsByType: { snv: 0, insertion: 0, deletion: 0 },
    coverage: 1,
    unalignedReads: ["offtarget"],
  },
});

// 11. Linear reference, clean read -> PASS (no false origin crossing).
add({
  id: "linear-pass",
  description: "Linear reference with a perfect full-length read.",
  edgeCase: "linear topology",
  circular: false,
  reference: REF,
  reads: [{ id: "r1", sequence: REF }],
  expected: {
    verdict: "PASS",
    variantCount: 0,
    variantsByType: { snv: 0, insertion: 0, deletion: 0 },
    coverage: 1,
    crossesOrigin: false,
  },
});

// 12. Reverse-complement read carrying an SNV -> FAIL on the minus strand,
//     variant reported in forward reference coordinates.
add({
  id: "rc-fail-snv",
  description:
    "Minus-strand read (positions 10-49) with a substitution at reference position 25 (C->A).",
  edgeCase: "reverse-complement strand variant coordinate",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: rc(sub(cyc(REF, 10, 40), 15, "A")) }], // fwd idx 15 -> ref 25
  expected: {
    verdict: "FAIL",
    variantCount: 1,
    variantsByType: { snv: 1, insertion: 0, deletion: 0 },
    variants: [{ type: "snv", refPos: 25, ref: "C", read: "A" }],
  },
});

// 13. Deletion inside a homopolymer run (GGG at 42-44) -> FAIL; the call is
//     ambiguous within the run and the engine pins the leftmost position.
add({
  id: "homopolymer-deletion",
  description:
    "One base deleted from the GGG homopolymer run at reference positions 42-44.",
  edgeCase:
    "affine deletion inside a homopolymer; deterministic leftmost tie-break",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: del(REF, 43, 1) }],
  expected: {
    verdict: "FAIL",
    variantCount: 1,
    variantsByType: { snv: 0, insertion: 0, deletion: 1 },
    variants: [{ type: "deletion", refPos: 42, bases: "G" }],
  },
});

// 14. Read LONGER than the reference (full 60 bp + 20 bp wrap = 80 bp), clean.
add({
  id: "over-length-read",
  description:
    "Clean read longer than the reference (80 bp over a 60 bp circular reference).",
  edgeCase: "read longer than the reference; wraps the origin once",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: cyc(REF, 0, 80) }],
  expected: {
    verdict: "PASS",
    variantCount: 0,
    variantsByType: { snv: 0, insertion: 0, deletion: 0 },
    coverage: 1,
    crossesOrigin: true,
  },
});

// 15. Insertion whose coordinate is at the origin (between ref 59 and 0).
add({
  id: "cross-origin-insertion",
  description: "Origin-wrapping read with a 2 bp insertion (GG) at the origin.",
  edgeCase: "insertion coordinate at the origin (refPos 0)",
  circular: true,
  reference: REF,
  reads: [{ id: "r1", sequence: ins(cyc(REF, 50, 60), 10, "GG") }],
  expected: {
    verdict: "FAIL",
    variantCount: 1,
    variantsByType: { snv: 0, insertion: 1, deletion: 0 },
    variants: [{ type: "insertion", refPos: 0, bases: "GG" }],
  },
});

// 16. Two reads, one clean and one with an SNV -> FAIL, variant attributed to
//     the right read (any bad read among clean ones fails the verdict).
add({
  id: "multiread-one-variant",
  description:
    "Two reads covering the reference; one clean, one with an SNV at position 30.",
  edgeCase:
    "per-read variant attribution; one bad read fails the whole verdict",
  circular: true,
  reference: REF,
  reads: [
    { id: "clean", sequence: REF },
    { id: "mut", sequence: sub(REF, 30, "A") },
  ],
  expected: {
    verdict: "FAIL",
    variantCount: 1,
    variantsByType: { snv: 1, insertion: 0, deletion: 0 },
    variants: [{ type: "snv", refPos: 30, ref: "C", read: "A", readId: "mut" }],
  },
});

const payload = {
  $schema: "sequencing-verdict-corpus@1",
  source: "synthetic (generated by scripts/corpus/build-sequencing-corpus.mjs)",
  license: "CC0 / none — synthetic, no third-party sequence content",
  reference: { length: REF.length },
  note: "Verdicts known by construction; the engine must reproduce them. Real Plasmidsaurus/Sanger samples (clone-pass-001, clone-fail-*) land in tests/corpus/fixtures/ when authorized.",
  scenarios,
};

writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n");
console.log(`wrote ${scenarios.length} scenarios -> ${OUT}`);
