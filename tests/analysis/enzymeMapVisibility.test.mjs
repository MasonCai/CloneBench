// Tests for the editor enzyme-map visibility helper.
//
// Fixture source/license: synthetic restrictionScan-shaped rows, project-authored
// for UI filtering semantics. Expected values are hand-derived from the row
// fields, not from external enzyme databases or SnapGene private content.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  enzymeMapFilterOptions,
  enzymeMapVisibilitySummary,
  NO_VISIBLE_ENZYME_VALUE,
  visibleEnzymesForMap,
} from "../../src/features/analysis/enzymeMapVisibility.js";

const restriction = {
  cutters: [
    {
      name: "EcoRI",
      cutCount: 1,
      cutStyle: "inside",
      length: 6,
      overhang: "5'",
      positions: [396],
      site: "GAATTC",
    },
    {
      name: "BsmBI",
      cutCount: 2,
      cutStyle: "outside",
      length: 6,
      overhang: "5'",
      positions: [3, 45],
      site: "CGTCTC",
    },
    {
      name: "DraI",
      cutCount: 3,
      cutStyle: "inside",
      length: 6,
      overhang: "blunt",
      positions: [10, 20, 30],
      site: "TTTAAA",
    },
  ],
  nonCutters: [
    {
      name: "NotI",
      cutCount: 0,
      cutStyle: "inside",
      length: 8,
      overhang: "5'",
      positions: [],
      site: "GCGGCCGC",
    },
  ],
};

const restrictionWithGeometryOnlyTypeIis = {
  cutters: [
    {
      name: "BsaI",
      cutBottom: 11,
      cutCount: 1,
      cutTop: 7,
      length: 6,
      overhang: "5'",
      positions: [1760],
      site: "GGTCTC",
    },
  ],
  nonCutters: [],
};

test("visibleEnzymesForMap mirrors SnapGene-style default single cutters", () => {
  assert.deepEqual(
    visibleEnzymesForMap(restriction, {
      enzymeSet: "snapgene",
      resultMode: "cutters",
    }).map((enzyme) => enzyme.name),
    ["EcoRI"],
  );
});

test("visibleEnzymesForMap always excludes enzymes hidden from the map", () => {
  assert.deepEqual(
    visibleEnzymesForMap(restriction, {
      enzymeSet: "all",
      hiddenNames: new Set(["EcoRI"]),
      visibility: "shown",
    }).map((enzyme) => enzyme.name),
    ["BsmBI", "DraI"],
  );
  assert.deepEqual(
    visibleEnzymesForMap(restriction, {
      enzymeSet: "all",
      hiddenNames: new Set(["EcoRI"]),
      visibility: "hidden",
    }).map((enzyme) => enzyme.name),
    ["BsmBI", "DraI"],
  );
  assert.deepEqual(
    visibleEnzymesForMap(restriction, {
      enzymeSet: "all",
      hiddenNames: new Set(["EcoRI"]),
      visibility: "all",
    }).map((enzyme) => enzyme.name),
    ["BsmBI", "DraI"],
  );
  assert.deepEqual(
    enzymeMapFilterOptions(restriction, {
      enzymeSet: "all",
      hiddenNames: new Set(["EcoRI", "BsmBI", "DraI"]),
      visibility: "hidden",
    }),
    [{ label: "No matching enzymes", value: NO_VISIBLE_ENZYME_VALUE }],
  );
});

test("visibleEnzymesForMap supports Type IIS, blunt, unique, and multi filters", () => {
  assert.deepEqual(
    visibleEnzymesForMap(restriction, {
      enzymeSet: "typeIis",
      resultMode: "cutters",
    }).map((enzyme) => enzyme.name),
    ["BsmBI"],
  );
  assert.deepEqual(
    visibleEnzymesForMap(restriction, {
      enzymeSet: "blunt",
      resultMode: "cutters",
    }).map((enzyme) => enzyme.name),
    ["DraI"],
  );
  assert.deepEqual(
    visibleEnzymesForMap(restriction, {
      enzymeSet: "all",
      resultMode: "cutters",
      scope: "unique",
    }).map((enzyme) => enzyme.name),
    ["EcoRI"],
  );
  assert.deepEqual(
    visibleEnzymesForMap(restriction, {
      enzymeSet: "all",
      resultMode: "cutters",
      scope: "multi",
    }).map((enzyme) => enzyme.name),
    ["BsmBI", "DraI"],
  );
});

test("visibleEnzymesForMap detects Type IIS from cut geometry", () => {
  assert.deepEqual(
    visibleEnzymesForMap(restrictionWithGeometryOnlyTypeIis, {
      enzymeSet: "typeIis",
      resultMode: "cutters",
    }).map((enzyme) => enzyme.name),
    ["BsaI"],
  );
});

test("enzymeMapFilterOptions returns OVE filter options, never an empty all-sites filter", () => {
  assert.deepEqual(
    enzymeMapFilterOptions(restriction, {
      enzymeSet: "all",
      query: "Eco",
    }),
    [{ label: "EcoRI", value: "ecori" }],
  );
  assert.deepEqual(
    enzymeMapFilterOptions(restriction, {
      enzymeSet: "all",
      emptyLabel: "No enzymes shown on map",
      query: "not-here",
    }),
    [{ label: "No enzymes shown on map", value: NO_VISIBLE_ENZYME_VALUE }],
  );
});

test("enzymeMapFilterOptions keeps hidden-list review out of the SVG map", () => {
  assert.deepEqual(
    enzymeMapFilterOptions(restriction, {
      enzymeSet: "all",
      hiddenNames: new Set(["EcoRI"]),
      visibility: "hidden",
    }).map((option) => option.value),
    ["bsmbi", "drai"],
  );
});

test("enzymeMapVisibilitySummary separates panel review rows from map rendering", () => {
  assert.deepEqual(
    enzymeMapVisibilitySummary(restriction, {
      enzymeSet: "all",
      hiddenNames: new Set(["EcoRI"]),
      visibility: "hidden",
    }),
    {
      displayedCount: 1,
      displayedNames: ["EcoRI"],
      hiddenCount: 1,
      mapCandidateCount: 2,
      mapCandidateNames: ["BsmBI", "DraI"],
      mapStatus: "visible",
      mapVisibleCount: 2,
      mapVisibleNames: ["BsmBI", "DraI"],
    },
  );

  assert.deepEqual(
    enzymeMapVisibilitySummary(restriction, {
      enzymeSet: "all",
      hiddenNames: new Set(["EcoRI", "BsmBI", "DraI"]),
      visibility: "hidden",
    }),
    {
      displayedCount: 3,
      displayedNames: ["EcoRI", "BsmBI", "DraI"],
      hiddenCount: 3,
      mapCandidateCount: 0,
      mapCandidateNames: [],
      mapStatus: "empty",
      mapVisibleCount: 0,
      mapVisibleNames: [],
    },
  );
});

test("enzymeMapVisibilitySummary reports zero actual map enzymes when the layer is off", () => {
  assert.deepEqual(
    enzymeMapVisibilitySummary(restriction, {
      enzymeSet: "all",
      mapLayerVisible: false,
      visibility: "shown",
    }),
    {
      displayedCount: 3,
      displayedNames: ["EcoRI", "BsmBI", "DraI"],
      hiddenCount: 0,
      mapCandidateCount: 3,
      mapCandidateNames: ["EcoRI", "BsmBI", "DraI"],
      mapStatus: "layerOff",
      mapVisibleCount: 0,
      mapVisibleNames: [],
    },
  );
});

test("enzymeMapVisibilitySummary marks noncutter lists as not map-applicable", () => {
  assert.deepEqual(
    enzymeMapVisibilitySummary(restriction, {
      enzymeSet: "all",
      resultMode: "noncutters",
      visibility: "shown",
    }),
    {
      displayedCount: 1,
      displayedNames: ["NotI"],
      hiddenCount: 0,
      mapCandidateCount: 0,
      mapCandidateNames: [],
      mapStatus: "notApplicable",
      mapVisibleCount: 0,
      mapVisibleNames: [],
    },
  );
});
