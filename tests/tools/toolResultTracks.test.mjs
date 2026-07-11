import assert from "node:assert/strict";
import test from "node:test";

import { createDocumentContext } from "../../src/features/tools/resultArtifactContext.js";
import {
  createToolResultTrack,
  junctionResultTracks,
  toOveSelectionLayer,
  upsertToolResultTrack,
} from "../../src/features/tools/toolResultTracks.js";
import { createToolRunProvenance } from "../../src/features/tools/toolRunProvenance.js";

const context = createDocumentContext({
  circular: true,
  documentId: "plasmid-a",
  sequence: "A".repeat(100),
});

test("circular result tracks preserve an origin-crossing range", () => {
  const track = createToolResultTrack({
    circular: true,
    context,
    end: 12,
    id: "amplicon",
    kind: "pcr",
    label: "PCR amplicon",
    sequenceLength: 100,
    start: 92,
  });
  assert.deepEqual(
    { start: track?.start, end: track?.end },
    { start: 92, end: 12 },
  );
  assert.equal(toOveSelectionLayer(track).hideCarets, true);
});

test("linear tracks reject reversed ranges instead of inventing biology", () => {
  assert.equal(
    createToolResultTrack({
      circular: false,
      context: { ...context, circular: false },
      end: 12,
      id: "invalid",
      kind: "digest",
      label: "Digest fragment",
      sequenceLength: 100,
      start: 92,
    }),
    null,
  );
});

test("result tracks require a stable source document context", () => {
  assert.equal(
    createToolResultTrack({
      end: 20,
      id: "unbound",
      kind: "pcr",
      label: "Unbound result",
      sequenceLength: 100,
      start: 10,
    }),
    null,
  );
  const track = createToolResultTrack({
    context,
    end: 20,
    id: "bound",
    kind: "pcr",
    label: "Bound result",
    sequenceLength: 100,
    start: 10,
  });
  assert.equal(track?.context.checksum, context.checksum);
  assert.equal(track?.context.documentId, "plasmid-a");
});

test("junction tracks anchor inter-base boundaries to their upstream base", () => {
  const tracks = junctionResultTracks({
    circular: true,
    context,
    junctions: [{ pos: 0 }, { pos: 25 }],
    label: "Clone junction",
    sequenceLength: 100,
  });
  assert.deepEqual(
    tracks.map(({ start, end }) => ({ start, end })),
    [
      { start: 99, end: 99 },
      { start: 24, end: 24 },
    ],
  );
});

test("publishing the same result updates its track without duplicating it", () => {
  const first = createToolResultTrack({
    end: 20,
    context,
    id: "amplicon",
    kind: "pcr",
    label: "PCR amplicon",
    sequenceLength: 100,
    start: 10,
  });
  const next = createToolResultTrack({
    end: 30,
    context,
    id: "amplicon",
    kind: "pcr",
    label: "PCR amplicon",
    sequenceLength: 100,
    start: 15,
  });
  const tracks = upsertToolResultTrack([first], next);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].start, 15);
  assert.equal(tracks[0].end, 30);
});

test("sequencing coverage keeps its group and renders as a thin OVE layer", () => {
  const provenance = createToolRunProvenance({
    createdAt: "2026-07-10T08:00:00.000Z",
    inputLength: 100,
    inputScope: "whole_sequence",
    parameters: { reads: 2 },
    toolId: "verify.sequencing",
  });
  const track = createToolResultTrack({
    color: "#059669",
    context,
    end: 80,
    group: "sequencing",
    id: "coverage",
    kind: "coverage",
    label: "Sequencing coverage",
    provenance,
    sequenceLength: 100,
    start: 20,
  });
  const layer = toOveSelectionLayer(track);
  assert.equal(track?.group, "sequencing");
  assert.equal(track?.provenance, provenance);
  assert.equal(layer.height, 4);
  assert.equal(layer.color, "#059669");
});
