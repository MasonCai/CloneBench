// B-v1: "Verify against my library map" path. Exercises the new
// referenceFromLibrary + parseReadsAndVerify wiring end-to-end — read FASTA is
// parsed by the real bio-parser, the reference comes pre-parsed from a library
// record, and both feed the SAME pure verdict engine as the file path. This
// guards that pairing reads to a library reference produces the identical
// verdict the engine already gives for file references.

import assert from "node:assert/strict";
import test from "node:test";

import {
  classifySequencingFiles,
  parseReadsAndVerify,
  referenceFromLibrary,
} from "../../src/features/sequencing/parseSequencingFiles.js";

// Deterministic, non-repetitive reference (a homopolymer/repeat would align
// ambiguously and make the assertion flaky).
const makeSeq = (n) => {
  const bases = "ACGT";
  let out = "";
  let x = 7;
  for (let i = 0; i < n; i += 1) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    out += bases[x % 4];
  }
  return out;
};

const REF = makeSeq(80);
const readFasta = (name, seq) => ({
  name: `${name}.fasta`,
  content: `>${name}\n${seq}`,
});

test("referenceFromLibrary builds a trusted, parsed reference object", () => {
  const ref = referenceFromLibrary({
    name: "pUC19",
    sequence: "acgt",
    circular: false,
  });
  assert.equal(ref.success, true);
  assert.equal(ref.name, "pUC19");
  assert.equal(ref.circular, false);
  assert.deepEqual(ref.messages, []);
});

test("parseReadsAndVerify: full-length matching read vs library map -> PASS", async () => {
  const reference = referenceFromLibrary({
    name: "pTest",
    sequence: REF,
    circular: true,
  });
  const result = await parseReadsAndVerify(
    reference,
    [readFasta("read1", REF)],
    { circular: true },
  );
  assert.equal(result.verdict, "PASS");
  assert.equal(result.evidence.variantCount, 0);
  assert.equal(result.evidence.alignedReads, 1);
  assert.equal(result.importReport.blocked, false);
});

test("parseReadsAndVerify: a single SNV read vs library map -> FAIL (one snv)", async () => {
  const reference = referenceFromLibrary({
    name: "pTest",
    sequence: REF,
    circular: true,
  });
  const mutated =
    REF.slice(0, 40) + (REF[40] === "A" ? "C" : "A") + REF.slice(41);
  const result = await parseReadsAndVerify(
    reference,
    [readFasta("read1", mutated)],
    { circular: true },
  );
  assert.equal(result.verdict, "FAIL");
  assert.equal(result.evidence.variantsByType.snv, 1);
});

test("classifySequencingFiles: first GenBank is the reference, rest are reads", () => {
  const out = classifySequencingFiles([
    { name: "design.gbk" },
    { name: "sanger1.ab1" },
    { name: "reads.fastq" },
  ]);
  assert.equal(out.reference.name, "design.gbk");
  assert.deepEqual(
    out.reads.map((r) => r.name),
    ["sanger1.ab1", "reads.fastq"],
  );
});

test("classifySequencingFiles: no GenBank -> all reads, no reference", () => {
  const out = classifySequencingFiles([
    { name: "a.fasta" },
    { name: "b.fastq" },
  ]);
  assert.equal(out.reference, null);
  assert.equal(out.reads.length, 2);
});

test("classifySequencingFiles: extra GenBank files fall through to reads", () => {
  const out = classifySequencingFiles([
    { name: "ref1.gb" },
    { name: "ref2.gb" },
  ]);
  assert.equal(out.reference.name, "ref1.gb");
  assert.deepEqual(
    out.reads.map((r) => r.name),
    ["ref2.gb"],
  );
});

test("classifySequencingFiles: tolerates empty / junk input", () => {
  assert.deepEqual(classifySequencingFiles([]), { reference: null, reads: [] });
  assert.deepEqual(classifySequencingFiles(undefined), {
    reference: null,
    reads: [],
  });
});
