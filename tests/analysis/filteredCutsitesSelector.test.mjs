// Regression coverage for the OVE cutsite selector used by the editor map.
//
// Fixture source/license: synthetic cutsite objects, project-authored for UI
// filter semantics. No biological sequence content or third-party enzyme
// database data is used here.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import * as esbuild from "esbuild";

import { NO_VISIBLE_ENZYME_VALUE } from "../../src/features/analysis/enzymeMapVisibility.js";

globalThis.localStorage = {
  getItem: () => "false",
};

const bundlePath = path.join(
  os.tmpdir(),
  `clonebench-filtered-cutsites-selector-${Date.now()}.cjs`,
);

await esbuild.build({
  bundle: true,
  entryPoints: ["src/view/selectors/filteredCutsitesSelector.jsx"],
  format: "cjs",
  logLevel: "silent",
  outfile: bundlePath,
  platform: "node",
});

const require = createRequire(import.meta.url);
const filteredCutsitesSelector = require(bundlePath).default;

after(async () => {
  await fs.rm(bundlePath, { force: true });
});

const cutsites = {
  cutsitesByName: {
    bamhi: [{ id: "bamhi-1" }],
    ecori: [{ id: "ecori-1" }],
  },
};

test("filteredCutsitesSelector keeps no-filter OVE behavior unchanged", () => {
  const result = filteredCutsitesSelector.resultFunc(cutsites, [], false);

  assert.deepEqual(Object.keys(result.cutsitesByName).sort(), [
    "bamhi",
    "ecori",
  ]);
  assert.equal(result.cutsiteTotalCount, 2);
  assert.deepEqual(result.cutsitesArray.map((cutsite) => cutsite.id).sort(), [
    "bamhi-1",
    "ecori-1",
  ]);
});

test("filteredCutsitesSelector renders CloneBench empty map filters as empty", () => {
  const result = filteredCutsitesSelector.resultFunc(
    cutsites,
    [
      {
        label: "No enzymes shown on map",
        value: NO_VISIBLE_ENZYME_VALUE,
      },
    ],
    false,
  );

  assert.deepEqual(result.cutsitesByName, {});
  assert.deepEqual(result.cutsitesArray, []);
  assert.deepEqual(result.cutsitesById, {});
  assert.equal(result.cutsiteTotalCount, 0);
  assert.equal(result.cutsiteIntersectionCount, 0);
});

test("filteredCutsitesSelector lets the CloneBench empty map sentinel override stale enzyme options", () => {
  const result = filteredCutsitesSelector.resultFunc(
    cutsites,
    [
      {
        label: "No enzymes shown on map",
        value: NO_VISIBLE_ENZYME_VALUE,
      },
      { label: "EcoRI", value: "ecori" },
    ],
    false,
  );

  assert.deepEqual(result.cutsitesByName, {});
  assert.deepEqual(result.cutsitesArray, []);
  assert.deepEqual(result.cutsitesById, {});
  assert.equal(result.cutsiteTotalCount, 0);
  assert.equal(result.cutsiteIntersectionCount, 0);
});

test("filteredCutsitesSelector still renders a normal explicit enzyme filter", () => {
  const result = filteredCutsitesSelector.resultFunc(
    cutsites,
    [{ label: "EcoRI", value: "ecori" }],
    false,
  );

  assert.deepEqual(Object.keys(result.cutsitesByName), ["ecori"]);
  assert.equal(result.cutsiteTotalCount, 1);
  assert.deepEqual(
    result.cutsitesArray.map((cutsite) => cutsite.id),
    ["ecori-1"],
  );
});
