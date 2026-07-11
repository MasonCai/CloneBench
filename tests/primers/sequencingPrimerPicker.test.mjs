// Golden tests for sequencingPrimerPicker.js.
//
// Fixture source/license: all sequences are synthetic primer-verification
// examples written for this test file (CC0/no third-party sequence content).
// They do not include proprietary vendor protocols, private sequence data,
// SnapGene material, REBASE-derived data, pLannotate output, or Apple fonts.
//
// Expected values are hand-derived from the documented geometry: forward
// sequencing reads increase from the upstream primer's 3' end, reverse
// sequencing reads decrease from the downstream primer's binding start, and
// targetCoverage is reported in target-relative 0-based coordinates.
//
// Boundary coverage: exact flanking primer choice, NN Tm values, full target
// coverage, long-target gaps, circular origin-crossing target coverage, and
// explicit no-primer/invalid-input failure paths.
import assert from "node:assert/strict";
import { test } from "node:test";

import { sequencingPrimerPicker } from "../../src/features/primers/sequencingPrimerPicker.js";

const FORWARD_BINDING = "ATGCGTACGTTAGCCGATGCGC";
const REVERSE_BINDING = "CGCATCGGCTAATGCGTACGCA";
const TARGET = "AACCGGTTAACCGGTTGGCCAATTGGCCAATTGGCCAATTGGCCAA";

test("picks exact flanking sequencing primers and covers a linear target", () => {
  const sequence = `TTTTTTTTTT${FORWARD_BINDING}${TARGET}${REVERSE_BINDING}AAAAAAAAAA`;
  const targetStart = 10 + FORWARD_BINDING.length;
  const targetEnd = targetStart + TARGET.length;

  const picked = sequencingPrimerPicker(sequence, {
    targetStart,
    targetEnd,
    opts: {
      readLength: 100,
      readableStart: 5,
      maxPrimerDistance: 0,
      minLength: 22,
      maxLength: 22,
    },
  });

  assert.equal(picked.reason, undefined);
  assert.equal(picked.forward.seq, FORWARD_BINDING);
  assert.equal(picked.forward.start, 10);
  assert.equal(picked.forward.end, 32);
  assert.equal(picked.forward.tm, 63.4);
  assert.equal(picked.forward.gc, 59.1);
  assert.deepEqual(picked.forward.targetCoverage, [
    { start: 5, end: 46, length: 41 },
  ]);

  assert.equal(picked.reverse.seq, "TGCGTACGCATTAGCCGATGCG");
  assert.equal(picked.reverse.start, 78);
  assert.equal(picked.reverse.end, 100);
  assert.equal(picked.reverse.tm, 63.4);
  assert.equal(picked.reverse.gc, 59.1);
  assert.deepEqual(picked.reverse.targetCoverage, [
    { start: 0, end: 41, length: 41 },
  ]);

  assert.deepEqual(picked.coverage, {
    targetStart: 32,
    targetEnd: 78,
    targetLength: 46,
    coveredBases: 46,
    fraction: 1,
    gaps: [],
  });
  assert.deepEqual(picked.warnings, []);
});

test("reports target-relative coverage gaps for targets longer than two reads", () => {
  const longTarget = "AACCGGTT".repeat(25);
  const sequence = `${FORWARD_BINDING}${longTarget}${REVERSE_BINDING}`;
  const picked = sequencingPrimerPicker(sequence, {
    targetStart: FORWARD_BINDING.length,
    targetEnd: FORWARD_BINDING.length + longTarget.length,
    opts: {
      readLength: 60,
      readableStart: 5,
      maxPrimerDistance: 0,
      minLength: 22,
      maxLength: 22,
    },
  });

  assert.equal(picked.reason, undefined);
  assert.deepEqual(picked.forward.targetCoverage, [
    { start: 5, end: 60, length: 55 },
  ]);
  assert.deepEqual(picked.reverse.targetCoverage, [
    { start: 140, end: 195, length: 55 },
  ]);
  assert.deepEqual(picked.coverage, {
    targetStart: 22,
    targetEnd: 222,
    targetLength: 200,
    coveredBases: 110,
    fraction: 0.55,
    gaps: [
      { start: 0, end: 5, length: 5 },
      { start: 60, end: 140, length: 80 },
      { start: 195, end: 200, length: 5 },
    ],
  });
  assert.deepEqual(picked.warnings, [
    "target coverage has 3 gap(s); add internal sequencing primers",
  ]);
});

test("covers a circular target that crosses the origin", () => {
  const targetAfterOrigin = "AACCGGTTAACCGGTTGGCCAATTGGCCAA";
  const targetBeforeOrigin = "TTGGAACCTTGGAACCTTGG";
  const filler = "GGGGAAAACCCCTTTT";
  const sequence = `${targetAfterOrigin}${REVERSE_BINDING}${filler}${FORWARD_BINDING}${targetBeforeOrigin}`;
  const targetStart =
    targetAfterOrigin.length +
    REVERSE_BINDING.length +
    filler.length +
    FORWARD_BINDING.length;

  const picked = sequencingPrimerPicker(sequence, {
    targetStart,
    targetEnd: targetAfterOrigin.length,
    circular: true,
    opts: {
      readLength: 80,
      readableStart: 0,
      maxPrimerDistance: 0,
      minLength: 22,
      maxLength: 22,
    },
  });

  assert.equal(picked.reason, undefined);
  assert.equal(picked.forward.start, 68);
  assert.equal(picked.forward.end, 90);
  assert.equal(picked.forward.readStart, 90);
  assert.equal(picked.forward.readEnd, 60);
  assert.equal(picked.reverse.start, 30);
  assert.equal(picked.reverse.end, 52);
  assert.equal(picked.reverse.readStart, 30);
  assert.equal(picked.reverse.readEnd, 60);
  assert.deepEqual(picked.coverage, {
    targetStart: 90,
    targetEnd: 30,
    targetLength: 50,
    coveredBases: 50,
    fraction: 1,
    gaps: [],
  });
});

test("returns a clear reason when no primer satisfies constraints", () => {
  const sequence = `${FORWARD_BINDING}${TARGET}${REVERSE_BINDING}`;
  const picked = sequencingPrimerPicker(sequence, {
    targetStart: FORWARD_BINDING.length,
    targetEnd: FORWARD_BINDING.length + TARGET.length,
    opts: {
      minTm: 80,
      maxTm: 90,
      maxPrimerDistance: 0,
      minLength: 22,
      maxLength: 22,
    },
  });

  assert.equal(picked.forward, null);
  assert.equal(picked.reverse, null);
  assert.deepEqual(picked.primers, []);
  assert.match(picked.reason, /no sequencing primer satisfies/);
});

test("rejects invalid target coordinates and invalid read windows", () => {
  const invalidTarget = sequencingPrimerPicker("ACGT", {
    targetStart: 3,
    targetEnd: 2,
  });
  assert.match(invalidTarget.reason, /linear target/);

  const invalidWindow = sequencingPrimerPicker(`${FORWARD_BINDING}${TARGET}`, {
    targetStart: FORWARD_BINDING.length,
    targetEnd: FORWARD_BINDING.length + TARGET.length,
    opts: { readLength: 10, readableStart: 10 },
  });
  assert.match(invalidWindow.reason, /readLength/);
});

test("fractional target coordinates are rejected, not silently truncated", () => {
  // Regression: coerceInt truncated a fractional coordinate (e.g. 32.5 -> 32),
  // so the "must be integers" check passed and primers were picked for a
  // shifted target. Fractional must be rejected; the integer path is unchanged.
  const sequence = `TTTTTTTTTT${FORWARD_BINDING}${TARGET}${REVERSE_BINDING}AAAAAAAAAA`;
  const targetStart = 10 + FORWARD_BINDING.length;
  const targetEnd = targetStart + TARGET.length;
  const opts = {
    readLength: 100,
    readableStart: 5,
    maxPrimerDistance: 0,
    minLength: 22,
    maxLength: 22,
  };

  const frac = sequencingPrimerPicker(sequence, {
    targetStart: targetStart + 0.5,
    targetEnd,
    opts,
  });
  assert.match(frac.reason, /must be integers/);

  const ok = sequencingPrimerPicker(sequence, { targetStart, targetEnd, opts });
  assert.equal(ok.reason, undefined);
  assert.equal(ok.forward.seq, FORWARD_BINDING);
});
