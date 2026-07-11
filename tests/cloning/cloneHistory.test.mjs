// Golden tests for cloneHistory.js.
//
// Fixture source/license: all constructs are synthetic, hand-written examples
// for this file (CC0/no third-party sequence content). They reuse only local
// deterministic cloning engines and self-built enzyme geometry already tested in
// this repository. No REBASE-derived data, pLannotate output, SnapGene private
// content, Apple font, Gateway/TOPO proprietary kit content, or external vendor
// database content is bundled.
//
// Expected values are hand-derived from the documented provenance model:
// - history nodes record planClone evidence but never re-call cloning biology;
// - product sequence is redacted by default and represented by length/topology
//   plus a stable digest;
// - label/notes are editable metadata and do not change the deterministic id;
// - failed plans still create auditable failed history entries.
//
// Boundary coverage: success entry, redaction, explicit sequence export, stable
// id under label edits, failed-plan recording, duplicate append, bad input, and
// summary counts.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  appendCloneHistory,
  buildCloneHistoryEntry,
  summarizeCloneHistory,
} from "../../src/features/cloning/cloneHistory.js";
import { planClone } from "../../src/features/cloning/clonePlan.js";
import { ENZYMES } from "../../src/features/enzymes/restrictionEnzymes.js";

const BsaI = ENZYMES.find((enzyme) => enzyme.name === "BsaI");
const BSAI_RC_SITE = "GAGACC";
const bsaIPart = (leftOverhang, cargo, rightTopOverhang) =>
  BsaI.site +
  "A" +
  leftOverhang +
  cargo +
  rightTopOverhang +
  "T" +
  BSAI_RC_SITE;

const goldenGatePlan = () =>
  planClone({
    strategy: "goldenGate",
    parts: [
      bsaIPart("AATG", "CCCAAATTT", "GCTT"),
      bsaIPart("GCTT", "GGGTTTAAA", "AATG"),
    ],
    enzyme: BsaI,
  });

test("builds a redacted success history entry from a clone plan", () => {
  const plan = goldenGatePlan();
  const result = buildCloneHistoryEntry(plan, {
    label: "two-part scarless assembly",
    parentIds: ["part-1", "part-2"],
    notes: "synthetic fixture",
  });

  assert.equal(result.ok, true, result.reason);
  assert.match(result.entry.id, /^clone-[0-9a-f]{8}$/);
  assert.equal(result.entry.schemaVersion, 1);
  assert.equal(result.entry.status, "success");
  assert.equal(result.entry.strategy, "goldenGate");
  assert.equal(result.entry.label, "two-part scarless assembly");
  assert.deepEqual(result.entry.parentIds, ["part-1", "part-2"]);
  assert.deepEqual(result.entry.product, {
    length: 26,
    circular: true,
    digest: result.entry.product.digest,
  });
  assert.match(result.entry.product.digest, /^fnv1a:[0-9a-f]{8}$/);
  assert.equal("sequence" in result.entry.product, false);
  assert.deepEqual(
    result.entry.evidence.steps.map((step) => step.op),
    ["type-iis-digest", "overhang-order", "scarless-ligate"],
  );
  assert.equal(result.entry.evidence.summary.product.length, 26);
  assert.deepEqual(result.entry.evidence.order, [0, 1]);
  assert.deepEqual(result.entry.provenance.compliance, {
    noBundledRestrictedData: true,
    noVendorPrivateContent: true,
    sequenceRedacted: true,
  });
});

test("explicit includeSequence exports local product sequence", () => {
  const plan = goldenGatePlan();
  const result = buildCloneHistoryEntry(plan, { includeSequence: true });

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.entry.product.sequence, "AATGCCCAAATTTGCTTGGGTTTAAA");
  assert.equal(result.entry.provenance.compliance.sequenceRedacted, false);
});

test("editable labels and notes do not change biological history id", () => {
  const plan = goldenGatePlan();
  const first = buildCloneHistoryEntry(plan, {
    label: "first label",
    notes: "first note",
  }).entry;
  const second = buildCloneHistoryEntry(plan, {
    label: "renamed label",
    notes: "edited note",
  }).entry;

  assert.equal(first.id, second.id);
  assert.notEqual(first.label, second.label);
  assert.notEqual(first.notes, second.notes);
});

test("failed clone plans still produce auditable failed entries", () => {
  const failedPlan = planClone({
    strategy: "goldenGate",
    parts: [
      bsaIPart("AATG", "CCCAAATTT", "GCTT"),
      bsaIPart("TTTT", "GGGTTTAAA", "AATG"),
    ],
    enzyme: BsaI,
  });
  const result = buildCloneHistoryEntry(failedPlan, {
    parentIds: ["part-1", "bad-part"],
  });

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.entry.status, "failed");
  assert.equal(result.entry.product.length, null);
  assert.match(result.entry.evidence.reason, /no compatible Type IIS/);
  assert.deepEqual(result.entry.parentIds, ["part-1", "bad-part"]);
});

test("appendCloneHistory de-duplicates by deterministic id and summarizes", () => {
  const success = buildCloneHistoryEntry(goldenGatePlan()).entry;
  const failed = buildCloneHistoryEntry(
    planClone({ strategy: "gateway" }),
  ).entry;

  const first = appendCloneHistory([], success);
  assert.equal(first.ok, true);
  assert.equal(first.added, true);
  assert.equal(first.history.length, 1);

  const duplicate = appendCloneHistory(first.history, success);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.added, false);
  assert.equal(duplicate.history.length, 1);

  const second = appendCloneHistory(duplicate.history, failed);
  assert.deepEqual(summarizeCloneHistory(second.history), {
    total: 2,
    successes: 1,
    failures: 1,
    strategies: { goldenGate: 1, gateway: 1 },
  });
});

test("bad inputs return explicit reasons", () => {
  assert.equal(buildCloneHistoryEntry(null).ok, false);
  assert.match(
    buildCloneHistoryEntry(null).reason,
    /requires a clone plan result/,
  );
  assert.deepEqual(
    appendCloneHistory(null, {}).reason,
    "history must be an array",
  );
  assert.match(appendCloneHistory([], {}).reason, /entry must/);
  assert.deepEqual(summarizeCloneHistory(null), {
    total: 0,
    successes: 0,
    failures: 0,
    strategies: {},
  });
});
