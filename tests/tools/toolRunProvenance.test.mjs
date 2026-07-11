// T9-B tool-run provenance contract.
//
// Fixture source/license: project-authored metadata only (CC0). No biological
// sequence is stored in this artifact; exact bases are bound by checksum in the
// separate DocumentContext contract.

import assert from "node:assert/strict";
import test from "node:test";

import {
  createToolRunProvenance,
  isToolRunProvenance,
} from "../../src/features/tools/toolRunProvenance.js";

test("captures the actual feature scope, coding direction, frame, and parameters", () => {
  const provenance = createToolRunProvenance({
    createdAt: "2026-07-10T08:00:00.000Z",
    documentName: "pUC19",
    documentVersion: 4,
    feature: { id: "amp-r", name: "AmpR", type: "CDS" },
    frame: 0,
    inputLength: 861,
    inputRange: { end: 2485, start: 1625 },
    inputScope: "feature",
    parameters: { frame: 0, geneticCode: "standard" },
    strand: -1,
    toolId: "analyze.codon-usage",
  });
  assert.equal(isToolRunProvenance(provenance), true);
  assert.deepEqual(provenance.feature, {
    id: "amp-r",
    name: "AmpR",
    type: "CDS",
  });
  assert.equal(provenance.strand, -1);
  assert.equal(provenance.frame, 0);
  assert.deepEqual(provenance.parameters, {
    frame: 0,
    geneticCode: "standard",
  });
});

test("normalizes safe scalar parameters without retaining sequence objects", () => {
  const provenance = createToolRunProvenance({
    createdAt: "2026-07-10T08:00:00.000Z",
    inputLength: 2686,
    inputScope: "whole_sequence",
    parameters: {
      circular: true,
      enzymes: ["EcoRI", "BamHI"],
      invalid: { sequence: "ACGT" },
    },
    toolId: "enzymes.digest-map",
  });
  assert.deepEqual(provenance.parameters, {
    circular: true,
    enzymes: "EcoRI, BamHI",
  });
  assert.equal(JSON.stringify(provenance).includes("ACGT"), false);
});

test("preserves an origin-crossing selection instead of sorting its coordinates", () => {
  const provenance = createToolRunProvenance({
    createdAt: "2026-07-10T08:00:00.000Z",
    inputLength: 21,
    inputRange: { end: 10, start: 90 },
    inputScope: "selection",
    toolId: "analyze.codon-usage",
  });
  assert.deepEqual(provenance.inputRange, { end: 10, start: 90 });
  assert.equal(provenance.inputLength, 21);
});

test("rejects missing tool ids, unknown scopes, and invalid lengths", () => {
  assert.throws(
    () =>
      createToolRunProvenance({
        inputLength: 10,
        inputScope: "selection",
      }),
    /toolId/,
  );
  assert.throws(
    () =>
      createToolRunProvenance({
        inputLength: 10,
        inputScope: "plasmid",
        toolId: "analyze.sequence-stats",
      }),
    /inputScope/,
  );
  assert.throws(
    () =>
      createToolRunProvenance({
        inputLength: -1,
        inputScope: "manual",
        toolId: "analyze.sequence-stats",
      }),
    /inputLength/,
  );
});
