// C-stage clone input and construction provenance contract.
// Fixture source/license: project-authored synthetic sequences (CC0).

import assert from "node:assert/strict";
import test from "node:test";

import {
  buildConstructionHistory,
  cloneInputDescriptor,
  createCloneInputSource,
} from "../../src/features/cloning/cloneInputProvenance.js";

test("vector, insert, and part sources retain document/version/coordinate identity", () => {
  const vector = createCloneInputSource({
    circular: true,
    documentId: "vector-1",
    documentName: "pVector",
    documentVersion: 4,
    role: "vector",
    sequence: "GAATTCAAAAGGATCC",
    sourceKind: "library",
  });
  const insert = createCloneInputSource({
    documentId: "insert-1",
    documentName: "insert CDS",
    documentVersion: 2,
    end: 8,
    role: "insert",
    sequence: "ATGAAACCCTAA",
    sourceKind: "library",
    start: 1,
  });
  assert.deepEqual(cloneInputDescriptor(vector), {
    checksum: vector.checksum,
    circular: true,
    documentId: "vector-1",
    documentName: "pVector",
    documentVersion: 4,
    end: 15,
    length: 16,
    role: "vector",
    sourceKind: "library",
    start: 0,
    wrapsOrigin: false,
  });
  assert.equal(insert.start, 1);
  assert.equal(insert.end, 8);
  assert.equal("sequence" in cloneInputDescriptor(insert), false);
});

test("construction history connects product to inputs, steps, junctions, primers, and assumptions", () => {
  const source = createCloneInputSource({
    role: "part",
    sequence: "GGTCTCAAAAGAGACC",
  });
  const history = buildConstructionHistory({
    assumptions: ["unique product order"],
    enzymes: ["BsaI"],
    junctions: [{ pos: 4 }],
    method: "goldenGate",
    primers: [{ name: "mut-fwd", sequence: "ATGC" }],
    sources: [source],
    steps: [{ op: "digest-parts" }],
    warnings: ["synthetic fixture"],
  });
  assert.equal(history.schemaVersion, 1);
  assert.equal(history.sources[0].role, "part");
  assert.equal(history.sources[0].sequence, undefined);
  assert.equal(history.junctions[0].pos, 4);
  assert.equal(history.primers[0].name, "mut-fwd");
});

test("invalid roles, coordinates, and methods are rejected", () => {
  assert.throws(
    () => createCloneInputSource({ role: "mystery", sequence: "ATGC" }),
    /role/,
  );
  assert.throws(
    () =>
      createCloneInputSource({ role: "insert", sequence: "ATGC", start: 9 }),
    /coordinates/,
  );
  assert.throws(() => buildConstructionHistory({ method: "" }), /method/);
});
