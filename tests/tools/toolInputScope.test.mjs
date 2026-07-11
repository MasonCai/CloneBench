// T9-B tool input-scope coordinate tests.
//
// Fixture source/license: project-authored synthetic sequences (CC0). Expected
// ranges are hand-derived from 0-based inclusive OVE coordinates.

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  chooseAvailableInputScope,
  extractFeatureSequence,
  extractSelectionSequence,
  resolveSelectedFeature,
} from "../../src/features/tools/toolInputScope.js";

test("extracts an inclusive linear selection", () => {
  assert.deepEqual(extractSelectionSequence("AACCGGTT", { start: 2, end: 5 }), {
    circular: false,
    crossesOrigin: false,
    end: 5,
    length: 4,
    ok: true,
    sequence: "CCGG",
    start: 2,
  });
});

test("extracts a circular selection that crosses the origin", () => {
  assert.deepEqual(
    extractSelectionSequence("AACCGGTT", {
      circular: true,
      start: 6,
      end: 1,
    }),
    {
      circular: true,
      crossesOrigin: true,
      end: 1,
      length: 4,
      ok: true,
      sequence: "TTAA",
      start: 6,
    },
  );
});

test("rejects invalid coordinates instead of guessing", () => {
  assert.equal(
    extractSelectionSequence("AACCGGTT", { start: 6, end: 1 }).reason,
    "reversed-linear-range",
  );
  assert.equal(
    extractSelectionSequence("AACCGGTT", { start: -1, end: 2 }).reason,
    "out-of-range",
  );
});

test("chooses the preferred available scope and falls back explicitly", () => {
  const contract = {
    allowedInputScopes: ["selection", "manual"],
    defaultInputScope: "selection",
  };
  assert.equal(
    chooseAvailableInputScope({
      ...contract,
      availableScopes: { manual: true, selection: true },
    }),
    "selection",
  );
  assert.equal(
    chooseAvailableInputScope({
      ...contract,
      availableScopes: { manual: true, selection: false },
    }),
    "manual",
  );
});

test("extracts a minus-strand CDS in coding orientation with codon_start", () => {
  assert.deepEqual(
    extractFeatureSequence(
      "AAGCCATGTT",
      {
        end: 7,
        id: "cds-minus",
        name: "reverse CDS",
        notes: { codon_start: ["2"] },
        start: 2,
        strand: -1,
        type: "CDS",
      },
      { circular: false },
    ),
    {
      circular: false,
      codonStart: 1,
      crossesOrigin: false,
      end: 7,
      id: "cds-minus",
      length: 6,
      name: "reverse CDS",
      ok: true,
      sequence: "CATGGC",
      start: 2,
      strand: -1,
      type: "CDS",
    },
  );
});

test("extracts an origin-crossing CDS before applying strand orientation", () => {
  const feature = {
    end: 1,
    name: "origin CDS",
    start: 6,
    strand: -1,
    type: "CDS",
  };
  assert.deepEqual(
    extractFeatureSequence("AACCGGTT", feature, { circular: true }),
    {
      circular: true,
      codonStart: 0,
      crossesOrigin: true,
      end: 1,
      id: null,
      length: 4,
      name: "origin CDS",
      ok: true,
      sequence: "TTAA",
      start: 6,
      strand: -1,
      type: "CDS",
    },
  );
});

test("resolves feature metadata and refuses ambiguous coordinate-only matches", () => {
  const features = [
    { end: 8, id: "cds", name: "gene", start: 3, strand: -1, type: "CDS" },
    {
      end: 8,
      id: "tag",
      name: "tag",
      start: 3,
      strand: 1,
      type: "misc_feature",
    },
  ];
  assert.equal(
    resolveSelectedFeature(features, { end: 8, id: "cds", start: 3 }),
    features[0],
  );
  assert.equal(resolveSelectedFeature(features, { end: 8, start: 3 }), null);
  assert.equal(
    resolveSelectedFeature([features[0]], { end: 8, start: 3 }),
    features[0],
  );
});
