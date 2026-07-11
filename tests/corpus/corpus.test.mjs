// Golden-assertion scaffold (node --test). Proves the corpus load + golden-compare
// pipeline works end to end on committed synthetic fixtures, and surfaces which
// team-provided real fixtures are still missing (without failing on them).
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  hasGolden,
  listSyntheticIds,
  loadGolden,
  loadSynthetic,
  missingTeamFixtures,
  REQUIRED_TEAM_FIXTURES,
  summarizeSequence,
} from "./loadCorpus.mjs";

const syntheticIds = listSyntheticIds();

test("at least one synthetic fixture exists", () => {
  assert.ok(
    syntheticIds.length > 0,
    "expected fixtures in tests/corpus/synthetic/",
  );
});

for (const id of syntheticIds) {
  test(`synthetic golden matches: ${id}`, () => {
    assert.ok(hasGolden(id), `missing golden tests/corpus/golden/${id}.json`);
    const summary = summarizeSequence(loadSynthetic(id));
    assert.deepEqual(summary, loadGolden(id).summary);
  });
}

// Informational only — never fails. Real correctness golden tests against these
// team fixtures land in T3 / T5 / v0.2 once the files are provided.
test("team corpus status (informational)", () => {
  const missing = missingTeamFixtures();
  const have = REQUIRED_TEAM_FIXTURES.length - missing.length;
  console.log(
    `team corpus: ${have}/${REQUIRED_TEAM_FIXTURES.length} present` +
      (missing.length ? `; awaiting: ${missing.join(", ")}` : ""),
  );
  assert.ok(true);
});
