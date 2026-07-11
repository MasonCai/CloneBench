import assert from "node:assert/strict";
import test from "node:test";

import {
  buildAlignmentRunPayload,
  runLocalAlignment,
} from "../../src/view/ToolBar/localAlignment.js";

test("runLocalAlignment returns Redux-ready tracks for multiple sequence alignment", async () => {
  const sequences = [
    { name: "template", sequence: "AACCGGTT" },
    { name: "read", sequence: "CCGG" },
  ];

  const result = await runLocalAlignment(sequences);
  const payload = buildAlignmentRunPayload(sequences, result);

  assert.equal(payload.pairwiseAlignments, undefined);
  assert.equal(payload.alignmentTracks.length, 2);
  assert.deepEqual(
    payload.alignmentTracks.map((track) => track.sequenceData.name),
    ["template", "read"],
  );
  assert.deepEqual(
    payload.alignmentTracks.map((track) => track.alignmentData.sequence),
    ["AACCGGTT", "--CCGG--"],
  );
});

test("runLocalAlignment keeps pairwise tracks mapped to the template and each read", async () => {
  const sequences = [
    { name: "template", sequence: "AACCGGTT" },
    { name: "read-one", sequence: "CCGG" },
    { name: "read-two", sequence: "AACCGG" },
  ];

  const result = await runLocalAlignment(sequences, {
    isPairwiseAlignment: true,
  });
  const payload = buildAlignmentRunPayload(sequences, result);

  assert.equal(payload.alignmentTracks, undefined);
  assert.equal(payload.pairwiseAlignments.length, 2);
  assert.deepEqual(
    payload.pairwiseAlignments.map((pair) =>
      pair.map((track) => track.sequenceData.name),
    ),
    [
      ["template", "read-one"],
      ["template", "read-two"],
    ],
  );
  payload.pairwiseAlignments.forEach((pair) => {
    assert.equal(
      pair[0].alignmentData.sequence.length,
      pair[1].alignmentData.sequence.length,
    );
  });
});

test("runLocalAlignment anchors sequencing reads to the selected reference locally", async () => {
  const sequences = [
    { name: "reference", sequence: "AACCGGTT" },
    { name: "read", sequence: "CCGG" },
  ];

  const result = await runLocalAlignment(sequences, {
    isAlignToRefSeq: true,
  });
  const payload = buildAlignmentRunPayload(sequences, result);

  assert.equal(payload.alignmentTracks.length, 2);
  assert.deepEqual(
    payload.alignmentTracks.map((track) =>
      track.alignmentData.sequence.replaceAll("-", ""),
    ),
    ["AACCGGTT", "CCGG"],
  );
  assert.equal(
    payload.alignmentTracks[0].alignmentData.sequence.length,
    payload.alignmentTracks[1].alignmentData.sequence.length,
  );
});
