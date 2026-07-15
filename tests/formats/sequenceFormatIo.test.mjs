// Golden tests for sequenceFormatIo.js.
//
// Fixture source/license: all sequence records are synthetic hand-written
// examples for this test file (CC0/no third-party sequence content). No vendor
// sample, external database record, REBASE-derived data, pLannotate output,
// private application content, or Apple font is bundled.
//
// Expected values are hand-derived from the T3 format policy and parser
// behavior already pinned in tests/corpus/formatRoundTrip.test.mjs:
// - GenBank-family text imports through structured parsers.
// - FASTA is accepted but exports rich records lossily.
// - Teselagen JSON is supported as structured single-record JSON.
// - EMBL and .dna are blocked here until verified support exists.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  detectSequenceFormat,
  exportSequenceRecord,
  listSequenceFormatProfiles,
  parseSequenceInput,
} from "../../src/features/formats/sequenceFormatIo.js";

const toOrigin = (seq) => {
  let out = "ORIGIN\n";
  for (let i = 0; i < seq.length; i += 60) {
    const groups = seq
      .slice(i, i + 60)
      .match(/.{1,10}/g)
      .join(" ");
    out += `${String(i + 1).padStart(9)} ${groups}\n`;
  }
  return `${out}//\n`;
};

const makeGenbank = (seq, { name = "synthetic", circular = true } = {}) => {
  const topology = circular ? "circular" : "linear";
  return [
    `LOCUS       ${name.padEnd(16)} ${String(seq.length).padStart(6)} bp    DNA     ${topology} SYN 01-JAN-2026`,
    "FEATURES             Location/Qualifiers",
    "     misc_feature    complement(5..12)",
    '                     /label="rc_feature"',
    "     primer_bind     2..8",
    '                     /label="p1"',
    toOrigin(seq),
  ].join("\n");
};

test("lists capability profiles with explicit unsupported and unverified states", () => {
  const profiles = listSequenceFormatProfiles();
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));

  assert.equal(byId.get("genbank").parseStatus, "supported");
  assert.equal(byId.get("genbank").exportStatus, "supported");
  assert.equal(byId.get("fasta").roundTrip, "lossy");
  assert.equal(byId.get("ape").roundTrip, "lossy");
  assert.equal(byId.get("embl").parseStatus, "unsupported");
  assert.equal(byId.get("dna-binary").parseStatus, "unverified");
  assert.equal(byId.get("dna-binary").exportStatus, "unsupported");
});

test("detects formats by explicit id, extension, and content", () => {
  assert.deepEqual(
    detectSequenceFormat("", { format: "gbk" }).format,
    "genbank",
  );
  assert.deepEqual(
    detectSequenceFormat("", { fileName: "sample.ape" }).format,
    "ape",
  );
  assert.deepEqual(
    detectSequenceFormat(
      "LOCUS       x 4 bp DNA linear SYN\nORIGIN\n1 atgc\n//\n",
      { fileName: "sample.ape" },
    ).format,
    "ape",
  );
  assert.deepEqual(detectSequenceFormat(">a\nATGC\n").format, "fasta");
  assert.deepEqual(
    detectSequenceFormat("LOCUS       x 4 bp DNA linear SYN\n").format,
    "genbank",
  );
  assert.equal(detectSequenceFormat("plain prose").ok, false);
});

test("content wins over a conflicting file-name extension (U31)", () => {
  // Regression: pasting a GenBank record while the (placeholder) file name
  // still carries a .fa/.fasta extension used to be mis-detected as FASTA and
  // lossily re-parsed. Unambiguous content markers must win over the extension.
  const genbank = "LOCUS       x 4 bp DNA linear SYN\nORIGIN\n1 atgc\n//\n";
  assert.equal(
    detectSequenceFormat(genbank, { fileName: "records.fa" }).format,
    "genbank",
  );
  // FASTA content in a .gb-named field is likewise FASTA.
  assert.equal(
    detectSequenceFormat(">a\nATGC\n", { fileName: "records.gb" }).format,
    "fasta",
  );
  // Explicit format still overrides everything.
  assert.equal(
    detectSequenceFormat(genbank, { fileName: "records.fa", format: "fasta" })
      .format,
    "fasta",
  );
  // Headerless content falls back to the extension (unchanged behavior).
  assert.equal(
    detectSequenceFormat("ACGTACGT", { fileName: "reads.fa" }).format,
    "fasta",
  );
});

test("parses GenBank text with features, primers, and topology", async () => {
  const parsed = await parseSequenceInput(makeGenbank("atgc".repeat(8)), {
    fileName: "fixture.gbk",
  });

  assert.equal(parsed.ok, true, parsed.reason);
  assert.equal(parsed.format, "genbank");
  assert.equal(parsed.lossy, false);
  assert.equal(parsed.records.length, 1);
  assert.equal(parsed.records[0].name, "synthetic");
  assert.equal(parsed.records[0].circular, true);
  assert.equal(parsed.records[0].features.length, 1);
  assert.equal(parsed.records[0].features[0].strand, -1);
  assert.equal(parsed.records[0].primers.length, 1);
});

test("parses multi-record FASTA and surfaces lossy cleanup warnings", async () => {
  const parsed = await parseSequenceInput(">a\nAAAA\n>b\nCCXCC\n", {
    fileName: "reads.fa",
  });

  assert.equal(parsed.ok, true, parsed.reason);
  assert.equal(parsed.format, "fasta");
  assert.equal(parsed.records.length, 2);
  assert.deepEqual(
    parsed.records.map((record) => [record.name, record.sequence]),
    [
      ["a", "AAAA"],
      ["b", "CCCC"],
    ],
  );
  assert.equal(parsed.lossy, true);
  assert.equal(
    parsed.warnings.some((warning) => /Invalid character/.test(warning)),
    true,
  );
});

test("ApE import warns that qualifier colors need visual review", async () => {
  const ape = makeGenbank("atgc".repeat(8), { name: "ape_synthetic" }).replace(
    '                     /label="rc_feature"',
    [
      '                     /label="rc_feature"',
      "                     /ApEinfo_fwdcolor=#0000ff",
      "                     /ApEinfo_revcolor=#ff0000",
    ].join("\n"),
  );
  const parsed = await parseSequenceInput(ape, { fileName: "fixture.ape" });

  assert.equal(parsed.ok, true, parsed.reason);
  assert.equal(parsed.format, "ape");
  assert.equal(parsed.lossy, true);
  assert.equal(parsed.records[0].features[0].color, undefined);
  assert.equal(
    parsed.warnings.some((warning) =>
      /not mapped to editor feature colors/.test(warning),
    ),
    true,
  );
});

test("exports GenBank, FASTA, and Teselagen JSON with explicit lossiness", async () => {
  const record = {
    name: "rich",
    sequence: "ATGCATGC",
    circular: true,
    features: [
      {
        name: "tag",
        type: "misc_feature",
        start: 1,
        end: 5,
        strand: 1,
      },
    ],
    primers: [
      {
        name: "p1",
        type: "primer_bind",
        start: 2,
        end: 6,
        strand: 1,
      },
    ],
  };

  const genbank = exportSequenceRecord(record, { format: "genbank" });
  assert.equal(genbank.ok, true, genbank.reason);
  assert.equal(genbank.lossy, false);
  assert.equal(genbank.fileExtension, "gb");
  assert.match(genbank.text, /LOCUS/);

  const fasta = exportSequenceRecord(record, { format: "fasta" });
  assert.equal(fasta.ok, true, fasta.reason);
  assert.equal(fasta.lossy, true);
  assert.equal(fasta.fileExtension, "fasta");
  assert.match(fasta.warnings[0], /drops topology/);
  assert.match(fasta.text, />rich\|\|8\|circular/);

  const json = exportSequenceRecord(record, { format: "teselagen-json" });
  assert.equal(json.ok, true, json.reason);
  assert.equal(json.lossy, false);
  assert.equal(json.fileExtension, "json");

  const reparsedJson = await parseSequenceInput(json.text, {
    fileName: "rich.json",
  });
  assert.equal(reparsedJson.ok, true, reparsedJson.reason);
  assert.equal(reparsedJson.records[0].features.length, 1);
});

test("protein FASTA export can opt out of DNA annotation-loss warning", () => {
  const protein = exportSequenceRecord(
    {
      name: "pep",
      sequence: "MKT",
      circular: true,
      features: [{ name: "ignored" }],
      primers: [],
    },
    { format: "fasta", sequenceKind: "protein" },
  );

  assert.equal(protein.ok, true, protein.reason);
  assert.equal(protein.lossy, false);
  assert.deepEqual(protein.warnings, []);
});

test("blocks unsupported EMBL and unverified .dna instead of silent fallback", async () => {
  const embl = [
    "ID   SYN; SV 1; circular; genomic DNA; STD; SYN; 60 BP.",
    "FT   CDS             1..60",
    "SQ   Sequence 60 BP;",
    "     atgcatgcat gcatgcatgc atgcatgcat gcatgcatgc atgcatgcat gcatgcatgc        60",
    "//",
  ].join("\n");

  const rejectedEmbl = await parseSequenceInput(embl, {
    fileName: "fixture.embl",
  });
  assert.equal(rejectedEmbl.ok, false);
  assert.match(rejectedEmbl.reason, /EMBL import is unsupported/);

  const rejectedDna = await parseSequenceInput("binary-placeholder", {
    fileName: "fixture.dna",
  });
  assert.equal(rejectedDna.ok, false);
  assert.match(rejectedDna.reason, /\.dna import is unverified/);

  const dnaExport = exportSequenceRecord(
    { name: "x", sequence: "ATGC" },
    { format: "dna" },
  );
  assert.equal(dnaExport.ok, false);
  assert.match(dnaExport.reason, /\.dna export is unsupported/);
});

test("rejects empty, unknown, and malformed export inputs with clear reasons", async () => {
  const empty = await parseSequenceInput("", { fileName: "x.gb" });
  assert.equal(empty.ok, false);
  assert.match(empty.reason, /non-empty text/);

  const unknown = await parseSequenceInput("plain prose");
  assert.equal(unknown.ok, false);
  assert.match(unknown.reason, /unsupported or undetected/);

  const badExport = exportSequenceRecord({}, { format: "genbank" });
  assert.equal(badExport.ok, false);
  assert.match(badExport.reason, /sequence string/);

  const unknownExport = exportSequenceRecord(
    { sequence: "ATGC" },
    { format: "embl" },
  );
  assert.equal(unknownExport.ok, false);
  assert.match(unknownExport.reason, /EMBL export is unsupported/);
});
