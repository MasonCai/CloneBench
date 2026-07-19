// Golden contract for sangerTrimProjection.js.
//
// Source/license: tests/corpus/golden/sanger-trim-policy.json contains only
// project-authored synthetic base/quality arrays (CC0). Trace peaks below are
// deterministic test geometry, not real instrument output. Expected trim
// coordinates are hand-derived under the documented zero-based half-open
// policy. The engine does not re-call or write sequence bases.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  analyzeSangerTrim,
  createSangerTrimProjection,
  SANGER_TRIM_POLICY_VERSION,
} from "../../src/features/sequencing/sangerTrimProjection.js";

const golden = JSON.parse(
  readFileSync(
    new URL("../corpus/golden/sanger-trim-policy.json", import.meta.url),
    "utf8",
  ),
);

const TRACE_KEYS = {
  A: "aTrace",
  C: "cTrace",
  G: "gTrace",
  T: "tTrace",
};

const baseTrace = (calledBase, mixed) => {
  const trace = {
    aTrace: [0, 0, 0],
    cTrace: [0, 0, 0],
    gTrace: [0, 0, 0],
    tTrace: [0, 0, 0],
  };
  trace[TRACE_KEYS[calledBase]][1] = 100;
  const secondaryBase = calledBase === "A" ? "C" : "A";
  trace[TRACE_KEYS[secondaryBase]][1] = mixed ? 60 : 10;
  return trace;
};

const inputFor = (fixture) => ({
  sequence: fixture.sequence,
  chromatogramData: {
    baseCalls: fixture.sequence.split(""),
    qualNums: fixture.quality,
    basePos: fixture.sequence.split("").map((_, index) => index * 10 + 5),
    baseTraces: fixture.sequence
      .split("")
      .map((base, index) =>
        baseTrace(base, fixture.mixedIndexes.includes(index)),
      ),
  },
});

test("matches the project-authored quality and trim golden cases", () => {
  assert.equal(golden.instrumentOutput, false);
  assert.equal(golden.coordinateConvention, "zero-based-half-open");

  for (const fixture of golden.cases) {
    const input = inputFor(fixture);
    const before = structuredClone(input);
    const analysis = analyzeSangerTrim(input, fixture.options);

    assert.equal(analysis.status, fixture.expected.status, fixture.id);
    assert.equal(
      analysis.recommendation.available,
      fixture.expected.available,
      fixture.id,
    );
    assert.deepEqual(analysis.recommendation.range, fixture.expected.range);
    if (fixture.expected.candidateRange) {
      assert.deepEqual(
        analysis.recommendation.candidateRange,
        fixture.expected.candidateRange,
      );
    }
    assert.deepEqual(
      analysis.flags.map((flag) => flag.index),
      fixture.expected.flagIndexes,
      fixture.id,
    );
    assert.deepEqual(analysis.reasonCodes, fixture.expected.reasonCodes);
    assert.equal(analysis.audit.policyVersion, SANGER_TRIM_POLICY_VERSION);
    assert.equal(analysis.audit.baseCallsChanged, false);
    assert.equal(analysis.audit.instrumentCompatibility, "unverified");
    assert.deepEqual(input, before, `${fixture.id}: input mutated`);
  }
});

test("records an explicit user override without hiding retained risk flags", () => {
  const fixture = golden.cases.find((item) => item.id === "low-quality-ends");
  const analysis = analyzeSangerTrim(inputFor(fixture));
  const projection = createSangerTrimProjection(analysis, {
    start: 1,
    end: 10,
  });

  assert.equal(projection.ok, true);
  assert.equal(projection.source, "user");
  assert.deepEqual(projection.range, { start: 1, end: 10, length: 9 });
  assert.deepEqual(projection.excluded.leading, {
    start: 0,
    end: 1,
    length: 1,
  });
  assert.deepEqual(projection.excluded.trailing, {
    start: 10,
    end: 10,
    length: 0,
  });
  assert.deepEqual(
    projection.retainedFlags.map((flag) => flag.index),
    [1, 9],
  );
  assert.equal(projection.reviewRequired, true);
  assert.equal(projection.audit.selectionSource, "user");
  assert.deepEqual(projection.audit.recommendedRange, {
    start: 2,
    end: 9,
    length: 7,
  });
  assert.equal(projection.audit.baseCallsChanged, false);
});

test("uses the recommendation as a coordinate-only audited projection", () => {
  const fixture = golden.cases.find((item) => item.id === "clean");
  const analysis = analyzeSangerTrim(inputFor(fixture));
  const projection = createSangerTrimProjection(analysis);

  assert.equal(projection.ok, true);
  assert.equal(projection.source, "recommended");
  assert.deepEqual(projection.range, { start: 0, end: 8, length: 8 });
  assert.deepEqual(projection.retainedFlags, []);
  assert.equal(projection.reviewRequired, false);
  assert.equal("sequence" in projection, false);
});

test("does not recommend from empty, missing-quality, or all-low input", () => {
  const empty = analyzeSangerTrim({ chromatogramData: { baseCalls: [] } });
  assert.equal(empty.ok, false);
  assert.equal(empty.status, "unavailable");
  assert.equal(empty.recommendation, null);

  const missingQuality = analyzeSangerTrim({ sequence: "ACGT" });
  assert.equal(missingQuality.ok, true);
  assert.equal(missingQuality.status, "unavailable");
  assert.equal(missingQuality.recommendation.available, false);
  assert.deepEqual(missingQuality.reasonCodes, [
    "QUALITY_VALUES_MISSING",
    "TRACE_DATA_MISSING",
  ]);

  const allLow = golden.cases.find((item) => item.id === "all-low-quality");
  const analysis = analyzeSangerTrim(inputFor(allLow));
  assert.deepEqual(createSangerTrimProjection(analysis), {
    ok: false,
    reasonCode: "NO_RECOMMENDED_RANGE",
    audit: analysis.audit,
  });

  const explicit = createSangerTrimProjection(analysis, { start: 1, end: 5 });
  assert.equal(explicit.ok, true);
  assert.equal(explicit.source, "user");
  assert.equal(explicit.reviewRequired, true);
  assert.equal(explicit.retainedFlags.length, 4);
});

test("rejects non-finite quality values instead of treating them as clear", () => {
  const fixture = structuredClone(golden.cases[0]);
  fixture.quality[3] = Number.NaN;
  const analysis = analyzeSangerTrim(inputFor(fixture));

  assert.equal(analysis.ok, true);
  assert.equal(analysis.status, "unavailable");
  assert.equal(analysis.recommendation.available, false);
  assert.ok(analysis.reasonCodes.includes("QUALITY_VALUES_INVALID"));
  assert.ok(analysis.reasonCodes.includes("STRUCTURAL_QC_FAILURE"));
});

test("validates user thresholds and half-open override bounds", () => {
  const fixture = golden.cases[0];
  assert.throws(
    () => analyzeSangerTrim(inputFor(fixture), { qualityThreshold: -1 }),
    /qualityThreshold/,
  );
  assert.throws(
    () => analyzeSangerTrim(inputFor(fixture), { mixedPeakRatio: 2 }),
    /mixedPeakRatio/,
  );
  assert.throws(
    () => analyzeSangerTrim(inputFor(fixture), { minimumRetainedBases: 0 }),
    /minimumRetainedBases/,
  );

  const mixedFixture = golden.cases.find(
    (item) => item.id === "mixed-terminal-peaks",
  );
  const tolerantPeaks = analyzeSangerTrim(inputFor(mixedFixture), {
    mixedPeakRatio: 0.7,
  });
  assert.equal(tolerantPeaks.flags.length, 0);
  assert.deepEqual(tolerantPeaks.recommendation.range, {
    start: 0,
    end: 8,
    length: 8,
  });

  const tooShort = analyzeSangerTrim(inputFor(fixture), {
    minimumRetainedBases: 9,
  });
  assert.equal(tooShort.recommendation.available, false);
  assert.ok(tooShort.reasonCodes.includes("BELOW_MINIMUM_LENGTH"));

  const analysis = analyzeSangerTrim(inputFor(fixture));
  assert.throws(
    () => createSangerTrimProjection(analysis, { start: 2, end: 2 }),
    /0 <= start < end/,
  );
  assert.throws(
    () => createSangerTrimProjection(analysis, { start: 0, end: 9 }),
    /0 <= start < end/,
  );
  assert.throws(
    () => createSangerTrimProjection(analysis, { start: 0.5, end: 2 }),
    /coordinates must be integers/,
  );
});
