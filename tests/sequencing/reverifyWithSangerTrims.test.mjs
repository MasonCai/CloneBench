// Golden contract for applying confirmed Sanger trim ranges before the
// deterministic verification engine.
//
// Source/license: sanger-trim-reverification.json and all trace geometry in
// this file are project-authored synthetic data (CC0-1.0), not instrument
// output. Expected source-orientation slices, strands, origin crossing, and
// variants are hand-derived. No test data claims instrument compatibility.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  applySangerTrimToParsedRead,
  reverifyWithSangerTrims,
  SANGER_TRIM_DEFAULT_MINIMUM_RETAINED_BASES,
} from "../../src/features/sequencing/reverifyWithSangerTrims.js";
import { SANGER_TRIM_POLICY_VERSION } from "../../src/features/sequencing/sangerTrimProjection.js";
import { verifyFromParsedFiles } from "../../src/features/sequencing/verifyFromParsedFiles.js";

const golden = JSON.parse(
  readFileSync(
    new URL(
      "../corpus/golden/sanger-trim-reverification.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

const parsed = (overrides = {}) => ({
  name: "synthetic",
  sequence: "",
  circular: false,
  features: [],
  messages: [],
  success: true,
  ...overrides,
});

const traceForBase = (base, index) => ({
  aTrace: [base === "A" ? 100 + index : 0],
  cTrace: [base === "C" ? 100 + index : 0],
  gTrace: [base === "G" ? 100 + index : 0],
  tTrace: [base === "T" ? 100 + index : 0],
});

const sangerRead = (name, sequence, { quality = true } = {}) => {
  const chromatogramData = {
    baseCalls: sequence.split(""),
    basePos: sequence.split("").map((_, index) => index * 10 + 5),
    baseTraces: sequence
      .split("")
      .map((base, index) => traceForBase(base, index)),
    aTrace: sequence.split("").map((base) => (base === "A" ? 100 : 0)),
    cTrace: sequence.split("").map((base) => (base === "C" ? 100 : 0)),
    gTrace: sequence.split("").map((base) => (base === "G" ? 100 : 0)),
    tTrace: sequence.split("").map((base) => (base === "T" ? 100 : 0)),
  };
  if (quality) {
    chromatogramData.qualNums = sequence
      .split("")
      .map((_, index) => 30 + (index % 10));
  }
  return parsed({ name, sequence, chromatogramData });
};

const reference = parsed({
  name: "reference",
  sequence: golden.reference,
  circular: true,
});

const selectionFor = (fixture) => ({
  readId: fixture.id,
  range: fixture.range,
  selectionSource: "user",
  policyVersion: SANGER_TRIM_POLICY_VERSION,
});

const thrownCode = (operation) => {
  try {
    operation();
    return null;
  } catch (error) {
    return error.code;
  }
};

test("golden: trims source-oriented calls, quality, and chromatogram before verification", () => {
  assert.equal(golden.instrumentOutput, false);
  assert.equal(golden.coordinateConvention, "zero-based-half-open");
  assert.equal(
    golden.defaultMinimumRetainedBases,
    SANGER_TRIM_DEFAULT_MINIMUM_RETAINED_BASES,
  );

  for (const fixture of golden.cases) {
    const source = sangerRead(fixture.id, fixture.sequence);
    const before = structuredClone(source);
    if (fixture.untrimmedHasVariant) {
      const untrimmed = verifyFromParsedFiles(reference, [source], {
        circular: true,
      });
      assert.ok(untrimmed.variants.length > 0, fixture.id);
    }

    const outcome = reverifyWithSangerTrims(
      reference,
      [source],
      [selectionFor(fixture)],
      { verifyOptions: { circular: true } },
    );
    const application = outcome.trimApplications[0];
    const analyzed = outcome.analyzedReadFiles[0];
    const verifiedRead = outcome.verification.reads[0];
    const { start, end } = fixture.range;

    assert.deepEqual(source, before, `${fixture.id}: source was mutated`);
    assert.equal(application.originalRead, source, fixture.id);
    assert.equal(analyzed.sequence, fixture.expectedSequence, fixture.id);
    assert.deepEqual(
      analyzed.chromatogramData.baseCalls,
      source.chromatogramData.baseCalls.slice(start, end),
      fixture.id,
    );
    assert.deepEqual(
      analyzed.chromatogramData.qualNums,
      source.chromatogramData.qualNums.slice(start, end),
      fixture.id,
    );
    assert.deepEqual(
      analyzed.chromatogramData.basePos,
      source.chromatogramData.basePos.slice(start, end),
      fixture.id,
    );
    assert.deepEqual(
      analyzed.chromatogramData.baseTraces,
      source.chromatogramData.baseTraces.slice(start, end),
      fixture.id,
    );
    assert.notEqual(
      analyzed.chromatogramData.baseTraces[0],
      source.chromatogramData.baseTraces[start],
      `${fixture.id}: trimmed trace must not alias the source`,
    );
    assert.deepEqual(
      analyzed.chromatogramData.aTrace,
      source.chromatogramData.aTrace,
      `${fixture.id}: raw signal stays in source coordinates`,
    );
    assert.equal(
      analyzed.chromatogramData.aTrace.length,
      source.chromatogramData.aTrace.length,
    );
    assert.equal(
      outcome.verification.variants.length,
      fixture.expectedVariantCount,
      fixture.id,
    );
    assert.equal(verifiedRead.strand, fixture.expectedStrand, fixture.id);
    assert.equal(
      verifiedRead.crossesOrigin,
      fixture.expectedCrossesOrigin,
      fixture.id,
    );
    assert.equal(
      verifiedRead.chromatogramData.baseCalls.join(""),
      fixture.expectedSequence,
      fixture.id,
    );
    assert.deepEqual(application.audit.range, {
      ...fixture.range,
      length: end - start,
    });
    assert.equal(application.audit.selectionSource, "user");
    assert.equal(application.audit.policyVersion, SANGER_TRIM_POLICY_VERSION);
    assert.equal(application.audit.sourceBaseCount, fixture.sequence.length);
    assert.equal(application.audit.baseCallsChanged, false);
    assert.equal(application.audit.originalReadPreserved, true);
    assert.deepEqual(outcome.trimAudits, [application.audit]);
  }
});

test("batch re-analysis reapplies all selections from originals and keeps unselected reads", () => {
  const [firstFixture, secondFixture] = golden.cases;
  const first = sangerRead(firstFixture.id, firstFixture.sequence);
  const second = sangerRead(secondFixture.id, secondFixture.sequence);
  const untouched = parsed({ name: "consensus", sequence: golden.reference });
  const originals = [first, second, untouched];

  const firstPass = reverifyWithSangerTrims(
    reference,
    originals,
    [selectionFor(firstFixture)],
    { verifyOptions: { circular: true } },
  );
  assert.equal(
    firstPass.analyzedReadFiles[0].sequence,
    firstFixture.expectedSequence,
  );
  assert.equal(firstPass.analyzedReadFiles[1], second);

  const secondPass = reverifyWithSangerTrims(
    reference,
    originals,
    [selectionFor(firstFixture), selectionFor(secondFixture)],
    { verifyOptions: { circular: true } },
  );
  assert.equal(
    secondPass.analyzedReadFiles[0].sequence,
    firstFixture.expectedSequence,
  );
  assert.equal(
    secondPass.analyzedReadFiles[1].sequence,
    secondFixture.expectedSequence,
  );
  assert.equal(secondPass.analyzedReadFiles[2], untouched);
  assert.equal(secondPass.trimApplications.length, 2);
  assert.deepEqual(
    secondPass.trimAudits.map(({ readId }) => readId),
    [firstFixture.id, secondFixture.id],
  );
  assert.deepEqual(secondPass.originalReadFiles, originals);
});

test("golden contract: manual no-quality trim remains explicit and auditable", () => {
  const fixture = golden.cases[0];
  const contract = golden.contractCases.find(
    (item) => item.id === "manual-trim-without-quality",
  );
  const source = sangerRead(fixture.id, fixture.sequence, { quality: false });
  const outcome = reverifyWithSangerTrims(
    reference,
    [source],
    [selectionFor(fixture)],
    { verifyOptions: { circular: true } },
  );
  const application = outcome.trimApplications[0];

  assert.equal(contract.expectedOutcome, "verified");
  assert.equal(
    application.audit.qualityValuesTrimmed,
    contract.expectedQualityValuesTrimmed,
  );
  assert.equal("qualNums" in application.trimmedRead.chromatogramData, false);
  assert.equal(outcome.verification.reads[0].aligned, true);
});

test("golden contract: rejects too-short and out-of-source ranges", () => {
  const fixture = golden.cases[0];
  const source = sangerRead(fixture.id, fixture.sequence);
  for (const contract of golden.contractCases.filter((item) => item.range)) {
    const code = thrownCode(() =>
      applySangerTrimToParsedRead(source, {
        ...selectionFor(fixture),
        range: contract.range,
      }),
    );
    assert.equal(code, contract.expectedErrorCode, contract.id);
  }
});

test("allows an explicit lower minimum only when the caller records that policy", () => {
  const fixture = golden.cases[0];
  const source = sangerRead(fixture.id, fixture.sequence);
  const application = applySangerTrimToParsedRead(
    source,
    { ...selectionFor(fixture), range: { start: 0, end: 10 } },
    { minimumRetainedBases: 10 },
  );
  assert.equal(application.trimmedRead.sequence.length, 10);
  assert.equal(application.audit.minimumRetainedBases, 10);
});

test("refuses non-Sanger, ambiguous record mapping, bad ids, and duplicate selections", () => {
  const fixture = golden.cases[0];
  const source = sangerRead(fixture.id, fixture.sequence);
  const other = sangerRead(fixture.id, fixture.sequence);

  assert.equal(
    thrownCode(() =>
      applySangerTrimToParsedRead(
        parsed({ name: "plain", sequence: fixture.sequence }),
        { ...selectionFor(fixture), readId: "plain" },
      ),
    ),
    "NON_SANGER_READ",
  );
  assert.equal(
    thrownCode(() =>
      reverifyWithSangerTrims(
        reference,
        [source, other],
        [selectionFor(fixture)],
      ),
    ),
    "AMBIGUOUS_READ_ID",
  );
  assert.equal(
    thrownCode(() =>
      reverifyWithSangerTrims(
        reference,
        [source],
        [selectionFor(fixture), selectionFor(fixture)],
      ),
    ),
    "DUPLICATE_SELECTION",
  );
  assert.equal(
    thrownCode(() =>
      reverifyWithSangerTrims(
        reference,
        [source],
        [{ ...selectionFor(fixture), readId: "missing" }],
      ),
    ),
    "READ_NOT_FOUND",
  );
  assert.equal(
    thrownCode(() =>
      applySangerTrimToParsedRead(source, {
        ...selectionFor(fixture),
        readId: "wrong",
      }),
    ),
    "READ_ID_MISMATCH",
  );
});

test("refuses structurally ambiguous chromatogram and invalid quality mappings", () => {
  const fixture = golden.cases[0];
  const mismatchedSequence = sangerRead(fixture.id, fixture.sequence);
  mismatchedSequence.sequence = `A${mismatchedSequence.sequence.slice(1)}`;
  const mismatchedQuality = sangerRead(fixture.id, fixture.sequence);
  mismatchedQuality.chromatogramData.qualNums.pop();
  const invalidQuality = sangerRead(fixture.id, fixture.sequence);
  invalidQuality.chromatogramData.qualNums[3] = Number.NaN;

  assert.equal(
    thrownCode(() =>
      applySangerTrimToParsedRead(mismatchedSequence, selectionFor(fixture)),
    ),
    "AMBIGUOUS_CHROMATOGRAM_MAPPING",
  );
  assert.equal(
    thrownCode(() =>
      applySangerTrimToParsedRead(mismatchedQuality, selectionFor(fixture)),
    ),
    "AMBIGUOUS_CHROMATOGRAM_MAPPING",
  );
  assert.equal(
    thrownCode(() =>
      applySangerTrimToParsedRead(invalidQuality, selectionFor(fixture)),
    ),
    "INVALID_QUALITY_VALUES",
  );
});
