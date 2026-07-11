// Golden tests for the T9 verification verdict engine (node --test).
// Synthetic reference + derived reads so PASS / FAIL / PASS_WITH_WARNINGS and
// the evidence are hand-derivable.
import assert from "node:assert/strict";
import { test } from "node:test";

import { reverseComplement } from "../../src/features/sequencing/circularAlign.js";
import {
  VERDICT,
  verifySequencing,
} from "../../src/features/sequencing/verifySequencing.js";

const REF = "TGCAGTACCGTTAGCATGGCCAATTGGACCTAGCGTAATCGGATCCAA"; // 48 bp

test("PASS: a full-coverage perfect read, no variants", () => {
  const r = verifySequencing(REF, REF, { circular: true });
  assert.equal(r.verdict, VERDICT.PASS);
  assert.equal(r.variants.length, 0);
  assert.equal(r.evidence.coverage, 1);
  assert.equal(r.evidence.alignedReads, 1);
});

test("PASS: two reads (one reverse-complement) covering the whole reference", () => {
  const reads = [
    { id: "fwd", sequence: REF.slice(0, 30) },
    { id: "rev", sequence: reverseComplement(REF.slice(24)) },
  ];
  const r = verifySequencing(REF, reads, { circular: true });
  assert.equal(r.evidence.coverage, 1);
  assert.equal(r.verdict, VERDICT.PASS);
});

test("FAIL: a read carrying an SNV", () => {
  const read = REF.slice(0, 24);
  const mut =
    read.slice(0, 10) + (read[10] === "A" ? "C" : "A") + read.slice(11);
  const r = verifySequencing(REF, mut, { circular: true });
  assert.equal(r.verdict, VERDICT.FAIL);
  assert.equal(r.evidence.variantsByType.snv, 1);
  assert.equal(r.variants[0].type, "snv");
  assert.equal(r.variants[0].readId, "read-1");
});

test("FAIL: a read carrying a deletion", () => {
  const read = REF.slice(0, 12) + REF.slice(14, 36); // 2 bp deleted at 12
  const r = verifySequencing(REF, read, { circular: true });
  assert.equal(r.verdict, VERDICT.FAIL);
  assert.equal(r.evidence.variantsByType.deletion, 1);
});

test("PASS_WITH_WARNINGS: clean read but incomplete coverage", () => {
  const read = REF.slice(0, 24); // covers only half, no variants
  const r = verifySequencing(REF, read, { circular: true });
  assert.equal(r.verdict, VERDICT.PASS_WITH_WARNINGS);
  assert.equal(r.variants.length, 0);
  assert.ok(r.evidence.coverage < 1);
});

test("PASS_WITH_WARNINGS: an off-target read that does not align", () => {
  // A read sharing no real homology with REF -> identity below minAlignable.
  const reads = [
    { id: "ontarget", sequence: REF }, // full coverage, clean
    { id: "offtarget", sequence: "GGGGCCCCGGGGCCCCGGGGCCCCGGGGCCCC" },
  ];
  const r = verifySequencing(REF, reads, { circular: true });
  assert.equal(r.verdict, VERDICT.PASS_WITH_WARNINGS);
  assert.equal(r.variants.length, 0);
  assert.deepEqual(r.evidence.unalignedReads, ["offtarget"]);
});

test("empty / missing reads are reported, not crashed", () => {
  const r = verifySequencing(REF, [{ id: "blank", sequence: "" }], {
    circular: true,
  });
  assert.equal(r.evidence.alignedReads, 0);
  assert.deepEqual(r.evidence.unalignedReads, ["blank"]);
  assert.equal(r.verdict, VERDICT.PASS_WITH_WARNINGS);
});

test("a defined falsy read id (0) is preserved, not auto-renamed", () => {
  const reads = [
    { id: 0, sequence: REF.slice(0, 24) },
    { id: 1, sequence: REF.slice(24) },
  ];
  const r = verifySequencing(REF, reads, { circular: true });
  assert.deepEqual(
    r.reads.map((x) => x.id),
    [0, 1],
  );
});

test("non-string reference or read sequence throws (not silent empty)", () => {
  assert.throws(() => verifySequencing(12345, REF), TypeError);
  assert.throws(
    () => verifySequencing(REF, [{ id: "n", sequence: 12345 }]),
    TypeError,
  );
});
