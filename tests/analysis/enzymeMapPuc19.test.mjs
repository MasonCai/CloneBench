// Regression coverage for the pUC19 editor Enzymes panel -> OVE map contract.
//
// Fixture source/license: src/exampleData/exampleSequenceData.jsx embeds pUC19
// from NCBI GenBank L09137.2, a public reference. Expected enzyme names are
// hand-checked from the app's curated enzyme table and the current example map;
// no REBASE, SnapGene private content, or third-party enzyme database is used.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { getCutsitesFromSequence } from "@teselagen/sequence-utils";

import {
  enzymeMapFilterOptions,
  enzymeMapVisibilitySummary,
  NO_VISIBLE_ENZYME_VALUE,
  visibleEnzymesForMap,
} from "../../src/features/analysis/enzymeMapVisibility.js";
import { restrictionSummary } from "../../src/features/analysis/restrictionMap.js";
import {
  enrichRestrictionRows,
  splitRestrictionRows,
} from "../../src/features/analysis/restrictionScanRows.js";
import { findCutSites } from "../../src/features/enzymes/findCutSites.js";
import CLONEBENCH_OVE_RESTRICTION_ENZYMES from "../../src/features/enzymes/oveRestrictionEnzymes.js";
import ENZYMES from "../../src/features/enzymes/restrictionEnzymes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const loadExampleSequenceData = () => {
  const file = path.join(
    __dirname,
    "../../src/exampleData/exampleSequenceData.jsx",
  );
  const source = fs
    .readFileSync(file, "utf8")
    .replace("export default", "globalThis.__clonebenchExample =");
  const context = {};
  vm.runInNewContext(source, context, { filename: file });
  return context.__clonebenchExample;
};

const buildRestriction = (sequence, circular) => {
  const enzymeCuts = ENZYMES.map((enzyme) => ({
    name: enzyme.name,
    positions: findCutSites(sequence, enzyme, { circular }),
  }));
  const summary = restrictionSummary(sequence.length, enzymeCuts);
  const rows = enrichRestrictionRows(summary.enzymes, ENZYMES);
  const { cutters, nonCutters } = splitRestrictionRows(rows);
  return {
    circular,
    cutterCount: cutters.length,
    cutters,
    nonCutterCount: nonCutters.length,
    nonCutters,
    sequenceLength: sequence.length,
    uniqueCount: summary.uniqueCutters.length,
  };
};

const lowerCaseCutsitesByName = (sequence, circular) => {
  const cutsites = getCutsitesFromSequence(
    sequence,
    circular,
    Object.values(CLONEBENCH_OVE_RESTRICTION_ENZYMES),
  );
  return Object.fromEntries(
    Object.entries(cutsites).map(([name, sites]) => [
      name.toLowerCase(),
      sites,
    ]),
  );
};

test("pUC19 shown-only enzyme map options are drawable by OVE", () => {
  const example = loadExampleSequenceData();
  const restriction = buildRestriction(example.sequence, example.circular);
  const shownOnMap = visibleEnzymesForMap(restriction, {
    enzymeSet: "snapgene",
    resultMode: "cutters",
    scope: "all",
  });

  assert.deepEqual(
    shownOnMap.map((enzyme) => enzyme.name),
    [
      "AatII",
      "BamHI",
      "BsaI",
      "EcoRI",
      "HindIII",
      "KasI",
      "KpnI",
      "NdeI",
      "PstI",
      "SacI",
      "SalI",
      "SapI",
      "ScaI",
      "SmaI",
      "SphI",
      "XbaI",
      "XmaI",
    ],
  );

  const options = enzymeMapFilterOptions(restriction, {
    enzymeSet: "snapgene",
    resultMode: "cutters",
    scope: "all",
  });
  const oveCutsites = lowerCaseCutsitesByName(
    example.sequence,
    example.circular,
  );

  assert.equal(options.length, 17);
  for (const option of options) {
    assert.notEqual(option.value, NO_VISIBLE_ENZYME_VALUE);
    assert.ok(
      oveCutsites[option.value]?.length > 0,
      `${option.label} should have OVE cutsites`,
    );
  }
});

test("pUC19 hidden-only review never redraws hidden enzymes on the map", () => {
  const example = loadExampleSequenceData();
  const restriction = buildRestriction(example.sequence, example.circular);
  const shownOptions = enzymeMapFilterOptions(restriction, {
    enzymeSet: "snapgene",
    resultMode: "cutters",
    scope: "all",
  });

  const hiddenOptions = enzymeMapFilterOptions(restriction, {
    enzymeSet: "snapgene",
    hiddenNames: new Set(["EcoRI"]),
    resultMode: "cutters",
    scope: "all",
    visibility: "hidden",
  });

  assert.equal(
    hiddenOptions.some((option) => option.value === "ecori"),
    false,
  );
  assert.equal(hiddenOptions.length, 16);

  assert.deepEqual(
    enzymeMapFilterOptions(restriction, {
      enzymeSet: "snapgene",
      hiddenNames: new Set(shownOptions.map((option) => option.label)),
      resultMode: "cutters",
      scope: "all",
      visibility: "hidden",
    }),
    [{ label: "No matching enzymes", value: NO_VISIBLE_ENZYME_VALUE }],
  );

  assert.deepEqual(
    enzymeMapVisibilitySummary(restriction, {
      enzymeSet: "snapgene",
      hiddenNames: new Set(shownOptions.map((option) => option.label)),
      resultMode: "cutters",
      scope: "all",
      visibility: "hidden",
    }),
    {
      displayedCount: 17,
      displayedNames: shownOptions.map((option) => option.label),
      hiddenCount: 17,
      mapCandidateCount: 0,
      mapCandidateNames: [],
      mapStatus: "empty",
      mapVisibleCount: 0,
      mapVisibleNames: [],
    },
  );

  assert.deepEqual(
    enzymeMapVisibilitySummary(restriction, {
      enzymeSet: "snapgene",
      hiddenNames: new Set(["EcoRI"]),
      mapLayerVisible: false,
      resultMode: "cutters",
      scope: "all",
      visibility: "shown",
    }),
    {
      displayedCount: 16,
      displayedNames: shownOptions
        .map((option) => option.label)
        .filter((name) => name !== "EcoRI"),
      hiddenCount: 1,
      mapCandidateCount: 16,
      mapCandidateNames: shownOptions
        .map((option) => option.label)
        .filter((name) => name !== "EcoRI"),
      mapStatus: "layerOff",
      mapVisibleCount: 0,
      mapVisibleNames: [],
    },
  );
});
