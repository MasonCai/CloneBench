// B-v1: the verdict-headline "where are the changes" summary. Pure formatting of
// engine-produced variants into a 1-based, change-annotated position list.

import assert from "node:assert/strict";
import test from "node:test";

import { describeVariantPositions } from "../../src/features/sequencing/ui/evidenceDisplay.js";

test("describeVariantPositions: SNV uses 1-based position and ref→read change", () => {
  const out = describeVariantPositions(
    [{ type: "snv", refPos: 40, ref: "A", read: "C" }],
    { referenceLength: 80, circular: true },
  );
  assert.equal(out, "41 (A→C)");
});

test("describeVariantPositions: insertion and deletion labels", () => {
  const out = describeVariantPositions(
    [
      { type: "insertion", refPos: 9, bases: "TT" },
      { type: "deletion", refPos: 19, bases: "GA" },
    ],
    { referenceLength: 100, circular: false },
  );
  assert.equal(out, "10 (+TT), 20 (−GA)");
});

test("describeVariantPositions: caps the list and reports the overflow count", () => {
  const many = Array.from({ length: 9 }, (_, i) => ({
    type: "snv",
    refPos: i,
    ref: "A",
    read: "C",
  }));
  const out = describeVariantPositions(many, {
    referenceLength: 50,
    circular: true,
    limit: 6,
  });
  assert.ok(out.endsWith(" +3"), `expected overflow marker, got: ${out}`);
  assert.equal(out.split("),").length, 6);
});

test("describeVariantPositions: empty list is an empty string", () => {
  assert.equal(describeVariantPositions([], { referenceLength: 10 }), "");
  assert.equal(describeVariantPositions(undefined), "");
});
