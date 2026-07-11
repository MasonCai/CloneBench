// Golden tests for compatibleEnds.js.
//
// Fixture source/license: enzyme examples use the repo's self-built common
// enzyme registry and textbook-canonical cut geometry already licensed and
// documented for restrictionEnzymes.js. Manual overhang examples are synthetic
// CC0 strings written for this test. No REBASE database, pLannotate data,
// SnapGene private content, or vendor table is bundled.
//
// Expected values are hand-derived from cutTop/cutBottom geometry:
// - EcoRI/MfeI -> 5' AATT compatible; BamHI/BglII -> 5' GATC compatible;
// - XbaI/SpeI -> 5' CTAG compatible, usually a non-regenerating junction;
// - KpnI -> 3' GTAC; PstI -> 3' TGCA, so they are incompatible;
// - blunt ends ligate only to blunt ends;
// - Type IIS enzyme entries alone do not define the NNNN overhang and must
//   require caller-provided overhangSeq.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  checkCompatibleEnds,
  restrictionEnd,
} from "../../src/features/enzymes/compatibleEnds.js";

test("derives ordinary enzyme overhangs from cut geometry", () => {
  assert.deepEqual(restrictionEnd("EcoRI"), {
    kind: "5'",
    seq: "AATT",
    source: { name: "EcoRI", type: "enzyme" },
  });
  assert.deepEqual(restrictionEnd("BamHI"), {
    kind: "5'",
    seq: "GATC",
    source: { name: "BamHI", type: "enzyme" },
  });
  assert.deepEqual(restrictionEnd("KpnI"), {
    kind: "3'",
    seq: "GTAC",
    source: { name: "KpnI", type: "enzyme" },
  });
  assert.deepEqual(restrictionEnd("SmaI"), {
    kind: "blunt",
    seq: "",
    source: { name: "SmaI", type: "enzyme" },
  });
});

test("reports textbook-compatible 5' cohesive-end enzyme families", () => {
  const ecoMfe = checkCompatibleEnds("EcoRI", "MfeI");
  assert.equal(ecoMfe.compatible, true);
  assert.equal(ecoMfe.left.seq, "AATT");
  assert.equal(ecoMfe.right.seq, "AATT");
  assert.ok(
    ecoMfe.warnings.some((warning) => /non-regenerating/.test(warning)),
    `warnings: ${ecoMfe.warnings.join("; ")}`,
  );

  const bamBgl = checkCompatibleEnds("BamHI", "BglII");
  assert.equal(bamBgl.compatible, true);
  assert.equal(bamBgl.left.seq, "GATC");
  assert.equal(bamBgl.right.seq, "GATC");

  const xbaSpe = checkCompatibleEnds("XbaI", "SpeI");
  assert.equal(xbaSpe.compatible, true);
  assert.equal(xbaSpe.left.seq, "CTAG");
  assert.equal(xbaSpe.right.seq, "CTAG");
});

test("rejects incompatible sticky ends and blunt/sticky mixes with reasons", () => {
  const ecoBam = checkCompatibleEnds("EcoRI", "BamHI");
  assert.equal(ecoBam.compatible, false);
  assert.match(ecoBam.reason, /not complementary/);

  const bluntSticky = checkCompatibleEnds("SmaI", "EcoRI");
  assert.equal(bluntSticky.compatible, false);
  assert.match(bluntSticky.reason, /blunt ends only/);

  const kpnPst = checkCompatibleEnds("KpnI", "PstI");
  assert.equal(kpnPst.compatible, false);
  assert.equal(kpnPst.left.kind, "3'");
  assert.equal(kpnPst.left.seq, "GTAC");
  assert.equal(kpnPst.right.seq, "TGCA");
  assert.match(kpnPst.reason, /not complementary/);
});

test("blunt enzymes are mutually compatible", () => {
  const result = checkCompatibleEnds("SmaI", "EcoRV");

  assert.equal(result.compatible, true);
  assert.equal(result.left.kind, "blunt");
  assert.equal(result.right.kind, "blunt");
  assert.equal(result.reason, undefined);
  assert.deepEqual(result.warnings, []);
});

test("Type IIS entries require caller-defined overhang sequence", () => {
  const missing = checkCompatibleEnds("BsaI", "BamHI");

  assert.equal(missing.compatible, false);
  assert.equal(
    missing.left.reason,
    "compatibleEnds: BsaI cuts outside the recognition site; pass overhangSeq",
  );
  assert.match(missing.reason, /pass overhangSeq/);

  const defined = checkCompatibleEnds(
    { enzyme: "BsaI", overhangSeq: "GATC" },
    "BamHI",
  );
  assert.equal(defined.compatible, true);
  assert.equal(defined.left.kind, "5'");
  assert.equal(defined.left.seq, "GATC");
  assert.equal(defined.left.source.name, "BsaI");
  assert.equal(defined.right.seq, "GATC");
});

test("manual overhangs obey reverse-complement polarity and reject ambiguity", () => {
  const compatible = checkCompatibleEnds(
    { kind: "5'", seq: "ACTG" },
    { kind: "5'", seq: "CAGT" },
  );
  assert.equal(compatible.compatible, true);
  assert.equal(compatible.left.source.type, "manual");
  assert.equal(compatible.right.source.type, "manual");

  const wrongPolarity = checkCompatibleEnds(
    { kind: "5'", seq: "ACTG" },
    { kind: "3'", seq: "CAGT" },
  );
  assert.equal(wrongPolarity.compatible, false);
  assert.ok(wrongPolarity.reason.includes("same 5'/3' polarity"));

  const ambiguous = checkCompatibleEnds(
    { kind: "5'", seq: "AANN" },
    { kind: "5'", seq: "NNTT" },
  );
  assert.equal(ambiguous.compatible, false);
  assert.match(ambiguous.reason, /ambiguous N/);
});
