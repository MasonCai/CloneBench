// Golden tests for deterministic editor next-action suggestions.
//
// Fixture source/license: project-authored UI workflow metadata only
// (CC0/no biological sequence content). These tests assert routing and priority,
// not biological correctness.

import assert from "node:assert/strict";
import { test } from "node:test";

import { suggestEditorNextActions } from "../../src/features/tools/editorNextActions.js";

test("does not suggest actions for an empty sequence", () => {
  assert.deepEqual(suggestEditorNextActions({ sequenceLength: 0 }), []);
});

test("prioritizes common-feature annotation when new candidates exist", () => {
  const actions = suggestEditorNextActions({
    commonFeatureCandidateCount: 2,
    featureCount: 3,
    primerCount: 1,
    sequenceLength: 2686,
  });
  assert.deepEqual(
    actions.map((action) => action.actionId),
    [
      "annotate-common-features",
      "plan-clone",
      "verify-sequence",
      "design-primers",
    ],
  );
  assert.equal(actions[0].toolId, "analyze.common-feature-annotation");
  assert.deepEqual(actions[0].reasonParams, { count: 2 });
});

test("nudges annotation and primer design when a raw sequence is unannotated", () => {
  const actions = suggestEditorNextActions({
    commonFeatureCandidateCount: 0,
    featureCount: 0,
    primerCount: 0,
    sequenceLength: 900,
  });
  assert.deepEqual(
    actions.map((action) => [action.actionId, action.toolId]),
    [
      ["review-common-features", "analyze.common-feature-annotation"],
      ["design-primers", "primers.design-pcr"],
      ["plan-clone", "clone.plan"],
      ["verify-sequence", "verify.parse-and-verify"],
    ],
  );
});

test("respects the requested limit", () => {
  assert.deepEqual(
    suggestEditorNextActions({
      commonFeatureCandidateCount: 1,
      featureCount: 2,
      limit: 2,
      sequenceLength: 1200,
    }).map((action) => action.actionId),
    ["annotate-common-features", "plan-clone"],
  );
});
