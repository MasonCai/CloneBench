// Historical replay topology contract; synthetic metadata only (CC0).

import assert from "node:assert/strict";
import test from "node:test";

import { resolveTaskArtifactTopology } from "../../src/features/sequencing/taskArtifactReplay.js";

const evidence = (circular, overrides = {}) =>
  JSON.stringify({
    circular,
    engine: "verifySequencing",
    engineVersion: "v0.2-exact-match",
    ...overrides,
  });

test("artifact replay requires task, evidence, and editor topology to agree", () => {
  assert.deepEqual(
    resolveTaskArtifactTopology({
      currentCircular: false,
      evidenceJson: evidence(false),
      taskParamsJson: JSON.stringify({ circular: false }),
    }),
    { circular: false, ok: true },
  );
  assert.deepEqual(
    resolveTaskArtifactTopology({
      currentCircular: true,
      evidenceJson: evidence(false),
      taskParamsJson: JSON.stringify({ circular: false }),
    }),
    { ok: false, reason: "editor_topology_mismatch" },
  );
});

test("missing or contradictory frozen topology is blocked", () => {
  for (const input of [
    {
      currentCircular: true,
      evidenceJson: "{}",
      taskParamsJson: JSON.stringify({ circular: true }),
    },
    {
      currentCircular: true,
      evidenceJson: evidence(false),
      taskParamsJson: JSON.stringify({ circular: true }),
    },
    {
      currentCircular: true,
      evidenceJson: "not-json",
      taskParamsJson: "not-json",
    },
  ]) {
    assert.deepEqual(resolveTaskArtifactTopology(input), {
      ok: false,
      reason: "frozen_topology_unavailable",
    });
  }
});

test("artifacts from another deterministic engine version are not reinterpreted", () => {
  assert.deepEqual(
    resolveTaskArtifactTopology({
      currentCircular: true,
      evidenceJson: evidence(true, { engineVersion: "future-version" }),
      taskParamsJson: JSON.stringify({ circular: true }),
    }),
    { ok: false, reason: "engine_version_mismatch" },
  );
});
