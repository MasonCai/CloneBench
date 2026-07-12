// Golden tests for fastaTools.js.
//
// Fixture source/license: all FASTA snippets are synthetic hand-written examples
// for this test file (CC0/no third-party sequence content). No REBASE-derived
// enzyme data, pLannotate output, SnapGene private content, Apple font, or
// external sequence database content is bundled.
//
// Expected values are hand-derived from the documented FASTA conversion model:
// - DNA mode uppercases, maps U to T, and removes non-ACGTN characters with a
//   warning.
// - Writing wraps at an explicit line width and preserves id/description.
// - Reverse complement uses the existing analysis helper over A/C/G/T/N.
//
// Boundary coverage: multi-record parsing, lossy cleanup warnings, comments,
// wrapping, split file-name de-duplication, combine from text and object inputs,
// reverse complement export, no-header rejection, allowSingleSequence, duplicate
// ids, empty records, bad options, and stable no-throw failures.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  combineFasta,
  parseFasta,
  reverseComplementFasta,
  splitFastaByRecord,
  writeFasta,
} from "../../src/features/formats/fastaTools.js";

test("parses multi-record DNA FASTA with cleanup warnings", () => {
  const input = [
    ">plasmid one",
    "acg u",
    "tt-xn",
    "; comment",
    ">insert second record",
    "GGCC",
  ].join("\n");

  const parsed = parseFasta(input);

  assert.equal(parsed.ok, true, parsed.reason);
  assert.deepEqual(parsed.records, [
    {
      id: "plasmid",
      name: "plasmid",
      description: "one",
      sequence: "ACGTTTN",
      length: 7,
      index: 0,
    },
    {
      id: "insert",
      name: "insert",
      description: "second record",
      sequence: "GGCC",
      length: 4,
      index: 1,
    },
  ]);
  assert.equal(
    parsed.warnings.some((warning) => warning.includes("removed non-DNA")),
    true,
  );
  assert.equal(
    parsed.warnings.some((warning) => warning.includes("comment ignored")),
    true,
  );
});

test("writes deterministic wrapped FASTA", () => {
  const result = writeFasta(
    [
      {
        id: "plasmid",
        description: "one",
        sequence: "ACGTTTN",
      },
    ],
    { lineWidth: 4 },
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.text, ">plasmid one\nACGT\nTTN\n");
  assert.deepEqual(result.warnings, []);
});

test("splits FASTA records into unique safe file names", () => {
  const result = splitFastaByRecord(
    [">same first", "AAAA", ">same second", "CCCC"].join("\n"),
    { lineWidth: 10 },
  );

  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(
    result.files.map((file) => file.fileName),
    ["same.fasta", "same_2.fasta"],
  );
  assert.equal(result.files[0].text, ">same first\nAAAA\n");
  assert.equal(result.files[1].text, ">same second\nCCCC\n");
  assert.equal(
    result.warnings.some((warning) => warning.includes("duplicate FASTA id")),
    true,
  );
});

test("combines FASTA text and record inputs", () => {
  const result = combineFasta(
    [">alpha\nAAAA\n", { id: "beta", description: "object", sequence: "cccc" }],
    { lineWidth: 8 },
  );

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.text, ">alpha\nAAAA\n>beta object\nCCCC\n");
  assert.deepEqual(
    result.records.map((record) => [record.id, record.sequence]),
    [
      ["alpha", "AAAA"],
      ["beta", "CCCC"],
    ],
  );
  // Distinct ids -> no spurious duplicate warning.
  assert.equal(
    result.warnings.some((w) => /duplicate FASTA id/.test(w)),
    false,
  );
});

test("combineFasta warns about duplicate ids across inputs", () => {
  // Regression: combining two inputs that share an id used to silently produce
  // a FASTA with duplicate ids (a real downstream gotcha) because the reparse
  // that normalizes records discarded its own duplicate-id warning.
  const result = combineFasta([">x\nACGT", ">x\nGGGG"]);
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.text, ">x\nACGT\n>x\nGGGG\n");
  const dupWarnings = result.warnings.filter((w) =>
    /duplicate FASTA id: x/.test(w),
  );
  assert.equal(
    dupWarnings.length,
    1,
    `expected one dup warning: ${JSON.stringify(result.warnings)}`,
  );
});

test("reverse-complements every DNA FASTA record", () => {
  const result = reverseComplementFasta(">read\nATGCCN\n", {
    suffix: "_rev",
    lineWidth: 6,
  });

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.text, ">read_rev reverse complement of read\nNGGCAT\n");
  assert.deepEqual(result.records[0].sequence, "NGGCAT");
});

test("rejects no-header FASTA unless allowSingleSequence is explicit", () => {
  const rejected = parseFasta("atgc");
  assert.equal(rejected.ok, false);
  assert.match(rejected.reason, /no header/);

  const accepted = parseFasta("atgc", { allowSingleSequence: true });
  assert.equal(accepted.ok, true, accepted.reason);
  assert.deepEqual(accepted.records[0], {
    id: "sequence_1",
    name: "sequence_1",
    description: "",
    sequence: "ATGC",
    length: 4,
    index: 0,
  });
});

test("empty records and bad options fail without throwing", () => {
  const emptyRecord = parseFasta(">empty\n\n");
  assert.equal(emptyRecord.ok, false);
  assert.match(emptyRecord.reason, /no non-empty records/);
  assert.equal(
    emptyRecord.warnings.some((warning) => warning.includes("empty sequence")),
    true,
  );

  assert.match(writeFasta([], {}).reason, /at least one record/);
  assert.match(
    writeFasta([{ id: "x", sequence: "ATGC" }], { lineWidth: 0 }).reason,
    /lineWidth/,
  );
  assert.match(
    parseFasta(">x\nATGC", { alphabet: "rna" }).reason,
    /unsupported/,
  );
  assert.match(combineFasta([], {}).reason, /at least one input/);
});

test("protein and raw alphabets are deterministic alternatives", () => {
  const protein = parseFasta(">pep\nmk*12-zz\n", { alphabet: "protein" });
  assert.equal(protein.ok, true, protein.reason);
  assert.equal(protein.records[0].sequence, "MK*-ZZ");
  assert.equal(
    protein.warnings.some((warning) => warning.includes("non-protein")),
    true,
  );

  const raw = parseFasta(">raw\nac gu-x\n", { alphabet: "raw" });
  assert.equal(raw.ok, true, raw.reason);
  assert.equal(raw.records[0].sequence, "acgu-x");
});
