import assert from "node:assert/strict";
import test from "node:test";

import {
  assessArtifactContext,
  canonicalSequence,
  createDocumentContext,
  rebindDocumentContext,
  sequenceChecksum,
} from "../../src/features/tools/resultArtifactContext.js";

test("sequence checksum is deterministic SHA-256 over canonical sequence", () => {
  assert.equal(canonicalSequence(" ac gt\n"), "ACGT");
  assert.equal(
    sequenceChecksum(" ac gt\n"),
    "sha256:1dff3e84fe7877e0673b69bbddcf40124e396e3f9943dd890c91b6a09adb9af0",
  );
  assert.equal(
    sequenceChecksum(""),
    "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  );
});

test("artifact context distinguishes current, stale, and mismatched documents", () => {
  const source = createDocumentContext({
    circular: true,
    documentId: "plasmid-a",
    sequence: "ATGCATGC",
  });
  assert.deepEqual(assessArtifactContext(source, source), {
    reason: null,
    status: "current",
  });
  assert.deepEqual(
    assessArtifactContext(
      source,
      createDocumentContext({
        circular: true,
        documentId: "plasmid-a",
        sequence: "ATGCATGT",
      }),
    ),
    { reason: "checksum-changed", status: "stale" },
  );
  assert.deepEqual(
    assessArtifactContext(
      source,
      createDocumentContext({
        circular: true,
        documentId: "plasmid-b",
        sequence: "ATGCATGC",
      }),
    ),
    { reason: "document-changed", status: "mismatch" },
  );
});

test("length and topology changes are stale and a safe id rebind preserves checksum", () => {
  const source = createDocumentContext({
    circular: true,
    documentId: "new",
    sequence: "ATGC",
  });
  assert.equal(
    assessArtifactContext(
      source,
      createDocumentContext({
        circular: true,
        documentId: "new",
        sequence: "ATGCA",
      }),
    ).reason,
    "length-changed",
  );
  assert.equal(
    assessArtifactContext(
      source,
      createDocumentContext({
        circular: false,
        documentId: "new",
        sequence: "ATGC",
      }),
    ).reason,
    "topology-changed",
  );
  const rebound = rebindDocumentContext(source, "saved-id");
  assert.equal(rebound.documentId, "saved-id");
  assert.equal(rebound.checksum, source.checksum);
});
