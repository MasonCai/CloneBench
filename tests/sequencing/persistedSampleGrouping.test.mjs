// Project-authored metadata fixtures only (CC0). No sequence content.

import assert from "node:assert/strict";
import test from "node:test";

import { buildPersistedSampleGroupingReview } from "../../src/features/sequencing/persistedSampleGrouping.js";
import {
  buildSampleAnalysisPlan,
  SAMPLE_ANALYSIS_MODE,
} from "../../src/features/sequencing/sampleAnalysisPlan.js";

const assets = [
  { id: "asset-f", originalName: "A01_F.ab1", byteSize: 10 },
  { id: "asset-r", originalName: "A01_R.ab1", byteSize: 11 },
];

test("confirmed managed sample bindings become persistent run boundaries", () => {
  const review = buildPersistedSampleGroupingReview(
    [
      {
        id: "sample-a01",
        name: "A01",
        state: "ready",
        bindings: [
          { assetId: "asset-f", role: "forward", confirmedAt: "2026-07-16" },
          { assetId: "asset-r", role: "reverse", confirmedAt: "2026-07-16" },
        ],
      },
    ],
    assets,
  );
  const plan = buildSampleAnalysisPlan(
    review,
    assets.map((asset) => ({ name: asset.originalName })),
  );
  assert.equal(plan.mode, SAMPLE_ANALYSIS_MODE.PER_SAMPLE);
  assert.deepEqual(plan.plans[0].readIndexes, [0, 1]);
  assert.equal(plan.plans[0].sampleId, "sample-a01");
  assert.equal(plan.plans[0].sampleName, "A01");
});

test("unconfirmed or incomplete managed grouping blocks analysis", () => {
  const review = buildPersistedSampleGroupingReview(
    [
      {
        id: "sample-a01",
        name: "A01",
        state: "pending",
        bindings: [{ assetId: "asset-f", role: "forward", confirmedAt: null }],
      },
    ],
    assets,
  );
  const plan = buildSampleAnalysisPlan(
    review,
    assets.map((asset) => ({ name: asset.originalName })),
  );
  assert.equal(plan.mode, SAMPLE_ANALYSIS_MODE.BLOCKED);
  assert.ok(plan.reasonCodes.includes("grouping_review_required"));
});
