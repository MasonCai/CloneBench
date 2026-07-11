// Golden tests for the deterministic virtual-gel display model.
//
// Fixture source/license: all fragment sizes are synthetic, hand-written values
// for this test file (CC0/no third-party ladder or vendor gel data). The model
// deliberately avoids proprietary ladder/staining tables: migration uses a
// documented log10(bp) display approximation and intensity uses DNA mass
// proportional to bp * copy count.
//
// Expected values are hand-derived from the file-header formula in
// src/features/enzymes/virtualGel.js:
// - position = (log10(max) - log10(size)) / (log10(max) - log10(min));
// - mass = bp * copies;
// - relativeIntensity = band mass / max band mass;
// - close positions within `resolution` merge into an unresolved band.
//
// Boundary coverage: exact migration/intensity, duplicate fragment sizes,
// unresolved close bands, display-range clamping, invalid inputs, and broad
// invariants over many deterministic fragment sets.
import assert from "node:assert/strict";
import { test } from "node:test";

import { digestFragments } from "../../src/features/analysis/digestFragments.js";
import { virtualGel } from "../../src/features/enzymes/virtualGel.js";

const sum = (items, selector) =>
  items.reduce((total, item) => total + selector(item), 0);

test("maps fragment sizes to log-scale migration and mass-based intensity", () => {
  const gel = virtualGel([100, 1000, 10000], {
    minSize: 100,
    maxSize: 10000,
    resolution: 0,
  });

  assert.equal(gel.reason, undefined);
  assert.deepEqual(gel.range, { minSize: 100, maxSize: 10000 });
  assert.deepEqual(
    gel.bands.map((band) => band.size),
    [10000, 1000, 100],
  );
  assert.deepEqual(
    gel.bands.map((band) => band.position),
    [0, 0.5, 1],
  );
  assert.deepEqual(
    gel.bands.map((band) => band.mass),
    [10000, 1000, 100],
  );
  assert.deepEqual(
    gel.bands.map((band) => band.relativeIntensity),
    [1, 0.1, 0.01],
  );
  assert.deepEqual(
    gel.bands.map((band) => band.massFraction),
    [0.9009, 0.0901, 0.009],
  );
  assert.deepEqual(gel.warnings, []);
});

test("accepts digest fragments and combines duplicate equal-size bands", () => {
  const fragments = digestFragments(2000, [500, 1000, 1500]);
  assert.deepEqual(
    fragments.map((fragment) => fragment.length),
    [500, 500, 500, 500],
  );

  const gel = virtualGel(fragments, {
    minSize: 100,
    maxSize: 10000,
    resolution: 0,
  });

  assert.equal(gel.bands.length, 1);
  assert.deepEqual(gel.fragments, [
    {
      size: 500,
      copies: 4,
      mass: 2000,
      massFraction: 1,
      relativeIntensity: 1,
      position: 0.6505,
    },
  ]);
  assert.deepEqual(gel.bands[0], {
    size: 500,
    sizes: [500],
    copies: 4,
    mass: 2000,
    massFraction: 1,
    relativeIntensity: 1,
    position: 0.6505,
    unresolved: false,
  });
});

test("merges close fragments into an unresolved band with exact warning", () => {
  const gel = virtualGel([1000, 980], {
    minSize: 100,
    maxSize: 10000,
    resolution: 0.01,
  });

  assert.equal(gel.bands.length, 1);
  assert.deepEqual(gel.bands[0], {
    size: 990,
    sizes: [1000, 980],
    copies: 2,
    mass: 1980,
    massFraction: 1,
    relativeIntensity: 1,
    position: 0.5022,
    unresolved: true,
  });
  assert.deepEqual(gel.fragments, [
    {
      size: 1000,
      copies: 1,
      mass: 1000,
      massFraction: 0.5051,
      relativeIntensity: 1,
      position: 0.5,
    },
    {
      size: 980,
      copies: 1,
      mass: 980,
      massFraction: 0.4949,
      relativeIntensity: 0.98,
      position: 0.5044,
    },
  ]);
  assert.deepEqual(gel.warnings, ["unresolved band contains 1000 bp, 980 bp"]);
});

test("clamps fragments outside the display range and warns", () => {
  const gel = virtualGel([50, 100, 10000, 20000], {
    minSize: 100,
    maxSize: 10000,
    resolution: 0,
  });

  assert.deepEqual(
    gel.fragments.map((fragment) => [fragment.size, fragment.position]),
    [
      [20000, 0],
      [10000, 0],
      [100, 1],
      [50, 1],
    ],
  );
  assert.deepEqual(gel.warnings, [
    "fragments outside display range are clamped",
    "unresolved band contains 20000 bp, 10000 bp",
    "unresolved band contains 100 bp, 50 bp",
  ]);
  assert.deepEqual(
    gel.bands.map((band) => ({
      sizes: band.sizes,
      position: band.position,
      unresolved: band.unresolved,
    })),
    [
      { sizes: [20000, 10000], position: 0, unresolved: true },
      { sizes: [100, 50], position: 1, unresolved: true },
    ],
  );
});

test("invalid fragments are ignored; all-invalid input returns a reason", () => {
  const mixed = virtualGel([1000, 0, -4, Number.NaN, { length: "x" }], {
    minSize: 100,
    maxSize: 10000,
  });

  assert.equal(mixed.reason, undefined);
  assert.equal(mixed.bands.length, 1);
  assert.deepEqual(mixed.warnings, ["ignored fragment with invalid size"]);

  const invalid = virtualGel([0, -1, Number.NaN, { length: "x" }]);
  assert.deepEqual(invalid.bands, []);
  assert.deepEqual(invalid.fragments, []);
  assert.equal(invalid.range, null);
  assert.match(invalid.reason, /no valid fragment sizes/);
  assert.deepEqual(invalid.warnings, ["ignored fragment with invalid size"]);
});

test("broad deterministic invariants: finite, sorted, normalized mass", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const fragments = [];
    for (let i = 0; i < 12; i++) {
      const size = 50 + ((seed * 97 + i * 431) % 12000);
      const copies = 1 + ((seed + i) % 3);
      fragments.push({ length: size, copies });
    }

    const gel = virtualGel(fragments, {
      minSize: 50,
      maxSize: 12050,
      resolution: 0.005,
    });

    assert.equal(gel.reason, undefined);
    assert.ok(gel.bands.length > 0);
    assert.ok(gel.fragments.length > 0);
    assert.ok(
      Math.abs(sum(gel.fragments, (fragment) => fragment.massFraction) - 1) <
        0.001,
      `fragment mass fractions sum to 1 for seed ${seed}`,
    );
    assert.ok(
      Math.abs(sum(gel.bands, (band) => band.massFraction) - 1) < 0.001,
      `band mass fractions sum to 1 for seed ${seed}`,
    );
    for (let i = 1; i < gel.bands.length; i++) {
      assert.ok(
        gel.bands[i - 1].position <= gel.bands[i].position,
        `bands sorted by migration for seed ${seed}`,
      );
    }
    for (const band of gel.bands) {
      assert.ok(Number.isFinite(band.position));
      assert.ok(band.position >= 0 && band.position <= 1);
      assert.ok(band.relativeIntensity > 0 && band.relativeIntensity <= 1);
      assert.ok(band.mass > 0);
    }
  }
});
