// Project-authored async state scenarios only (CC0, no sequence data).
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createSequencingRunGuard,
  referenceStateForImportedSet,
} from "../../src/features/sequencing/resultsWorkspaceGuard.js";

test("an invalidated async run can never commit into newer inputs", () => {
  const guard = createSequencingRunGuard();
  const firstRun = guard.begin();
  assert.equal(guard.isCurrent(firstRun), true);

  guard.invalidate();
  assert.equal(guard.isCurrent(firstRun), false);

  const secondRun = guard.begin();
  assert.equal(guard.isCurrent(firstRun), false);
  assert.equal(guard.isCurrent(secondRun), true);
});

test("importing a set without GenBank clears both old reference modes", () => {
  const state = referenceStateForImportedSet({
    reference: null,
    reads: [{ name: "new-result.ab1" }],
  });
  assert.deepEqual(state, {
    refSource: "file",
    libraryRefId: "",
    reference: null,
  });
});

test("a GenBank from the new set is the only imported reference", () => {
  const nextReference = { name: "new-design.gbk" };
  assert.deepEqual(
    referenceStateForImportedSet({ reference: nextReference, reads: [] }),
    {
      refSource: "file",
      libraryRefId: "",
      reference: nextReference,
    },
  );
});
