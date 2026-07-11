// Initial virtual-digest selection tests.
//
// Fixture source/license: synthetic enzyme rows shaped like restrictionScan
// output; no private sequence content or third-party enzyme database data.

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  initialDigestSelection,
  orderDigestCutters,
  toggleDigestSelection,
} from "../../src/features/analysis/digestSelection.js";

const cutters = [
  { cutCount: 2, name: "BsmBI" },
  { cutCount: 1, name: "EcoRI" },
  { cutCount: 1, name: "BamHI" },
];

test("uses preferred enzyme names when they are available", () => {
  assert.deepEqual(initialDigestSelection(cutters, ["BsmBI"]), ["BsmBI"]);
});

test("deduplicates preferred names while preserving order", () => {
  assert.deepEqual(
    initialDigestSelection(cutters, ["BsmBI", "EcoRI", "BsmBI"]),
    ["BsmBI", "EcoRI"],
  );
});

test("caps preferred enzymes at the SnapGene-style digest lane limit", () => {
  const fiveCutters = [
    ...cutters,
    { cutCount: 1, name: "HindIII" },
    { cutCount: 1, name: "KpnI" },
  ];

  assert.deepEqual(
    initialDigestSelection(fiveCutters, [
      "BsmBI",
      "EcoRI",
      "BamHI",
      "HindIII",
      "KpnI",
    ]),
    ["BsmBI", "EcoRI", "BamHI", "HindIII"],
  );
});

test("falls back to the first unique cutter when preferred names are absent", () => {
  assert.deepEqual(initialDigestSelection(cutters, ["NotI"]), ["EcoRI"]);
});

test("returns an empty selection when no preferred or unique cutter exists", () => {
  assert.deepEqual(
    initialDigestSelection([{ cutCount: 2, name: "BsmBI" }]),
    [],
  );
});

test("orders selected cutters first while preserving selected order", () => {
  assert.deepEqual(
    orderDigestCutters(cutters, ["BamHI", "BsmBI"]).map(
      (cutter) => cutter.name,
    ),
    ["BamHI", "BsmBI", "EcoRI"],
  );
});

test("keeps unselected cutters in their original order", () => {
  assert.deepEqual(
    orderDigestCutters(cutters, ["EcoRI"]).map((cutter) => cutter.name),
    ["EcoRI", "BsmBI", "BamHI"],
  );
});

test("toggleDigestSelection adds enzymes until the lane limit", () => {
  assert.deepEqual(
    toggleDigestSelection(["BsmBI", "EcoRI", "BamHI", "HindIII"], "KpnI"),
    ["BsmBI", "EcoRI", "BamHI", "HindIII"],
  );
});

test("toggleDigestSelection removes an already selected enzyme", () => {
  assert.deepEqual(
    toggleDigestSelection(["BsmBI", "EcoRI", "BamHI"], "EcoRI"),
    ["BsmBI", "BamHI"],
  );
});
