// Golden tests for methylationRules.js.
//
// Fixture source/license: all methylation rules and synthetic enzyme examples
// are authored for this test file (CC0/no third-party biological dataset). The
// tests intentionally do not bundle REBASE methylation-sensitivity tables,
// vendor enzyme databases, commercial kit recipes, SnapGene private content,
// pLannotate output, or Apple fonts.
//
// Expected values are hand-derived from the documented coordinate model:
// - sequence/modification coordinates are 0-based on the normalized top strand;
// - rule offsets are 0-based inside the enzyme recognition sequence;
// - forward offset maps to start + offset;
// - reverse offset maps to start + site.length - 1 - offset;
// - circular sites may cross origin and still report wrapped cut positions.
//
// Boundary coverage: no-rule pass-through, forward blocking, type mismatch,
// reverse-strand offset mapping, circular origin crossing, invalid rule/mod
// warnings, and invalid inputs with explicit reasons.
import assert from "node:assert/strict";
import { test } from "node:test";

import { findCutSites } from "../../src/features/enzymes/findCutSites.js";
import { methylationAwareRestrictionScan } from "../../src/features/enzymes/methylationRules.js";
import { ENZYMES } from "../../src/features/enzymes/restrictionEnzymes.js";

const GATC_I = Object.freeze({
  name: "SyntheticGatcI",
  site: "GATC",
  cutTop: 1,
  cutBottom: 3,
  overhang: "5'",
  length: 4,
});

const ASYM_I = Object.freeze({
  name: "SyntheticAsymI",
  site: "GACTC",
  cutTop: 1,
  cutBottom: 4,
  overhang: "5'",
  length: 5,
});

const byName = (name) => ENZYMES.find((enzyme) => enzyme.name === name);

test("without caller rules, all detected sites remain cuttable", () => {
  const seq = "ATGCGAATTCGGTACCAAGCTTGGATCCAAGAATTCTTT";
  const ecoRI = byName("EcoRI");
  const scan = methylationAwareRestrictionScan(seq, ecoRI);

  assert.equal(scan.ok, true, scan.reason);
  assert.deepEqual(scan.warnings, ["no methylation rules supplied"]);
  assert.deepEqual(
    scan.cutSites.map((site) => site.cut),
    findCutSites(seq, ecoRI),
  );
  assert.deepEqual(scan.blockedSites, []);
  assert.deepEqual(scan.enzymeResults, [
    {
      enzyme: "EcoRI",
      totalSites: 2,
      cutCount: 2,
      blockedCount: 0,
      cutPositions: [5, 31],
      blockedPositions: [],
    },
  ]);
  assert.deepEqual(scan.summary, {
    enzymeCount: 1,
    totalSites: 2,
    cutCount: 2,
    blockedCount: 0,
    ruleCount: 0,
    modificationCount: 0,
  });
});

test("blocks a forward site when a matching user-supplied modification hits the rule offset", () => {
  //          012345678901
  const seq = "TTGATCAAGATC";
  // GATC at 2 -> cut 3; GATC at 8 -> cut 9. A at first site offset 1 is pos 3.
  const scan = methylationAwareRestrictionScan(seq, GATC_I, {
    modifications: [{ pos: 3, type: "m6a" }],
    rules: [
      {
        id: "block-a",
        enzyme: "SyntheticGatcI",
        offsets: [1],
        modification: "m6a",
      },
    ],
  });

  assert.equal(scan.ok, true, scan.reason);
  assert.deepEqual(scan.warnings, []);
  assert.deepEqual(
    scan.cutSites.map((site) => [
      site.start,
      site.cut,
      site.strand,
      site.matched,
    ]),
    [[8, 9, 1, "GATC"]],
  );
  assert.deepEqual(
    scan.blockedSites.map((site) => [
      site.start,
      site.cut,
      site.strand,
      site.blockedBy[0],
    ]),
    [
      [
        2,
        3,
        1,
        {
          ruleId: "block-a",
          offset: 1,
          modification: { pos: 3, type: "m6a", strand: 0 },
        },
      ],
    ],
  );
  assert.deepEqual(scan.enzymeResults[0], {
    enzyme: "SyntheticGatcI",
    totalSites: 2,
    cutCount: 1,
    blockedCount: 1,
    cutPositions: [9],
    blockedPositions: [3],
  });
});

test("does not block when the modification type does not match the rule", () => {
  const scan = methylationAwareRestrictionScan("TTGATC", GATC_I, {
    modifications: [{ pos: 3, type: "m5c" }],
    rules: [
      {
        id: "m6a-only",
        enzyme: "SyntheticGatcI",
        offsets: [1],
        modification: "m6a",
      },
    ],
  });

  assert.equal(scan.ok, true, scan.reason);
  assert.equal(scan.summary.cutCount, 1);
  assert.equal(scan.summary.blockedCount, 0);
  assert.deepEqual(
    scan.cutSites.map((site) => site.cut),
    [3],
  );
});

test("maps reverse-strand rule offsets onto the top strand correctly", () => {
  // SyntheticAsymI site GACTC; reverse-complement GAGTC occurs at index 12.
  // Reverse cut = 12 + (5 - cutBottom 4) = 13.
  // Rule offset 1 on enzyme site maps to top coordinate 12 + 5 - 1 - 1 = 15.
  //          0123456789012345678
  const seq = "TTGACTCAATTTGAGTCGG";
  const scan = methylationAwareRestrictionScan(seq, ASYM_I, {
    modifications: [{ pos: 15, type: "m6a" }],
    rules: [
      {
        id: "reverse-a",
        enzyme: "SyntheticAsymI",
        offsets: [1],
        modification: "m6a",
      },
    ],
  });

  assert.equal(scan.ok, true, scan.reason);
  assert.deepEqual(
    scan.cutSites.map((site) => [
      site.start,
      site.cut,
      site.strand,
      site.matched,
    ]),
    [[2, 3, 1, "GACTC"]],
  );
  assert.deepEqual(
    scan.blockedSites.map((site) => [
      site.start,
      site.cut,
      site.strand,
      site.matched,
      site.blockedBy[0],
    ]),
    [
      [
        12,
        13,
        -1,
        "GAGTC",
        {
          ruleId: "reverse-a",
          offset: 1,
          modification: { pos: 15, type: "m6a", strand: 0 },
        },
      ],
    ],
  );
});

test("handles circular origin-crossing sites and wrapped modification coordinates", () => {
  // Circular sequence length 8. GATC starts at 6: seq[6..7] = GA and
  // seq[0..1] = TC. Cut = (6 + 1) % 8 = 7; offset 1 maps to pos 7.
  const seq = "TCAAAAGA";
  const scan = methylationAwareRestrictionScan(seq, GATC_I, {
    circular: true,
    modifications: [{ pos: -1, type: "m6a" }],
    rules: [
      {
        id: "wrap-a",
        enzyme: "SyntheticGatcI",
        offsets: [1],
        modification: "m6a",
      },
    ],
  });

  assert.equal(scan.ok, true, scan.reason);
  assert.deepEqual(scan.cutSites, []);
  assert.equal(scan.blockedSites.length, 1);
  assert.deepEqual(
    {
      start: scan.blockedSites[0].start,
      end: scan.blockedSites[0].end,
      cut: scan.blockedSites[0].cut,
      crossesOrigin: scan.blockedSites[0].crossesOrigin,
      matched: scan.blockedSites[0].matched,
      blockedBy: scan.blockedSites[0].blockedBy,
    },
    {
      start: 6,
      end: 10,
      cut: 7,
      crossesOrigin: true,
      matched: "GATC",
      blockedBy: [
        {
          ruleId: "wrap-a",
          offset: 1,
          modification: { pos: 7, type: "m6a", strand: 0 },
        },
      ],
    },
  );
});

test("reports invalid caller rules and modifications without throwing", () => {
  const scan = methylationAwareRestrictionScan("TTGATC", GATC_I, {
    modifications: [{ pos: 3, type: "m6a" }, { type: "m6a" }],
    rules: [
      {
        id: "valid",
        enzyme: "SyntheticGatcI",
        offsets: [1],
        modification: "m6a",
      },
      { id: "invalid-no-offset", enzyme: "SyntheticGatcI" },
    ],
  });

  assert.equal(scan.ok, true, scan.reason);
  assert.deepEqual(scan.warnings, [
    "some methylation rules were ignored as invalid",
    "some methylation modifications were ignored as invalid",
  ]);
  assert.equal(scan.summary.ruleCount, 1);
  assert.equal(scan.summary.modificationCount, 1);
  assert.equal(scan.summary.blockedCount, 1);
});

test("invalid inputs return explicit reasons", () => {
  const badSeq = methylationAwareRestrictionScan(null, GATC_I);
  assert.equal(badSeq.ok, false);
  assert.match(badSeq.reason, /sequence must be a string/);

  const empty = methylationAwareRestrictionScan("---", GATC_I);
  assert.equal(empty.ok, false);
  assert.match(empty.reason, /sequence is empty/);

  const noEnzyme = methylationAwareRestrictionScan("TTGATC", []);
  assert.equal(noEnzyme.ok, false);
  assert.match(noEnzyme.reason, /valid enzyme/);
});
