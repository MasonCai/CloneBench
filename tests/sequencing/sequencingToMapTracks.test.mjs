// Golden geometry for T9 sequencing evidence on the plasmid/sequence views.
// Fixture source/license: project-authored synthetic coordinates (CC0). These
// cases cover circular origin crossing, inter-base insertions, deletions,
// duplicate read evidence, and the explicit rendering cap.
import assert from "node:assert/strict";
import test from "node:test";

import { sequencingToMapTracks } from "../../src/features/sequencing/sequencingToMapTracks.js";

const verdict = (variants = [], circular = true) => ({
  evidence: { circular, referenceLength: 10 },
  variants,
});

test("circular boundary coverage becomes one origin-crossing map track", () => {
  const result = sequencingToMapTracks(verdict(), {
    coveredRanges: [
      { start: 0, end: 2 },
      { start: 7, end: 9 },
    ],
  });
  assert.deepEqual(
    result.tracks.map(({ kind, start, end }) => ({ kind, start, end })),
    [{ kind: "coverage", start: 7, end: 2 }],
  );
});

test("variant tracks preserve SNV, insertion-boundary, and wrapped deletion geometry", () => {
  const result = sequencingToMapTracks(
    verdict([
      { type: "snv", refPos: 5, ref: "A", read: "T", readId: "r1" },
      { type: "snv", refPos: 5, ref: "A", read: "T", readId: "r2" },
      { type: "insertion", refPos: 0, bases: "GG", readId: "r3" },
      { type: "deletion", refPos: 9, bases: "ACG", readId: "r4" },
    ]),
    { coveredRanges: [] },
  );

  assert.deepEqual(
    result.tracks.map(
      ({ kind, labelKey, labelParams, start, end, color, group }) => ({
        kind,
        labelKey,
        labelParams,
        start,
        end,
        color,
        group,
      }),
    ),
    [
      {
        kind: "variant",
        labelKey: "verify.mapTrack.insertion",
        labelParams: { change: "+GG", count: 1, position: 1 },
        start: 9,
        end: 9,
        color: "#d97706",
        group: "sequencing",
      },
      {
        kind: "variant",
        labelKey: "verify.mapTrack.snv",
        labelParams: { change: "A→T", count: 2, position: 6 },
        start: 5,
        end: 5,
        color: "#dc2626",
        group: "sequencing",
      },
      {
        kind: "variant",
        labelKey: "verify.mapTrack.deletion",
        labelParams: { change: "−ACG", count: 1, position: 10 },
        start: 9,
        end: 1,
        color: "#7c3aed",
        group: "sequencing",
      },
    ],
  );
});

test("map rendering cap is explicit and counts omitted grouped positions", () => {
  const result = sequencingToMapTracks(
    verdict([
      { type: "snv", refPos: 1, ref: "A", read: "T" },
      { type: "snv", refPos: 2, ref: "C", read: "G" },
      { type: "snv", refPos: 3, ref: "G", read: "A" },
    ]),
    { coveredRanges: [] },
    { maxVariantTracks: 2 },
  );
  assert.equal(result.tracks.length, 2);
  assert.equal(result.omittedVariantCount, 1);
});

test("invalid reference evidence fails instead of inventing coordinates", () => {
  assert.throws(
    () => sequencingToMapTracks({ evidence: { referenceLength: 0 } }, {}),
    /positive referenceLength/,
  );
});
