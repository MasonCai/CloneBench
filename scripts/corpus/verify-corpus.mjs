#!/usr/bin/env node
// Reports corpus status: synthetic fixtures, golden coverage, and which
// team-provided real fixtures are still missing. Never prints sequence content.
// Exit non-zero only on a real scaffold error (a synthetic fixture without a golden).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  hasGolden,
  listSyntheticIds,
  loadJson,
  missingTeamFixtures,
  REQUIRED_TEAM_FIXTURES,
} from "../../tests/corpus/loadCorpus.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const synthetic = listSyntheticIds();
const missingGolden = synthetic.filter((id) => !hasGolden(id));
const missingTeam = missingTeamFixtures();
const haveTeam = REQUIRED_TEAM_FIXTURES.length - missingTeam.length;

console.log("=== ibioflow corpus status ===");
console.log(`synthetic fixtures : ${synthetic.length}`);
if (missingGolden.length) {
  console.log(`  missing golden   : ${missingGolden.join(", ")}`);
}
console.log(
  `team fixtures      : ${haveTeam}/${REQUIRED_TEAM_FIXTURES.length} present`,
);
if (missingTeam.length) {
  console.log(`  awaiting team    : ${missingTeam.join(", ")}`);
}

// Synthetic sequencing-verification verdict corpus (v0.2 / T9). Asserted by
// tests/corpus/sequencingVerdict.test.mjs; here we only report its coverage.
try {
  const verdicts = loadJson(
    join(here, "..", "..", "tests", "corpus", "sequencing-verdicts.json"),
  );
  const byVerdict = {};
  for (const s of verdicts.scenarios) {
    byVerdict[s.expected.verdict] = (byVerdict[s.expected.verdict] || 0) + 1;
  }
  const breakdown = Object.entries(byVerdict)
    .map(([k, v]) => `${v} ${k}`)
    .join(", ");
  console.log(
    `verdict corpus     : ${verdicts.scenarios.length} scenarios (${breakdown})`,
  );
} catch {
  console.log("verdict corpus     : (sequencing-verdicts.json missing)");
}

console.log("(no sequence content is printed, by design)");

process.exit(missingGolden.length ? 1 : 0);
