// Golden tests for restriction-scan row enrichment. The fixture is synthetic
// and uses this repository's self-built enzyme table; no REBASE/SnapGene private
// content is bundled.
import assert from "node:assert/strict";
import { test } from "node:test";

import { restrictionSummary } from "../../src/features/analysis/restrictionMap.js";
import {
  enrichRestrictionRows,
  splitRestrictionRows,
} from "../../src/features/analysis/restrictionScanRows.js";
import { findCutSites } from "../../src/features/enzymes/findCutSites.js";
import ENZYMES from "../../src/features/enzymes/restrictionEnzymes.js";
import { loadGolden, loadSynthetic } from "../corpus/loadCorpus.mjs";

const fixture = loadSynthetic("restriction-scan-metadata-001");
const golden = loadGolden("restriction-scan-metadata-001");

const scanFixtureRows = () => {
  const summary = restrictionSummary(
    fixture.sequence.length,
    ENZYMES.map((enzyme) => ({
      name: enzyme.name,
      positions: findCutSites(fixture.sequence, enzyme, {
        circular: fixture.circular,
      }),
    })),
  );
  return enrichRestrictionRows(summary.enzymes, ENZYMES);
};

test("restriction scan rows include cut geometry metadata", () => {
  const rows = scanFixtureRows();
  const byName = new Map(rows.map((row) => [row.name, row]));

  for (const expected of golden.expectedRows) {
    assert.deepEqual(
      {
        cutBottom: byName.get(expected.name)?.cutBottom,
        cutCount: byName.get(expected.name)?.cutCount,
        cutStyle: byName.get(expected.name)?.cutStyle,
        cutTop: byName.get(expected.name)?.cutTop,
        length: byName.get(expected.name)?.length,
        name: byName.get(expected.name)?.name,
        overhang: byName.get(expected.name)?.overhang,
        positions: byName.get(expected.name)?.positions,
        site: byName.get(expected.name)?.site,
      },
      expected,
    );
  }
});

test("restriction scan row split keeps non-cutters inspectable", () => {
  const rows = scanFixtureRows();
  const split = splitRestrictionRows(rows);

  assert.equal(
    split.cutters.some((row) => row.name === "EcoRI"),
    true,
  );
  assert.equal(
    split.cutters.some((row) => row.name === "BsaI"),
    true,
  );
  assert.equal(
    split.nonCutters.some((row) => row.name === "NotI"),
    true,
  );
  assert.equal(split.cutters.length + split.nonCutters.length, rows.length);
});
