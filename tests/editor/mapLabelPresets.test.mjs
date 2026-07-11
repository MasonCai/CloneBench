// T9-C map-label density presets.
// Fixture source/license: project-authored synthetic restriction rows (CC0).

import assert from "node:assert/strict";
import test from "node:test";

import { NO_VISIBLE_ENZYME_VALUE } from "../../src/features/analysis/enzymeMapVisibility.js";
import { buildMapLabelPreset } from "../../src/features/editor/mapLabelPresets.js";

const restriction = {
  cutters: [
    { cutCount: 1, length: 6, name: "EcoRI", positions: [2] },
    { cutCount: 2, length: 6, name: "BsmBI", positions: [4, 8] },
  ],
};

test("key features hide cutsite labels without discarding the current filter", () => {
  const current = [{ label: "EcoRI", value: "ecori" }];
  const preset = buildMapLabelPreset({
    currentEnzymeOptions: current,
    preset: "key_features",
    restriction,
  });
  assert.deepEqual(preset.enzymeOptions, current);
  assert.deepEqual(preset.labelVisibility, {
    cutsites: false,
    features: true,
    parts: true,
    primers: true,
  });
});

test("unique and all enzyme presets produce deterministic map filters", () => {
  assert.deepEqual(
    buildMapLabelPreset({ preset: "unique_cuts", restriction }).enzymeOptions,
    [{ label: "EcoRI", value: "ecori" }],
  );
  assert.deepEqual(
    buildMapLabelPreset({ preset: "all_enzymes", restriction }).enzymeOptions,
    [
      { label: "EcoRI", value: "ecori" },
      { label: "BsmBI", value: "bsmbi" },
    ],
  );
});

test("selected-only shows exactly selected cutters or an explicit empty filter", () => {
  assert.deepEqual(
    buildMapLabelPreset({
      preset: "selected_only",
      restriction,
      selectedNames: ["BsmBI", "missing", "BsmBI"],
    }).enzymeOptions,
    [{ label: "BsmBI", value: "bsmbi" }],
  );
  assert.equal(
    buildMapLabelPreset({ preset: "selected_only", restriction })
      .enzymeOptions[0].value,
    NO_VISIBLE_ENZYME_VALUE,
  );
});
