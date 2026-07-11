// Integration tests for the T9 real-parser adapter (node --test).
//
// These exercise the REAL @teselagen/bio-parsers through the adapter and into
// the verdict engine for text formats. Full synthetic AB1 binary coverage lives
// in ab1SyntheticFixtures.test.mjs; this file keeps a malformed-input dispatch
// guard as well.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import { jsonToGenbank } from "@teselagen/bio-parsers";

import {
  parseAndVerify,
  parseSequencingFile,
  parseSequencingFiles,
} from "../../src/features/sequencing/parseSequencingFiles.js";
import { VERDICT } from "../../src/features/sequencing/verifySequencing.js";

const REF_SEQ = "ATGCATGCTTAGCCGGATCCAAGCTTGGTACCGAGCTCGGATCCACTAG"; // 49 bp
// A valid GenBank reference built from the same library (exercises anyToJson's
// GenBank path on a real record).
const gbkRef = {
  name: "ref.gb",
  content: jsonToGenbank({ sequence: REF_SEQ, circular: true, name: "design" }),
};
const fastaRead = (name, seq) => ({
  name: `${name}.fasta`,
  content: `>${name}\n${seq}\n`,
});

test("parseSequencingFile parses a GenBank reference into one record", async () => {
  const records = await parseSequencingFile(gbkRef);
  assert.equal(records.length, 1);
  assert.equal(records[0].name, "design");
  assert.equal(records[0].circular, true);
  assert.equal(records[0].sequence.toUpperCase(), REF_SEQ);
  assert.equal(records[0].success, true);
});

test("parseSequencingFile expands a multi-record FASTA of reads", async () => {
  const multi = {
    name: "reads.fasta",
    content: `>r1\n${REF_SEQ}\n>r2\n${REF_SEQ.slice(0, 24)}\n`,
  };
  const records = await parseSequencingFile(multi);
  assert.equal(records.length, 2);
  assert.deepEqual(
    records.map((r) => r.name),
    ["r1", "r2"],
  );
});

test("parseSequencingFiles pairs reference (first record) + flattened reads", async () => {
  const { referenceFile, readFiles } = await parseSequencingFiles({
    reference: gbkRef,
    reads: [fastaRead("sangerF", REF_SEQ), fastaRead("sangerR", REF_SEQ)],
  });
  assert.equal(referenceFile.name, "design");
  assert.equal(readFiles.length, 2);
});

test("parseAndVerify: GenBank ref + matching FASTA read -> PASS", async () => {
  const result = await parseAndVerify(
    { reference: gbkRef, reads: [fastaRead("clean", REF_SEQ)] },
    { circular: true },
  );
  assert.equal(result.verdict, VERDICT.PASS);
  assert.equal(result.variants.length, 0);
  assert.equal(result.evidence.coverage, 1);
  assert.equal(result.importReport.blocked, false);
});

test("parseAndVerify: a read carrying an SNV -> FAIL with the variant", async () => {
  const mutated = REF_SEQ.slice(0, 20) + "G" + REF_SEQ.slice(21); // pos 20 A->G
  const result = await parseAndVerify(
    { reference: gbkRef, reads: [fastaRead("mut", mutated)] },
    { circular: true },
  );
  assert.equal(result.verdict, VERDICT.FAIL);
  assert.equal(result.variants.length, 1);
  assert.equal(result.variants[0].type, "snv");
  assert.equal(result.variants[0].refPos, 20);
});

test("parseAndVerify: a lossy read surfaces the same lossy warning as a library import", async () => {
  // An invalid base (Z) is stripped by the parser, which emits the shared
  // "Invalid character(s) detected and removed" message.
  const lossy = REF_SEQ.slice(0, 10) + "Z" + REF_SEQ.slice(10);
  const result = await parseAndVerify(
    { reference: gbkRef, reads: [fastaRead("lossy", lossy)] },
    { circular: true },
  );
  assert.equal(result.importReport.anyLossy, true);
  const readReport = result.importReport.reads[0];
  assert.equal(readReport.lossy, true);
  assert.equal(readReport.severity, "warning");
  // The Z is dropped, leaving the clean reference sequence -> still PASS.
  assert.equal(result.verdict, VERDICT.PASS);
});

test("a missing/blocked reference does not throw and reports blocked", async () => {
  const result = await parseAndVerify(
    { reference: null, reads: [fastaRead("orphan", REF_SEQ)] },
    { circular: true },
  );
  assert.equal(result.importReport.blocked, true);
  assert.equal(result.verdict, VERDICT.PASS_WITH_WARNINGS);
});

test(".ab1 input is dispatched to the chromatogram parser", async () => {
  // A bogus 4-byte buffer can't be a real ABIF directory, so ab1ToJson rejects
  // — which confirms the extension routed to the binary parser, not anyToJson.
  await assert.rejects(
    parseSequencingFile({
      name: "trace.ab1",
      content: Buffer.from([0, 0, 0, 0]),
    }),
  );
});
