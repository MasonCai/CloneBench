// Format round-trip golden tests (node --test) for milestone T3 "core formats".
//
// Proves the ACTUAL import/export fidelity of @teselagen/bio-parsers (the parser
// the OVE editor uses) and pins the known-lossy edges so regressions surface.
// All inputs are SYNTHETIC, authored for ibioflow (no third-party sequence
// content) — public-domain-equivalent. Findings are recorded in
// docs/FORMAT_FIDELITY.md.
//
// API note: genbankToJson / fastaToJson / jsonTo* are SYNCHRONOUS and return an
// array of { success, messages, parsedSequence }; anyToJson returns a Promise of
// that array. We `await` every parser call so the suite is correct either way.
// The package is CommonJS — import the default and destructure (named ESM
// imports are not reliably detected for this package).
import assert from "node:assert/strict";
import { test } from "node:test";

import bioParsers from "@teselagen/bio-parsers";

const {
  genbankToJson,
  jsonToGenbank,
  fastaToJson,
  jsonToFasta,
  jsonToJsonString,
  anyToJson,
} = bioParsers;

const parseOne = async (fn, input, opts) => (await fn(input, opts))[0];
const byName = (list, name) => (list ?? []).find((f) => f.name === name);

// --- synthetic GenBank builder -------------------------------------------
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
  const topo = circular ? "circular" : "linear";
  const header = `LOCUS       synthetic         ${String(seq.length).padStart(6)} bp    DNA     ${topo} SYN 01-JAN-2026\n`;
  const feat = ["FEATURES             Location/Qualifiers\n"];
  for (const f of features) {
    feat.push(
      `     ${f.type.padEnd(15)} ${f.loc}\n                     /label="${f.label}"\n`,
    );
  }
  return header + feat.join("") + toOrigin(seq);
};

// A 5 kb circular plasmid with an origin-crossing CDS, a reverse-complement
// feature, and a primer (which the parser routes to .primers, not .features).
const PLASMID_SEQ = "atgc".repeat(1250);
const PLASMID_GB = makeGenbank(PLASMID_SEQ, {
  circular: true,
  features: [
    { type: "CDS", loc: "join(4900..5000,1..100)", label: "wrap" },
    { type: "misc_feature", loc: "complement(2000..2500)", label: "rc" },
    { type: "primer_bind", loc: "10..30", label: "p1" },
  ],
});

// --- GenBank --------------------------------------------------------------
test("GenBank: import preserves circularity, origin-crossing, and strand", async () => {
  const { success, parsedSequence: ps } = await parseOne(
    genbankToJson,
    PLASMID_GB,
  );
  assert.ok(success);
  assert.equal(ps.circular, true);
  assert.equal(ps.sequence.length, 5000);

  const wrap = byName(ps.features, "wrap");
  assert.ok(wrap, "origin-crossing CDS should be a feature");
  assert.ok(wrap.start > wrap.end, "origin-crossing feature has start > end");
  assert.equal(wrap.start, 4899);
  assert.equal(wrap.end, 99);
  assert.deepEqual(
    wrap.locations.map((l) => [l.start, l.end]),
    [
      [4899, 4999],
      [0, 99],
    ],
  );

  const rc = byName(ps.features, "rc");
  assert.equal(rc.strand, -1, "complement(...) feature is minus strand");
});

test("GenBank: primer_bind routes to .primers, not .features (trap guard)", async () => {
  const { parsedSequence: ps } = await parseOne(genbankToJson, PLASMID_GB);
  assert.ok(byName(ps.primers, "p1"), "primer should be in .primers");
  assert.equal(
    byName(ps.features, "p1"),
    undefined,
    "primer must NOT be in .features",
  );
});

test("GenBank: parse -> serialize -> parse is round-trip stable", async () => {
  const { parsedSequence: a } = await parseOne(genbankToJson, PLASMID_GB);
  const { parsedSequence: b } = await parseOne(genbankToJson, jsonToGenbank(a));
  assert.equal(b.sequence, a.sequence);
  assert.equal(b.circular, a.circular);
  assert.equal(b.features.length, a.features.length);
  const wa = byName(a.features, "wrap");
  const wb = byName(b.features, "wrap");
  assert.deepEqual([wb.start, wb.end], [wa.start, wa.end]);
  assert.deepEqual(
    wb.locations.map((l) => [l.start, l.end]),
    wa.locations.map((l) => [l.start, l.end]),
  );
});

// --- FASTA ----------------------------------------------------------------
test("FASTA: multi-record import yields one record per sequence", async () => {
  // The whole header (after '>') becomes the name — a space is NOT a
  // name/description delimiter (only '|' is). Use clean headers here.
  const fasta = ">a\nAAAA\n>b\nCCCC\n>c\nGGGG\n";
  const records = await fastaToJson(fasta);
  assert.equal(records.length, 3);
  assert.deepEqual(
    records.map((r) => r.parsedSequence.name),
    ["a", "b", "c"],
  );
  assert.equal(records[1].parsedSequence.sequence.toUpperCase(), "CCCC");
});

test("FASTA: round-trip LOSES circularity (documented lossiness)", async () => {
  const { parsedSequence: ps } = await parseOne(genbankToJson, PLASMID_GB);
  assert.equal(ps.circular, true);
  const { parsedSequence: back } = await parseOne(fastaToJson, jsonToFasta(ps));
  assert.equal(back.sequence.toLowerCase(), ps.sequence.toLowerCase());
  assert.equal(
    back.circular,
    false,
    "FASTA cannot carry topology; circularity is lost",
  );
});

// --- Teselagen JSON -------------------------------------------------------
test("Teselagen JSON: lossless round-trip for sequence, circularity, features", async () => {
  const { parsedSequence: ps } = await parseOne(genbankToJson, PLASMID_GB);
  const jsonStr = jsonToJsonString(ps);
  // Import is extension-gated: anyToJson only treats input as TG-JSON for a
  // *.json fileName, otherwise it misroutes to the FASTA parser.
  const { success, parsedSequence: back } = await parseOne(anyToJson, jsonStr, {
    fileName: "fixture.json",
  });
  assert.ok(success);
  assert.equal(back.sequence, ps.sequence);
  assert.equal(back.circular, ps.circular);
  assert.equal(back.features.length, ps.features.length);
  const wa = byName(ps.features, "wrap");
  const wb = byName(back.features, "wrap");
  assert.deepEqual([wb.start, wb.end], [wa.start, wa.end]);
});

// --- ApE (.ape) -----------------------------------------------------------
// ApE is a GenBank dialect: its /ApEinfo_*color qualifiers are kept as raw note
// keys but are NOT auto-mapped to feature.color — a documented lossy edge that
// downstream color handling must read explicitly (see docs/FORMAT_FIDELITY.md).
const APE_SEQ = "atgcatgc".repeat(8);
const APE_GB =
  `LOCUS       ape_synth                 ${APE_SEQ.length} bp ds-DNA     circular     24-JUN-2026\n` +
  "FEATURES             Location/Qualifiers\n" +
  "     misc_feature    10..30\n" +
  '                     /label="colored"\n' +
  "                     /ApEinfo_fwdcolor=#0000ff\n" +
  "                     /ApEinfo_revcolor=#ff0000\n" +
  toOrigin(APE_SEQ);

test("ApE: ApEinfo color stays in notes (not feature.color) and survives round-trip", async () => {
  const { success, parsedSequence: ps } = await parseOne(genbankToJson, APE_GB);
  assert.ok(success);
  assert.equal(ps.circular, true);
  const feat = byName(ps.features, "colored");
  assert.ok(feat, "ApE misc_feature should parse");
  assert.ok(
    feat.notes.ApEinfo_fwdcolor,
    "ApEinfo_fwdcolor preserved as a note",
  );
  assert.equal(
    feat.color,
    undefined,
    "library does NOT auto-map ApEinfo color",
  );

  const { parsedSequence: back } = await parseOne(
    genbankToJson,
    jsonToGenbank(ps),
  );
  assert.equal(back.sequence, ps.sequence);
  const backFeat = byName(back.features, "colored");
  assert.deepEqual(
    backFeat.notes.ApEinfo_fwdcolor,
    feat.notes.ApEinfo_fwdcolor,
  );
});

// --- Plasmidsaurus .gbk ---------------------------------------------------
// GenBank dialect (name_PS, "DEFINITION .", lowercase bases, primer_bind). The
// key vendor format for v0.2 sequencing verification, so pin that it imports
// and round-trips through the GenBank path.
const PS_SEQ = "atgcatacggattca".repeat(20); // 300 bp lowercase
const PS_GB =
  `LOCUS       my_plasmid_PS         ${PS_SEQ.length} bp DNA     circular SYN 24-JUN-2026\n` +
  "DEFINITION  .\n" +
  "FEATURES             Location/Qualifiers\n" +
  "     primer_bind     5..24\n" +
  '                     /label="seq_primer"\n' +
  "     CDS             50..150\n" +
  '                     /label="orf1"\n' +
  toOrigin(PS_SEQ);

test("Plasmidsaurus .gbk: dialect imports and round-trips (name_PS, lowercase, primer)", async () => {
  const { success, parsedSequence: ps } = await parseOne(genbankToJson, PS_GB);
  assert.ok(success);
  assert.equal(ps.name, "my_plasmid_PS");
  assert.equal(ps.circular, true);
  assert.equal(
    ps.sequence,
    ps.sequence.toLowerCase(),
    "lowercase bases preserved",
  );
  assert.ok(byName(ps.primers, "seq_primer"), "primer_bind routes to .primers");
  assert.ok(byName(ps.features, "orf1"), "CDS stays in .features");

  const { parsedSequence: back } = await parseOne(
    genbankToJson,
    jsonToGenbank(ps),
  );
  assert.equal(back.sequence, ps.sequence);
  assert.equal(back.circular, ps.circular);
  assert.equal(back.features.length, ps.features.length);
  assert.equal((back.primers || []).length, (ps.primers || []).length);
});

// --- SnapGene .dna --------------------------------------------------------
test("SnapGene .dna: read parser exists, but there is NO writer (export unsupported)", () => {
  assert.equal(
    typeof bioParsers.snapgeneToJson,
    "function",
    ".dna read path exists",
  );
  assert.equal(
    typeof bioParsers.jsonToSnapgene,
    "undefined",
    ".dna has no writer",
  );
});

// --- EMBL (unsupported) ---------------------------------------------------
const EMBL = [
  "ID   SYN; SV 1; circular; genomic DNA; STD; SYN; 60 BP.",
  "FT   CDS             1..60",
  "SQ   Sequence 60 BP;",
  "     atgcatgcat gcatgcatgc atgcatgcat gcatgcatgc atgcatgcat gcatgcatgc        60",
  "//",
].join("\n");

test("EMBL: GenBank parser cleanly rejects it (no EMBL support)", async () => {
  const { success } = await parseOne(genbankToJson, EMBL);
  assert.equal(success, false);
});

test("EMBL: anyToJson silently mis-parses via FASTA fallback (corruption guard)", async () => {
  // Pins the CURRENT trap: a green "success" with a corrupted sequence, lost
  // topology, and zero features. The import entry point MUST reject *.embl
  // before reaching anyToJson (see docs/FORMAT_FIDELITY.md).
  const { success, parsedSequence: ps } = await parseOne(anyToJson, EMBL);
  assert.equal(success, true);
  assert.equal(ps.circular, false, "EMBL topology is lost");
  assert.equal(ps.features.length, 0, "EMBL features are lost");
});

// --- anyToJson guards -----------------------------------------------------
test("anyToJson: empty input is the only reliable rejection", async () => {
  const { success } = await parseOne(anyToJson, "");
  assert.equal(success, false);
});

test("anyToJson: garbage prose 'succeeds' but flags invalid characters", async () => {
  // success alone is NOT trustworthy — callers must inspect messages.
  const { success, messages } = await parseOne(
    anyToJson,
    "this is just random prose, not a sequence",
  );
  assert.equal(success, true);
  assert.ok(
    (messages ?? []).some((m) => /invalid character/i.test(m)),
    "an invalid-character warning must be present so the wrapper can reject",
  );
});
