// Golden tests for formatFidelityAudit.js.
//
// Fixture source/license: every record in this file is synthetic, hand-authored
// for ibioflow tests (CC0/no third-party sequence content). No vendor sample,
// external database record, REBASE-derived data, pLannotate output, private
// application content, or Apple font is bundled.
//
// Expected values are hand-derived from the documented parser behavior pinned
// in tests/corpus/formatRoundTrip.test.mjs:
// - GenBank-family records preserve sequence, circularity, features, primers,
//   origin-crossing locations, reverse-complement strand, and ApE notes.
// - FASTA text round-trips sequence records, but FASTA export from annotated or
//   circular parsedSequence objects must be flagged as lossy.
// - Teselagen JSON is a single-record structured round-trip.
// - EMBL and binary .dna are explicit unsupported export paths, not silent
//   parser fallbacks.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatFidelityAudit,
  listFormatFidelityProfiles,
} from "../../src/features/formats/formatFidelityAudit.js";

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

const makeGenbank = (
  seq,
  { name = "synthetic", circular = true, features = [] } = {},
) => {
  const topology = circular ? "circular" : "linear";
  const header = `LOCUS       ${name.padEnd(16)} ${String(seq.length).padStart(6)} bp    DNA     ${topology} SYN 01-JAN-2026\n`;
  const featureLines = ["FEATURES             Location/Qualifiers\n"];
  for (const feature of features) {
    featureLines.push(
      `     ${feature.type.padEnd(15)} ${feature.loc}\n                     /label="${feature.label}"\n`,
    );
    for (const [key, value] of Object.entries(feature.notes || {})) {
      featureLines.push(`                     /${key}=${value}\n`);
    }
  }
  return `${header}${featureLines.join("")}${toOrigin(seq)}`;
};

const byId = (audit, id) => audit.checks.find((check) => check.id === id);

test("lists supported and intentionally unsupported format profiles", () => {
  const profiles = listFormatFidelityProfiles();

  assert.equal(
    profiles.some((profile) => profile.id === "genbank" && profile.supported),
    true,
  );
  assert.equal(
    profiles.some((profile) => profile.id === "fasta" && profile.supported),
    true,
  );
  assert.equal(
    profiles.some((profile) => profile.id === "embl" && !profile.supported),
    true,
  );
  assert.equal(
    profiles.some(
      (profile) => profile.id === "dna-binary" && !profile.supported,
    ),
    true,
  );
});

test("GenBank-family audit preserves circular origin-crossing features and primers", async () => {
  const gb = makeGenbank("atgc".repeat(1250), {
    features: [
      { type: "CDS", loc: "join(4900..5000,1..100)", label: "wrap" },
      { type: "misc_feature", loc: "complement(2000..2500)", label: "rc" },
      { type: "primer_bind", loc: "10..30", label: "p1" },
    ],
  });

  const audit = await formatFidelityAudit(gb, { format: "genbank" });

  assert.equal(audit.ok, true, audit.reason);
  assert.equal(audit.passed, true);
  assert.equal(audit.lossy, false);
  assert.deepEqual(audit.summary, {
    inputRecordCount: 1,
    outputRecordCount: 1,
    checkCount: 8,
    failedCheckCount: 0,
    warningCount: 0,
  });
  assert.equal(byId(audit, "record-1.sequence").passed, true);
  assert.equal(byId(audit, "record-1.circular").passed, true);
  assert.equal(byId(audit, "record-1.features").passed, true);
  assert.equal(byId(audit, "record-1.primers").passed, true);
});

test("Plasmidsaurus-style .gbk is audited through the GenBank path", async () => {
  const gbk = makeGenbank("atgcatacggattca".repeat(20), {
    name: "my_plasmid_PS",
    features: [
      { type: "primer_bind", loc: "5..24", label: "seq_primer" },
      { type: "CDS", loc: "50..150", label: "orf1" },
    ],
  });

  const audit = await formatFidelityAudit(gbk, {
    format: "plasmidsaurus-gbk",
  });

  assert.equal(audit.ok, true, audit.reason);
  assert.equal(audit.format, "plasmidsaurus-gbk");
  assert.equal(audit.passed, true);
  assert.equal(byId(audit, "record-1.feature-count").expected, 1);
  assert.equal(byId(audit, "record-1.primer-count").expected, 1);
});

test("ApE color qualifiers remain raw notes and are included in fidelity checks", async () => {
  const ape = makeGenbank("atgcatgc".repeat(8), {
    name: "ape_synth",
    features: [
      {
        type: "misc_feature",
        loc: "10..30",
        label: "colored",
        notes: {
          ApEinfo_fwdcolor: "#0000ff",
          ApEinfo_revcolor: "#ff0000",
        },
      },
    ],
  });

  const audit = await formatFidelityAudit(ape, { fileName: "fixture.ape" });

  assert.equal(audit.ok, true, audit.reason);
  assert.equal(audit.format, "ape");
  assert.equal(audit.passed, true);
  assert.deepEqual(
    byId(audit, "record-1.features").expected[0].notes.ApEinfo_fwdcolor,
    ["#0000ff"],
  );
});

test("FASTA text supports multi-record sequence round-trip", async () => {
  const audit = await formatFidelityAudit(">a\nAAAA\n>b\nCCCC\n", {
    format: "fasta",
    includeExportedText: true,
  });

  assert.equal(audit.ok, true, audit.reason);
  assert.equal(audit.passed, true);
  assert.equal(audit.lossy, false);
  assert.equal(audit.summary.inputRecordCount, 2);
  assert.equal(audit.summary.outputRecordCount, 2);
  assert.equal(byId(audit, "record-2.sequence").expected, "CCCC");
  assert.match(audit.exportedText, />a\|\|4\|linear/);
});

test("FASTA export from annotated circular parsedSequence is flagged as lossy", async () => {
  const parsedSequence = {
    name: "annotated",
    sequence: "ATGCATGC",
    circular: true,
    features: [
      {
        name: "ori",
        type: "rep_origin",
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

  const audit = await formatFidelityAudit(parsedSequence, { format: "fasta" });

  assert.equal(audit.ok, true, audit.reason);
  assert.equal(audit.passed, false);
  assert.equal(audit.lossy, true);
  assert.deepEqual(
    audit.checks.filter((check) => !check.passed).map((check) => check.id),
    [
      "record-1.circular",
      "record-1.feature-count",
      "record-1.primer-count",
      "record-1.features",
      "record-1.primers",
    ],
  );
  assert.equal(
    audit.warnings.some((warning) =>
      warning.includes("round-trip mismatch: record-1.circular"),
    ),
    true,
  );
});

test("Teselagen JSON audits one structured record without losing annotations", async () => {
  const record = {
    name: "json_synth",
    sequence: "ATGCATGC",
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

  const audit = await formatFidelityAudit(record, {
    format: "teselagen-json",
  });

  assert.equal(audit.ok, true, audit.reason);
  assert.equal(audit.passed, true);
  assert.equal(byId(audit, "record-1.features").passed, true);
});

test("unsupported EMBL and binary .dna paths return explicit reasons", async () => {
  const embl = [
    "ID   SYN; SV 1; circular; genomic DNA; STD; SYN; 60 BP.",
    "FT   CDS             1..60",
    "SQ   Sequence 60 BP;",
    "     atgcatgcat gcatgcatgc atgcatgcat gcatgcatgc atgcatgcat gcatgcatgc        60",
    "//",
  ].join("\n");

  const rejectedEmbl = await formatFidelityAudit(embl, {
    fileName: "fixture.embl",
  });
  assert.equal(rejectedEmbl.ok, false);
  assert.equal(rejectedEmbl.supported, false);
  assert.match(rejectedEmbl.reason, /EMBL/);

  const rejectedDna = await formatFidelityAudit("not-binary", {
    fileName: "fixture.dna",
  });
  assert.equal(rejectedDna.ok, false);
  assert.equal(rejectedDna.supported, false);
  assert.match(rejectedDna.reason, /\.dna export is unsupported/);
});

test("undetected and invalid input fail without throwing", async () => {
  const unknown = await formatFidelityAudit("not a recognizable format");
  assert.equal(unknown.ok, false);
  assert.match(unknown.reason, /unsupported or undetected/);

  const empty = await formatFidelityAudit("", { format: "genbank" });
  assert.equal(empty.ok, false);
  assert.match(empty.reason, /non-empty text/);
});
