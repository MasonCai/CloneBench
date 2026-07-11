// Cut-site pair geometry tests.
//
// Fixture source/license: synthetic cut-position examples derived from the
// project demo pUC19 length metadata and deterministic BsmBI scan output; no
// private sequence content. Expected results cover circular two-cut fragment
// spans and linear cut-to-cut distance display.

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  cutSitePairDistance,
  cutSitePairSelectionRange,
  cutSitePairSpanSegments,
} from "../../src/features/analysis/cutSitePair.js";

test("circular pair reports the selected direction and complementary fragment", () => {
  assert.deepEqual(cutSitePairDistance(2686, 3, 45, { circular: true }), {
    complement: 2644,
    first: 3,
    second: 45,
    shortest: 42,
    span: 42,
  });
});

test("circular pair wraps through the origin when selected in reverse order", () => {
  assert.deepEqual(cutSitePairDistance(2686, 45, 3, { circular: true }), {
    complement: 42,
    first: 45,
    second: 3,
    shortest: 42,
    span: 2644,
  });
});

test("linear pair reports only the absolute distance between cut positions", () => {
  assert.deepEqual(cutSitePairDistance(1000, 45, 3, { circular: false }), {
    complement: null,
    first: 45,
    second: 3,
    shortest: 42,
    span: 42,
  });
});

test("span segments draw the selected circular direction", () => {
  assert.deepEqual(cutSitePairSpanSegments(2686, 3, 45, { circular: true }), [
    { end: 45, length: 42, start: 3 },
  ]);
});

test("span segments split a selected circular direction across origin", () => {
  assert.deepEqual(cutSitePairSpanSegments(2686, 45, 3, { circular: true }), [
    { end: 2686, length: 2641, start: 45 },
    { end: 3, length: 3, start: 0 },
  ]);
});

test("selection range covers the selected cut-to-cut fragment", () => {
  assert.deepEqual(cutSitePairSelectionRange(2686, 3, 45, { circular: true }), {
    end: 44,
    start: 3,
  });
});

test("selection range wraps across the circular origin", () => {
  assert.deepEqual(cutSitePairSelectionRange(2686, 45, 3, { circular: true }), {
    end: 2,
    start: 45,
  });
});

test("selection range on a linear sequence is direction-independent", () => {
  assert.deepEqual(
    cutSitePairSelectionRange(1000, 45, 3, { circular: false }),
    {
      end: 44,
      start: 3,
    },
  );
});
