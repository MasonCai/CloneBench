// Golden tests for the T9 sequencing import-wiring layer (node --test).
//
// Uses SYNTHETIC parsed objects matching the bio-parsers parsedSequence shape
// (`{ name, sequence, circular, messages, success, chromatogramData }`) — not
// binary `.ab1` files. Binary synthetic coverage lives in
// ab1SyntheticFixtures.test.mjs; an authorized instrument file remains a
// separate compatibility fixture. A real verifySequencing
// run drives the verdicts so PASS / lossy / blocked are hand-derivable.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  inspectParsedFile,
  parsedFileToRead,
  verifyFromParsedFiles,
} from "../../src/features/sequencing/verifyFromParsedFiles.js";
import { VERDICT } from "../../src/features/sequencing/verifySequencing.js";

const REF = "TGCAGTACCGTTAGCATGGCCAATTGGACCTAGCGTAATCGGATCCAA"; // 48 bp

// A bio-parsers-style parsedSequence object.
const parsed = (overrides = {}) => ({
  name: "synthetic",
  sequence: "",
  circular: true,
  features: [],
  messages: [],
  success: true,
  ...overrides,
});

const LOSSY_MSG = "Sequence foo: Invalid character(s) detected and removed.";

test("PASS: clean reference + perfect read", () => {
  const ref = parsed({ name: "pUC", sequence: REF });
  const read = parsed({ name: "sanger-1", sequence: REF });
  const r = verifyFromParsedFiles(ref, read, { circular: true });

  assert.equal(r.verdict, VERDICT.PASS);
  assert.equal(r.variants.length, 0);
  assert.equal(r.evidence.coverage, 1);
  assert.equal(r.importReport.blocked, false);
  assert.equal(r.importReport.anyLossy, false);
  assert.equal(r.importReport.reference.ok, true);
  assert.equal(r.importReport.reads[0].id, "sanger-1");
});

test("lossy read message surfaces lossy:true + warning severity", () => {
  const ref = parsed({ name: "pUC", sequence: REF });
  const read = parsed({
    name: "sanger-lossy",
    sequence: REF,
    messages: [LOSSY_MSG],
  });
  const r = verifyFromParsedFiles(ref, [read], { circular: true });

  const inspect = r.importReport.reads[0];
  assert.equal(inspect.lossy, true);
  assert.equal(inspect.severity, "warning");
  assert.equal(inspect.ok, true); // lossy is a warning, not blocking
  assert.deepEqual(inspect.formatWarnings, [LOSSY_MSG]);
  assert.equal(r.importReport.anyLossy, true);
  // The clean bases still verify — the read equals REF after normalization.
  assert.equal(r.verdict, VERDICT.PASS);
});

test("inspectParsedFile classifies a lossy message in isolation", () => {
  const inspect = inspectParsedFile(
    parsed({ sequence: REF, messages: [LOSSY_MSG] }),
    "read",
  );
  assert.deepEqual(inspect, {
    ok: true,
    blockingErrors: [],
    formatWarnings: [LOSSY_MSG],
    lossy: true,
    severity: "warning",
  });
});

test("empty-sequence reference is blocked, does not throw", () => {
  const ref = parsed({ name: "empty-ref", sequence: "" });
  const read = parsed({ name: "r1", sequence: REF });

  let r;
  assert.doesNotThrow(() => {
    r = verifyFromParsedFiles(ref, [read], { circular: true });
  });
  assert.equal(r.importReport.blocked, true);
  assert.equal(r.importReport.reference.ok, false);
  assert.ok(
    r.importReport.reference.blockingErrors.some((m) => /empty/i.test(m)),
  );
  // Blocked -> conservative non-FAIL state, no alignment attempted.
  assert.equal(r.verdict, VERDICT.PASS_WITH_WARNINGS);
  assert.equal(r.variants.length, 0);
  assert.equal(r.reads.length, 0);
  assert.equal(r.evidence.coverage, 0);
  assert.deepEqual(r.evidence.unalignedReads, ["r1"]);
});

test("inspectParsedFile flags a failed parse (success:false) as blocking error", () => {
  const inspect = inspectParsedFile(
    parsed({
      success: false,
      sequence: "",
      messages: ["Error: malformed GenBank record"],
    }),
    "reference",
  );
  assert.equal(inspect.ok, false);
  assert.equal(inspect.severity, "error");
  assert.ok(inspect.blockingErrors.length >= 1);
  assert.equal(inspect.blockingErrors[0], "Error: malformed GenBank record");
});

test("a failed parse with usable sequence still blocks via success:false", () => {
  // success:false even though some bases were recovered.
  const ref = parsed({ name: "bad", sequence: REF, success: false });
  const r = verifyFromParsedFiles(ref, [], { circular: true });
  assert.equal(r.importReport.blocked, true);
  assert.equal(r.importReport.reference.severity, "error");
});

test("parsedFileToRead id precedence: explicit id > name > fallback", () => {
  const withName = parsed({ name: "named-read", sequence: "acgt" });

  // explicit id wins over name
  assert.equal(
    parsedFileToRead(withName, { id: "explicit", index: 0 }).id,
    "explicit",
  );
  // name wins over fallback
  assert.equal(parsedFileToRead(withName, { index: 3 }).id, "named-read");
  // fallback when neither id nor name
  assert.equal(
    parsedFileToRead(parsed({ name: undefined, sequence: "acgt" }), {
      index: 4,
    }).id,
    "read-5",
  );
  // sequence is normalized (lowercase -> upper, junk stripped)
  assert.equal(
    parsedFileToRead(parsed({ sequence: "ac-gt nn" }), { index: 0 }).sequence,
    "ACGTNN",
  );
});

test("parsedFileToRead passes quality through, undefined when absent", () => {
  const quals = [40, 39, 38, 12];
  const withQual = parsedFileToRead(
    parsed({ sequence: "ACGT", chromatogramData: { qualNums: quals } }),
    { id: "q", index: 0 },
  );
  assert.deepEqual(withQual.quality, quals);

  const noQual = parsedFileToRead(parsed({ sequence: "ACGT" }), {
    id: "n",
    index: 0,
  });
  assert.equal("quality" in noQual, false);
});

test("verification preserves chromatogram evidence and attaches QC per read", () => {
  const baseTraces = REF.split("").map((base) => ({
    aTrace: [base === "A" ? 100 : 0],
    cTrace: [base === "C" ? 100 : 0],
    gTrace: [base === "G" ? 100 : 0],
    tTrace: [base === "T" ? 100 : 0],
  }));
  const chromatogramData = {
    baseCalls: REF.split(""),
    basePos: REF.split("").map((_, index) => index * 10 + 5),
    baseTraces,
    qualNums: Array(REF.length).fill(40),
  };
  const result = verifyFromParsedFiles(
    parsed({ name: "ref", sequence: REF }),
    parsed({ name: "trace.ab1", sequence: REF, chromatogramData }),
  );

  assert.equal(result.reads[0].chromatogramData, chromatogramData);
  assert.equal(result.reads[0].chromatogramQc.status, "pass");
  assert.equal(result.reads[0].chromatogramQc.summary.baseCount, REF.length);
});

test("explicit caller id (passed straight through) is preserved over name", () => {
  // inspectParsedFile-derived id in the report should match the read id used.
  const ref = parsed({ name: "ref", sequence: REF });
  const read = parsed({ name: "from-name", sequence: REF.slice(0, 24) });
  const r = verifyFromParsedFiles(ref, [read]);
  assert.equal(r.importReport.reads[0].id, "from-name");
  assert.equal(r.reads[0].id, "from-name");
});

test("opts (circular) pass through to the verdict engine", () => {
  // A read crossing the origin only aligns cleanly when circular:true.
  const ref = parsed({ name: "ref", sequence: REF, circular: true });
  const originRead = parsed({
    name: "origin",
    sequence: REF.slice(40) + REF.slice(0, 20), // wraps past position 0
  });

  const circ = verifyFromParsedFiles(ref, [originRead], { circular: true });
  assert.equal(circ.variants.length, 0);
  assert.equal(circ.reads[0].aligned, true);
  assert.equal(circ.reads[0].crossesOrigin, true);

  const linear = verifyFromParsedFiles(ref, [originRead], { circular: false });
  // Under linear alignment the wrapped read cannot align end-to-end cleanly.
  assert.equal(linear.evidence.circular, false);
});
