// Golden tests for genbankRoundTripAudit.js.
//
// Fixture source/license: all GenBank strings are synthetic records authored
// for this test file (CC0/no third-party sequence content). No public database,
// vendor sample, REBASE-derived data, SnapGene private content, pLannotate
// output, or Apple font is bundled.
//
// Expected values are hand-derived from @teselagen/bio-parsers behavior already
// documented in tests/corpus/formatRoundTrip.test.mjs: GenBank parse/export/
// parse should preserve sequence, topology, feature coordinates, origin-
// crossing locations, and primer_bind records routed through .primers. Invalid
// origin characters are parser-cleaned and must make the audit lossy even when
// the cleaned record is round-trip stable.
import assert from "node:assert/strict";
import { test } from "node:test";

import { genbankRoundTripAudit } from "../../src/features/formats/genbankRoundTripAudit.js";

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

const makeGenbank = (seq, { circular = true, features = [] } = {}) => {
  const topology = circular ? "circular" : "linear";
  const header = `LOCUS       synthetic         ${String(seq.length).padStart(6)} bp    DNA     ${topology} SYN 01-JAN-2026\n`;
  const featureLines = ["FEATURES             Location/Qualifiers\n"];
  for (const feature of features) {
    featureLines.push(
      `     ${feature.type.padEnd(15)} ${feature.loc}\n                     /label="${feature.label}"\n`,
    );
  }
  return `${header}${featureLines.join("")}${toOrigin(seq)}`;
};

const PLASMID_SEQ = "atgc".repeat(1250);
const PLASMID_GB = makeGenbank(PLASMID_SEQ, {
  circular: true,
  features: [
    { type: "CDS", loc: "join(4900..5000,1..100)", label: "wrap" },
    { type: "misc_feature", loc: "complement(2000..2500)", label: "rc" },
    { type: "primer_bind", loc: "10..30", label: "p1" },
  ],
});

test("passes a circular GenBank record with origin-crossing feature and primer", async () => {
  const audit = await genbankRoundTripAudit(PLASMID_GB);

  assert.equal(audit.ok, true);
  assert.equal(audit.passed, true);
  assert.equal(audit.lossy, false);
  assert.deepEqual(audit.stages, {
    parseSuccess: true,
    exportSuccess: true,
    reparseSuccess: true,
  });
  assert.deepEqual(audit.summary, {
    name: "synthetic",
    sequenceLength: 5000,
    circular: true,
    featureCount: 2,
    primerCount: 1,
    checkCount: 7,
    failedCheckCount: 0,
    warningCount: 0,
  });
  assert.deepEqual(
    audit.checks.map((check) => [check.id, check.passed]),
    [
      ["sequence", true],
      ["circular", true],
      ["feature-count", true],
      ["primer-count", true],
      ["features", true],
      ["primers", true],
      ["lossy-import-messages", true],
    ],
  );
});

test("marks invalid-character cleanup as lossy even if cleaned record round-trips", async () => {
  const lossyGb = makeGenbank("atgczatgc", { circular: false });
  const audit = await genbankRoundTripAudit(lossyGb);

  assert.equal(audit.ok, true);
  assert.equal(audit.passed, false);
  assert.equal(audit.lossy, true);
  assert.equal(audit.summary.sequenceLength, 8);
  assert.equal(audit.summary.failedCheckCount, 1);
  assert.ok(
    audit.messages.some((message) => /Invalid character/.test(message)),
  );
  assert.deepEqual(
    audit.checks.filter((check) => !check.passed).map((check) => check.id),
    ["lossy-import-messages"],
  );
});

test("accepts a parsedSequence object and audits export/reparse stability", async () => {
  const parsedSequence = {
    name: "manual",
    sequence: "atgcatgc",
    circular: false,
    features: [
      {
        name: "tag",
        type: "misc_feature",
        start: 1,
        end: 5,
        strand: 1,
      },
    ],
    primers: [],
  };

  const audit = await genbankRoundTripAudit(parsedSequence);

  assert.equal(audit.ok, true);
  assert.equal(audit.passed, true);
  assert.equal(audit.summary.name, "manual");
  assert.equal(audit.summary.sequenceLength, 8);
  assert.equal(audit.summary.featureCount, 1);
  assert.equal(audit.summary.primerCount, 0);
});

test("rejects unsupported EMBL-like input through the GenBank parser", async () => {
  const embl = [
    "ID   SYN; SV 1; circular; genomic DNA; STD; SYN; 60 BP.",
    "FT   CDS             1..60",
    "SQ   Sequence 60 BP;",
    "     atgcatgcat gcatgcatgc atgcatgcat gcatgcatgc atgcatgcat gcatgcatgc        60",
    "//",
  ].join("\n");

  const audit = await genbankRoundTripAudit(embl);

  assert.equal(audit.ok, false);
  assert.equal(audit.passed, false);
  assert.match(audit.reason, /initial GenBank parse failed/);
});

test("rejects empty and non-record inputs with explicit reasons", async () => {
  const empty = await genbankRoundTripAudit("");
  assert.equal(empty.ok, false);
  assert.match(empty.reason, /empty input/);

  const bad = await genbankRoundTripAudit({ sequence: "ATGC" });
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /GenBank text or parsedSequence/);
});
