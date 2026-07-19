// Tests for Library batch import preflight.
//
// Fixture source/license: every sequence below is a synthetic, hand-written
// CC0 test record. No third-party, vendor, or private sequence is bundled.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DUPLICATE_NAME_STRATEGIES,
  planBatchImportNames,
  preflightSequenceFiles,
} from "../../src/features/library/batchSequenceImport.js";

const toOrigin = (sequence) =>
  `ORIGIN\n        1 ${sequence.toLowerCase()}\n//\n`;

const genbank = (name, sequence, circular = true) =>
  [
    `LOCUS       ${name.padEnd(16)} ${String(sequence.length).padStart(6)} bp    DNA     ${circular ? "circular" : "linear"} SYN 01-JAN-2026`,
    "FEATURES             Location/Qualifiers",
    "     misc_feature    2..5",
    '                     /label="synthetic_feature"',
    toOrigin(sequence),
  ].join("\n");

test("preflights GenBank plus multi-record FASTA and preserves source objects", async () => {
  const fastaBlob = Object.assign(
    new Blob([">alpha\nAAAACCCC\n>beta\nGGGGTTTT\n"], {
      type: "text/plain",
    }),
    { name: "batch.fasta" },
  );
  const gbSource = {
    name: "map.gbk",
    content: genbank("circular_map", "ATGCATGC", true),
  };

  const result = await preflightSequenceFiles([gbSource, fastaBlob]);

  assert.equal(result.summary.fileCount, 2);
  assert.equal(result.summary.recordCount, 3);
  assert.equal(result.summary.blockedFileCount, 0);
  assert.equal(result.summary.canImport, true);
  assert.equal(result.files[0].source, gbSource);
  assert.equal(result.files[1].source, fastaBlob);
  assert.deepEqual(
    result.records.map(({ name, length, circular, format }) => ({
      name,
      length,
      circular,
      format,
    })),
    [
      {
        name: "circular_map",
        length: 8,
        circular: true,
        format: "genbank",
      },
      { name: "alpha", length: 8, circular: false, format: "fasta" },
      { name: "beta", length: 8, circular: false, format: "fasta" },
    ],
  );
  assert.equal(result.records[0].parsedSequence.features.length, 1);
});

test("surfaces lossy parser warnings without exposing sequence in summaries", async () => {
  const result = await preflightSequenceFiles([
    { name: "lossy.fa", content: ">lossy\nACGTXACGT\n" },
  ]);

  assert.equal(result.summary.warningFileCount, 1);
  assert.equal(result.summary.warningRecordCount, 1);
  assert.equal(result.files[0].status, "warning");
  assert.equal(result.records[0].status, "warning");
  assert.equal(
    result.records[0].warnings.some((message) =>
      /Invalid character/i.test(message),
    ),
    true,
  );
  assert.equal("sequence" in result.summary, false);
});

test("blocks unsupported EMBL, unverified .dna, and unreadable inputs per file", async () => {
  let dnaRead = false;
  const result = await preflightSequenceFiles([
    {
      name: "record.embl",
      content:
        "ID   SYN; SV 1; linear; genomic DNA;\nSQ   Sequence 4 BP;\n     atgc 4\n//",
    },
    {
      name: "private.dna",
      text: async () => {
        dnaRead = true;
        return "binary must not be decoded";
      },
    },
    { name: "missing.gb" },
  ]);

  assert.equal(result.summary.blockedFileCount, 3);
  assert.equal(result.summary.recordCount, 0);
  assert.equal(result.summary.canImport, false);
  assert.equal(dnaRead, false);
  assert.deepEqual(
    result.files.map((file) => file.blockingErrors[0].code),
    ["format-unsupported", "format-unverified", "read-failed"],
  );
  assert.equal(result.files[0].format, "embl");
  assert.equal(result.files[1].format, "dna-binary");
});

test("keep-both resolves existing and within-batch duplicate names deterministically", () => {
  const plan = planBatchImportNames(
    [
      { id: "a", name: "Vector" },
      { id: "b", name: "vector" },
      { id: "c", name: "Other" },
    ],
    {
      existingNames: ["Vector", "Vector (2)"],
      strategy: DUPLICATE_NAME_STRATEGIES.KEEP_BOTH,
    },
  );

  assert.deepEqual(
    plan.entries.map(({ resolvedName, action, conflicts }) => ({
      resolvedName,
      action,
      conflicts,
    })),
    [
      {
        resolvedName: "Vector (3)",
        action: "rename",
        conflicts: ["existing"],
      },
      {
        resolvedName: "vector (4)",
        action: "rename",
        conflicts: ["existing", "batch"],
      },
      { resolvedName: "Other", action: "import", conflicts: [] },
    ],
  );
  assert.deepEqual(plan.summary, {
    recordCount: 3,
    importCount: 3,
    conflictCount: 2,
    renamedCount: 2,
    skippedCount: 0,
  });
});

test("skip excludes existing and within-batch duplicates without mutating records", () => {
  const records = [
    { id: "a", name: "New map" },
    { id: "b", name: "new map" },
    { id: "c", name: "Existing" },
  ];
  const plan = planBatchImportNames(records, {
    existingNames: ["existing"],
    strategy: DUPLICATE_NAME_STRATEGIES.SKIP,
  });

  assert.deepEqual(
    plan.entries.map(({ action, include }) => ({ action, include })),
    [
      { action: "import", include: true },
      { action: "skip", include: false },
      { action: "skip", include: false },
    ],
  );
  assert.equal(plan.summary.importCount, 1);
  assert.equal(plan.summary.skippedCount, 2);
  assert.deepEqual(records, [
    { id: "a", name: "New map" },
    { id: "b", name: "new map" },
    { id: "c", name: "Existing" },
  ]);
});

test("rejects an unknown duplicate strategy", () => {
  assert.throws(
    () => planBatchImportNames([], { strategy: "overwrite" }),
    /unsupported duplicate-name strategy/,
  );
});
