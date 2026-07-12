// Golden tests for designPrimers.js.
//
// Fixture source/license: all templates below are synthetic, hand-written
// constructs for this file (CC0/no third-party sequence content). No REBASE,
// pLannotate, SnapGene private content, Apple font, or external primer-design
// parameter table is bundled.
//
// Expected values are hand-derived from the engine contract:
// - coordinates are 0-based half-open binding intervals;
// - forward primer ends exactly at targetStart;
// - reverse primer starts exactly at targetEnd and is returned as the reverse
//   complement of its forward-template binding segment;
// - Tm values are nearestNeighborTm outputs under the default NN conditions.
//
// Boundary coverage: exact side-flanking, NN Tm concrete values, true circular
// target crossing the origin, target too short/too long, and low-complexity
// warning signals.
import assert from "node:assert/strict";
import { test } from "node:test";

import { reverseComplement } from "../../src/features/analysis/codonTable.js";
import { nearestNeighborTm } from "../../src/features/analysis/nnTm.js";
import { designPrimers } from "../../src/features/primers/designPrimers.js";

const LEFT_FLANK = "TTGACCGTACGATCGTACGCTAGCTGACGATCGTACGCTG";
const TARGET = "ATGAAACCCGGGTTTAAACCCGGGAAATTTCCCGGGAAATTTCCCGGG";
const RIGHT_FLANK = "CGATCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAAT";
const TEMPLATE = LEFT_FLANK + TARGET + RIGHT_FLANK;
const TARGET_START = LEFT_FLANK.length;
const TARGET_END = LEFT_FLANK.length + TARGET.length;

const circularSlice = (seq, start, len) => {
  let out = "";
  for (let i = 0; i < len; i++) {
    out += seq[(((start + i) % seq.length) + seq.length) % seq.length];
  }
  return out;
};

const assertPrimerHardConstraints = (primer) => {
  assert.ok(primer.length >= 18 && primer.length <= 30, "length window");
  assert.ok(primer.gc >= 40 && primer.gc <= 60, "GC window");
  assert.ok(primer.tm >= 55 && primer.tm <= 65, "Tm window");
  assert.match(primer.seq, /[GC]$/, "3' GC clamp");
  assert.equal(/([ACGT])\1{4,}/.test(primer.seq), false, "no >=5 run");
};

test("designs exact side-flanking primers with NN Tm values", () => {
  const result = designPrimers(TEMPLATE, {
    targetStart: TARGET_START,
    targetEnd: TARGET_END,
  });

  assert.equal(result.reason, undefined);
  assert.equal(result.forward.seq, "GCTAGCTGACGATCGTACGCTG");
  assert.equal(result.forward.start, 18);
  assert.equal(result.forward.end, TARGET_START);
  assert.equal(result.reverse.seq, "CGATCGTACGCTAACGTACGATCG");
  assert.equal(result.reverse.start, TARGET_END);
  assert.equal(result.reverse.end, TARGET_END + result.reverse.length);

  assert.equal(
    result.forward.seq,
    TEMPLATE.slice(result.forward.start, result.forward.end),
  );
  assert.equal(
    result.reverse.seq,
    reverseComplement(TEMPLATE.slice(result.reverse.start, result.reverse.end)),
  );

  assert.equal(result.forward.tm, 60.5);
  assert.equal(result.reverse.tm, 60.3);
  assert.equal(result.forward.tm, nearestNeighborTm(result.forward.seq));
  assert.equal(result.reverse.tm, nearestNeighborTm(result.reverse.seq));
  assert.equal(result.pairTmDiff, 0.2);
  assert.ok(result.pairTmDiff <= 3);
  assertPrimerHardConstraints(result.forward);
  assertPrimerHardConstraints(result.reverse);
});

test("supports a circular target that crosses the origin", () => {
  const upstream = "GCTAGCTGACGATCGTACGCTG";
  const right = RIGHT_FLANK;
  const filler = "TTAACCGGTTAACCGGTTAA";
  const targetPrefix = "ATGAAACCCC";
  const targetTail = "GGGTTTAAACCCGGGAAATTTCCCGGG";
  const circularTemplate =
    targetPrefix + right + filler + upstream + targetTail;
  const targetStart =
    targetPrefix.length + right.length + filler.length + upstream.length;
  const targetEnd = targetPrefix.length;

  const result = designPrimers(circularTemplate, {
    targetStart,
    targetEnd,
    circular: true,
  });

  assert.equal(result.reason, undefined);
  assert.ok(targetStart > targetEnd, "fixture target crosses origin");
  assert.equal(result.forward.end, targetStart);
  assert.equal(result.reverse.start, targetEnd);
  assert.equal(result.forward.seq, upstream);
  assert.equal(
    result.reverse.seq,
    reverseComplement(
      circularTemplate.slice(targetEnd, targetEnd + result.reverse.length),
    ),
  );
  assert.equal(result.forward.tm, 60.5);
  assert.equal(result.reverse.tm, 60.3);
  assert.ok(result.pairTmDiff <= 3);
  assertPrimerHardConstraints(result.forward);
  assertPrimerHardConstraints(result.reverse);
});

test("circular primer binding coordinates can wrap the origin", () => {
  const upstream = "GCTAGCTGACGATCGTACGCTG";
  const prefix = upstream.slice(-5);
  const suffix = upstream.slice(0, -5);
  const circularTemplate = prefix + TARGET + RIGHT_FLANK + suffix;

  const result = designPrimers(circularTemplate, {
    targetStart: prefix.length,
    targetEnd: prefix.length + TARGET.length,
    circular: true,
  });

  assert.equal(result.reason, undefined);
  assert.equal(result.forward.start, 94);
  assert.equal(result.forward.end, 5);
  assert.ok(result.forward.start > result.forward.end, "primer wraps origin");
  assert.equal(
    result.forward.seq,
    circularSlice(
      circularTemplate,
      result.forward.start,
      result.forward.length,
    ),
  );
  assert.equal(result.reverse.start, 53);
  assert.equal(result.reverse.end, 77);
  assertPrimerHardConstraints(result.forward);
  assertPrimerHardConstraints(result.reverse);
});

test("target too short or too long returns null primers with reason", () => {
  const tooShort = designPrimers(TEMPLATE, {
    targetStart: TARGET_START,
    targetEnd: TARGET_START + 1,
    opts: { minTargetLength: 5 },
  });
  assert.equal(tooShort.forward, null);
  assert.equal(tooShort.reverse, null);
  assert.match(tooShort.reason, /shorter than minTargetLength/);

  const tooLong = designPrimers(TEMPLATE, {
    targetStart: TARGET_START,
    targetEnd: TARGET_END,
    opts: { maxTargetLength: 20 },
  });
  assert.equal(tooLong.forward, null);
  assert.equal(tooLong.reverse, null);
  assert.match(tooLong.reason, /longer than maxTargetLength/);
});

test("fractional target coordinates are rejected, not silently truncated", () => {
  // Regression: coerceInt(500.7) -> 500, so a "must be integers" check applied
  // after coercion would silently accept a fractional coordinate and design
  // primers for a shifted target. Integer coordinates must still work; only
  // non-integers (fractional, NaN, string) are rejected up front.
  const frac = designPrimers(TEMPLATE, {
    targetStart: TARGET_START + 0.7,
    targetEnd: TARGET_END,
  });
  assert.equal(frac.forward, null);
  assert.match(frac.reason, /must be integers/);

  const nan = designPrimers(TEMPLATE, {
    targetStart: TARGET_START,
    targetEnd: Number.NaN,
  });
  assert.match(nan.reason, /must be integers/);

  // The exact-integer path is unchanged.
  const ok = designPrimers(TEMPLATE, {
    targetStart: TARGET_START,
    targetEnd: TARGET_END,
  });
  assert.equal(ok.reason, undefined);
  assert.equal(ok.forward.end, TARGET_START);
});

test("low-complexity primer candidates still surface warnings", () => {
  const left = "ATGC".repeat(10);
  const target = "GATTACAGATTACAGATTACAGATTACA";
  const right = "GCAT".repeat(10);
  const template = left + target + right;

  const result = designPrimers(template, {
    targetStart: left.length,
    targetEnd: left.length + target.length,
  });

  assert.equal(result.reason, undefined);
  assert.equal(result.forward.seq, "CATGCATGCATGCATGCATGC");
  assert.equal(result.reverse.seq, "CATGCATGCATGCATGCATGC");
  assert.equal(result.forward.tm, 59.6);
  assert.equal(result.reverse.tm, 59.6);
  assert.ok(
    result.warnings.some((warning) => /low-complexity/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
  assert.ok(
    result.warnings.some((warning) => /hairpin|dimer/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

// Regression for the flank-window search (U13). The pre-fix engine anchored the
// primer 3' end exactly at the target boundary, so a target whose immediate
// flank admits no primer (e.g. a homopolymeric/AT-only stretch) failed with
// "no forward primer satisfies the constraints" even though good primers sit a
// few dozen bp away — which read as a broken tool on ordinary templates.
test("slides into the flank window when the target boundary has no usable primer", () => {
  // The known-good LEFT_FLANK/RIGHT_FLANK primers are pushed 40 bp off the
  // target by AT-only spacers (GC=0, no 3' GC clamp, sub-threshold Tm — no
  // valid primer). The window recovers the same pair at off=40. Synthetic/CC0.
  const AT_SPACER = "AT".repeat(20); // 40 bp, admits no primer
  const template = LEFT_FLANK + AT_SPACER + TARGET + AT_SPACER + RIGHT_FLANK;
  const targetStart = LEFT_FLANK.length + AT_SPACER.length;
  const targetEnd = targetStart + TARGET.length;

  const result = designPrimers(template, { targetStart, targetEnd });

  assert.equal(result.reason, undefined);
  // The window was actually used: primers do not abut the target boundary.
  assert.ok(result.forward.end < targetStart, "forward slid upstream");
  assert.ok(result.reverse.start > targetEnd, "reverse slid downstream");
  assert.ok(targetStart - result.forward.end <= 100, "forward within window");
  assert.ok(result.reverse.start - targetEnd <= 100, "reverse within window");
  // Amplicon still fully contains the target.
  assert.ok(
    result.forward.end <= targetStart && result.reverse.start >= targetEnd,
  );
  // Recovers the same valid flanking primers as the exact-boundary case.
  assert.equal(result.forward.seq, "GCTAGCTGACGATCGTACGCTG");
  assert.equal(result.forward.start, 18);
  assert.equal(result.forward.end, LEFT_FLANK.length);
  assert.equal(result.reverse.seq, "CGATCGTACGCTAACGTACGATCG");
  // Binding intervals match the template exactly.
  assert.equal(
    result.forward.seq,
    template.slice(result.forward.start, result.forward.end),
  );
  assert.equal(
    result.reverse.seq,
    reverseComplement(template.slice(result.reverse.start, result.reverse.end)),
  );
  assertPrimerHardConstraints(result.forward);
  assertPrimerHardConstraints(result.reverse);
});

test("flankWindow:0 restores strict exact-boundary behavior", () => {
  // Same fixture, but opting out of the window reproduces the pre-fix failure,
  // proving (a) the opt-out works and (b) the fixture genuinely has no primer at
  // the boundary, so the previous test's success is due to the window.
  const AT_SPACER = "AT".repeat(20);
  const template = LEFT_FLANK + AT_SPACER + TARGET + AT_SPACER + RIGHT_FLANK;
  const targetStart = LEFT_FLANK.length + AT_SPACER.length;
  const targetEnd = targetStart + TARGET.length;

  const result = designPrimers(template, {
    targetStart,
    targetEnd,
    opts: { flankWindow: 0 },
  });
  assert.equal(result.forward, null);
  assert.match(result.reason, /no forward primer/);
});
