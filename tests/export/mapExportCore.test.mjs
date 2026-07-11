import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildMapExportFileName,
  getRasterDimensions,
  normalizeExportDpi,
  parseSvgLength,
  parseViewBoxSize,
  resolveSvgSize,
  sanitizeExportBaseName,
  sequenceLengthLabel,
} from "../../src/features/export/mapExportCore.js";

test("export DPI is rounded and clamped to publication-safe bounds", () => {
  assert.equal(normalizeExportDpi(undefined), 300);
  assert.equal(normalizeExportDpi(299), 300);
  assert.equal(normalizeExportDpi(450.4), 450);
  assert.equal(normalizeExportDpi(5000), 1200);
});

test("file names are filesystem-safe without hiding the sequence name", () => {
  assert.equal(
    sanitizeExportBaseName(' plasmid:<bad>|name?.gb " '),
    "plasmid--bad--name-.gb -",
  );
  assert.equal(buildMapExportFileName("../", "SVG"), "ibioflow-map-map.svg");
  assert.equal(
    buildMapExportFileName("plasmid", "PNG", "linear-map"),
    "plasmid-linear-map.png",
  );
});

test("SVG dimensions prefer explicit width and height before viewBox", () => {
  assert.equal(parseSvgLength("720px"), 720);
  assert.deepEqual(parseViewBoxSize("-10 -20 300 400"), {
    height: 400,
    width: 300,
  });
  assert.deepEqual(
    resolveSvgSize({
      height: "420",
      viewBox: "-10 -20 300 400",
      width: "640",
    }),
    { height: 420, width: 640 },
  );
  assert.deepEqual(resolveSvgSize({ viewBox: "0 0 300 400" }), {
    height: 400,
    width: 300,
  });
});

test("PNG raster dimensions scale from CSS px to requested DPI", () => {
  assert.deepEqual(getRasterDimensions({ dpi: 300, height: 96, width: 192 }), {
    height: 300,
    scale: 3.125,
    width: 600,
  });
});

test("PNG raster dimensions are clamped to the canvas cap (no blank export)", () => {
  // 2000px @ 1200 DPI would be 25000px (>16384 cap) -> blank PNG; clamp to fit.
  assert.deepEqual(
    getRasterDimensions({ dpi: 1200, height: 2000, width: 2000 }),
    {
      height: 16384,
      scale: 8.192,
      width: 16384,
    },
  );
});

test("sequence length labels use actual sequence length before size fallback", () => {
  assert.equal(sequenceLengthLabel({ sequence: "atgc", size: 99 }), "4 bp");
  assert.equal(sequenceLengthLabel({ size: 1234 }), "1234 bp");
});
