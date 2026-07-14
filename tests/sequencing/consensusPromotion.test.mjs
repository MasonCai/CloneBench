// Synthetic CC0 consensus records. This test exercises only the existing
// structured parser and Library command preparation; no vendor data is used.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CONSENSUS_PROMOTION_REASON,
  prepareConsensusPromotion,
  selectConsensusPromotionCandidate,
} from "../../src/features/sequencing/consensusPromotion.js";

test("offers promotion only for one no-reference consensus asset", () => {
  const consensus = { name: "clone-consensus.fasta" };
  assert.equal(
    selectConsensusPromotionCandidate([consensus], { hasReference: false }),
    consensus,
  );
  assert.equal(
    selectConsensusPromotionCandidate([consensus], { hasReference: true }),
    null,
  );
  assert.equal(
    selectConsensusPromotionCandidate([consensus, { name: "second.fasta" }], {
      hasReference: false,
    }),
    null,
  );
  assert.equal(
    selectConsensusPromotionCandidate([{ name: "sample.ab1" }], {
      hasReference: false,
    }),
    null,
  );
  assert.equal(
    selectConsensusPromotionCandidate([{ name: "sample_R1.fastq" }], {
      hasReference: false,
    }),
    null,
  );
});

test("prepares one reviewed consensus for the existing Library create command", async () => {
  const result = await prepareConsensusPromotion({
    circular: true,
    existingNames: ["Observed clone"],
    source: {
      name: "observed.fasta",
      content: ">Observed clone\nACGTACGT\n",
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.input.name, "Observed clone (2)");
  assert.equal(result.input.sequence, "ACGTACGT");
  assert.equal(result.input.circular, true);
  assert.equal(result.input.formatOrigin, "fasta");
  assert.equal(result.input.sourcePath, "observed.fasta");
  assert.deepEqual(result.input.tags, []);
  const sequenceData = JSON.parse(result.input.sequenceDataJson);
  assert.equal(sequenceData.name, "Observed clone (2)");
  assert.equal(sequenceData.sequence, "ACGTACGT");
  assert.equal(sequenceData.size, 8);
  assert.equal(sequenceData.circular, true);
  assert.deepEqual(sequenceData.features, []);
});

test("refuses multi-record and lossy consensus files without silent guessing", async () => {
  const multiple = await prepareConsensusPromotion({
    circular: false,
    source: {
      name: "mixed.fasta",
      content: ">one\nACGT\n>two\nTGCA\n",
    },
  });
  assert.deepEqual(
    { ok: multiple.ok, reason: multiple.reason, count: multiple.recordCount },
    {
      ok: false,
      reason: CONSENSUS_PROMOTION_REASON.MULTIPLE_RECORDS,
      count: 2,
    },
  );

  const lossy = await prepareConsensusPromotion({
    circular: false,
    source: { name: "lossy.fasta", content: ">lossy\nACGTXACGT\n" },
  });
  assert.equal(lossy.ok, false);
  assert.equal(lossy.reason, CONSENSUS_PROMOTION_REASON.REVIEW_REQUIRED);
  assert.equal(lossy.warnings.length > 0, true);
});
