// Golden tests for customEnzymeLibrary.js.
//
// Fixture source/license: all custom enzyme records are synthetic user-library
// examples written for this test file (CC0/no third-party sequence content).
// Built-in enzyme names are used only to assert conflict handling against the
// project-owned self-curated registry; no REBASE/GPL database, vendor table,
// SnapGene private material, pLannotate output, or Apple font is bundled.
//
// Expected values are hand-derived from the documented restriction-enzyme
// geometry: cutTop/cutBottom are 0-based top-strand bond offsets, overhang is
// 5' when cutBottom > cutTop, 3' when cutBottom < cutTop, and blunt when equal.
//
// Boundary coverage: sticky/blunt normalization, Type IIS outside-site cuts,
// panel/favorite resolution, duplicate and built-in name rejection, invalid
// IUPAC site rejection, and contradictory overhang rejection.
import assert from "node:assert/strict";
import { test } from "node:test";

import { customEnzymeLibrary } from "../../src/features/enzymes/customEnzymeLibrary.js";
import { findCutSites } from "../../src/features/enzymes/findCutSites.js";

test("normalizes custom sticky and blunt enzymes and resolves panels", () => {
  const library = customEnzymeLibrary(
    [
      { name: " MySticky ", site: "gaattc", cutTop: 1, cutBottom: 5 },
      { name: "MyBlunt", site: "cccggg", cutTop: 3, cutBottom: 3 },
    ],
    {
      favoriteNames: ["MySticky"],
      panels: { cloning: ["MyBlunt", "MySticky"] },
    },
  );

  assert.equal(library.ok, true);
  assert.deepEqual(library.summary, {
    customCount: 2,
    builtInCount: 0,
    totalCount: 2,
    favoriteCount: 1,
    panelCount: 1,
    warningCount: 0,
    errorCount: 0,
  });
  assert.deepEqual(library.enzymes, [
    {
      name: "MySticky",
      site: "GAATTC",
      cutTop: 1,
      cutBottom: 5,
      overhang: "5'",
      length: 6,
    },
    {
      name: "MyBlunt",
      site: "CCCGGG",
      cutTop: 3,
      cutBottom: 3,
      overhang: "blunt",
      length: 6,
    },
  ]);
  assert.deepEqual(
    library.favorites.map((enzyme) => enzyme.name),
    ["MySticky"],
  );
  assert.deepEqual(
    library.panels[0].enzymes.map((enzyme) => enzyme.name),
    ["MyBlunt", "MySticky"],
  );
});

test("supports Type IIS-like custom enzymes with outside-site cut offsets", () => {
  const library = customEnzymeLibrary([
    {
      name: "UserBsaLike",
      site: "GGTCTC",
      cutTop: 7,
      cutBottom: 11,
      overhang: "5'",
    },
  ]);

  assert.equal(library.ok, true);
  assert.deepEqual(library.enzymes[0], {
    name: "UserBsaLike",
    site: "GGTCTC",
    cutTop: 7,
    cutBottom: 11,
    overhang: "5'",
    length: 6,
  });
  assert.deepEqual(findCutSites("AAAGGTCTCACGT", library.enzymes[0]), [10]);
});

test("can include built-ins while keeping custom names unambiguous", () => {
  const library = customEnzymeLibrary(
    [{ name: "ProjectOnly", site: "GANTC", cutTop: 1, cutBottom: 4 }],
    {
      includeBuiltIns: true,
      favoriteNames: ["EcoRI", "ProjectOnly"],
      panels: { favoriteCutters: ["EcoRI", "ProjectOnly"] },
    },
  );

  assert.equal(library.ok, true);
  assert.ok(library.summary.builtInCount > 40);
  assert.equal(library.summary.customCount, 1);
  assert.equal(library.summary.totalCount, library.summary.builtInCount + 1);
  assert.deepEqual(
    library.favorites.map((enzyme) => enzyme.name),
    ["EcoRI", "ProjectOnly"],
  );
});

test("reports missing panel and favorite names as warnings, not false success", () => {
  const library = customEnzymeLibrary(
    [{ name: "OnlyOne", site: "ACGT", cutTop: 1, cutBottom: 3 }],
    {
      favoriteNames: ["OnlyOne", "MissingFav"],
      panels: { panelA: ["OnlyOne", "MissingPanel"] },
    },
  );

  assert.equal(library.ok, true);
  assert.equal(library.summary.favoriteCount, 1);
  assert.equal(library.summary.warningCount, 2);
  assert.deepEqual(library.panels[0].missing, ["MissingPanel"]);
  assert.ok(library.warnings.some((warning) => /MissingFav/.test(warning)));
  assert.ok(library.warnings.some((warning) => /MissingPanel/.test(warning)));
});

test("rejects duplicate, built-in-conflicting, invalid, and contradictory entries", () => {
  const library = customEnzymeLibrary([
    { name: "Dup", site: "ACGT", cutTop: 1, cutBottom: 3 },
    { name: "dup", site: "TGCA", cutTop: 1, cutBottom: 3 },
    { name: "EcoRI", site: "GAATTC", cutTop: 1, cutBottom: 5 },
    { name: "BadSite", site: "ACZ", cutTop: 1, cutBottom: 2 },
    { name: "AllN", site: "NNNN", cutTop: 1, cutBottom: 3 },
    {
      name: "WrongOverhang",
      site: "ACGT",
      cutTop: 1,
      cutBottom: 3,
      overhang: "3'",
    },
  ]);

  assert.equal(library.ok, false);
  assert.equal(library.enzymes.length, 0);
  assert.equal(library.summary.errorCount, 5);
  assert.match(library.reason, /duplicate custom enzyme name/);
  assert.match(library.reason, /conflicts with built-in enzyme/);
  assert.match(library.reason, /unsupported IUPAC/);
  assert.match(library.reason, /concrete base/);
  assert.match(library.reason, /contradicts cut geometry/);
});

test("rejects non-array entries and out-of-range cuts explicitly", () => {
  const library = customEnzymeLibrary(
    { name: "NotArray", site: "ACGT", cutTop: 1, cutBottom: 3 },
    { maxCutOffset: 10 },
  );
  assert.equal(library.ok, false);
  assert.match(library.reason, /entries must be an array/);

  const badCut = customEnzymeLibrary(
    [{ name: "TooFar", site: "ACGT", cutTop: 1, cutBottom: 11 }],
    { maxCutOffset: 10 },
  );
  assert.equal(badCut.ok, false);
  assert.match(badCut.reason, /between 0 and 10/);
});

test("rejects fractional cut offsets instead of silently truncating them", () => {
  // Regression: a fractional cutTop/cutBottom must be rejected with the
  // "must be integers" error, not silently truncated (1.5 -> 1), which would
  // quietly move where the enzyme cuts (and change the derived overhang).
  const fracTop = customEnzymeLibrary([
    { name: "Frac", site: "GAATTC", cutTop: 1.5, cutBottom: 5 },
  ]);
  assert.equal(fracTop.ok, false);
  assert.equal(fracTop.enzymes.length, 0);
  assert.match(fracTop.reason, /must be integers/);

  const fracBottom = customEnzymeLibrary([
    { name: "Frac2", site: "GAATTC", cutTop: 1, cutBottom: 4.9 },
  ]);
  assert.equal(fracBottom.ok, false);
  assert.match(fracBottom.reason, /must be integers/);

  // A genuine integer still passes and derives the right overhang.
  const ok = customEnzymeLibrary([
    { name: "Good", site: "GAATTC", cutTop: 1, cutBottom: 5 },
  ]);
  assert.equal(ok.ok, true);
  assert.equal(ok.enzymes[0].overhang, "5'");
});
