// T9-B safe rerun request contract.
// Fixture source/license: project-authored metadata only (CC0). No biological
// sequence is retained; the request uses document checksums and safe parameters.

import assert from "node:assert/strict";
import test from "node:test";

import { createDocumentContext } from "../../src/features/tools/resultArtifactContext.js";
import { createToolResultRerunRequest } from "../../src/features/tools/toolResultRerun.js";
import { createToolRunProvenance } from "../../src/features/tools/toolRunProvenance.js";

const source = createDocumentContext({
  circular: true,
  documentId: "plasmid-a",
  sequence: "A".repeat(100),
});

const trackWith = (provenance) => ({ context: source, provenance });

test("restores a stale same-document tool range and safe parameters", () => {
  const request = createToolResultRerunRequest(
    trackWith(
      createToolRunProvenance({
        createdAt: "2026-07-10T08:00:00.000Z",
        inputLength: 21,
        inputRange: { end: 10, start: 90 },
        inputScope: "selection",
        parameters: { circular: true, enzymes: ["AatII", "BamHI"] },
        toolId: "enzymes.digest-map",
      }),
    ),
    createDocumentContext({
      circular: true,
      documentId: "plasmid-a",
      sequence: `${"A".repeat(99)}C`,
    }),
  );
  assert.equal(request.ok, true);
  assert.equal(request.contextStatus, "stale");
  assert.deepEqual(request.inputRange, { end: 10, start: 90 });
  assert.deepEqual(request.parameters, {
    circular: true,
    enzymes: "AatII, BamHI",
  });
});

test("invalid historical coordinates fall back to manual review", () => {
  const request = createToolResultRerunRequest(
    trackWith(
      createToolRunProvenance({
        createdAt: "2026-07-10T08:00:00.000Z",
        inputLength: 21,
        inputRange: { end: 10, start: 90 },
        inputScope: "selection",
        toolId: "primers.design-pcr",
      }),
    ),
    createDocumentContext({
      circular: false,
      documentId: "plasmid-a",
      sequence: "A".repeat(80),
    }),
  );
  assert.equal(request.ok, true);
  assert.equal(request.inputRange, null);
  assert.equal(request.inputScope, "manual");
  assert.equal(request.warning, "input-range-unavailable");
});

test("blocks document mismatch and tracks without provenance", () => {
  const other = createDocumentContext({
    circular: true,
    documentId: "plasmid-b",
    sequence: "A".repeat(100),
  });
  const provenance = createToolRunProvenance({
    createdAt: "2026-07-10T08:00:00.000Z",
    inputLength: 100,
    inputScope: "whole_sequence",
    toolId: "verify.sequencing",
  });
  assert.deepEqual(createToolResultRerunRequest(trackWith(provenance), other), {
    ok: false,
    reason: "document-mismatch",
  });
  assert.deepEqual(createToolResultRerunRequest({ context: source }, source), {
    ok: false,
    reason: "missing-provenance",
  });
});
