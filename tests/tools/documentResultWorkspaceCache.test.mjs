// T9-A session result-workspace cache tests.
//
// Fixture source/license: project-authored synthetic UI state (CC0; no
// biological sequence content). Expected behavior is document isolation,
// bounded retention, and no persistent-storage dependency.

import assert from "node:assert/strict";
import { test } from "node:test";

import { createDocumentResultWorkspaceCache } from "../../src/features/tools/documentResultWorkspaceCache.js";

const workspace = (label) => ({
  toolResultTracks: [{ id: `${label}-track` }],
  verifyArtifact: { result: { verdict: label } },
});

test("document A and B restore only their own result workspace", () => {
  const cache = createDocumentResultWorkspaceCache();
  cache.save("document-a", workspace("A"));
  cache.save("document-b", workspace("B"));

  assert.equal(cache.load("document-a").verifyArtifact.result.verdict, "A");
  assert.equal(cache.load("document-a").toolResultTracks[0].id, "A-track");
  assert.equal(cache.load("document-b").verifyArtifact.result.verdict, "B");
  assert.equal(cache.load("document-b").toolResultTracks[0].id, "B-track");
});

test("loading returns a defensive track array", () => {
  const cache = createDocumentResultWorkspaceCache();
  cache.save("document-a", workspace("A"));
  const loaded = cache.load("document-a");
  loaded.toolResultTracks.push({ id: "foreign-track" });

  assert.deepEqual(
    cache.load("document-a").toolResultTracks.map((track) => track.id),
    ["A-track"],
  );
});

test("empty workspaces remove retained results", () => {
  const cache = createDocumentResultWorkspaceCache();
  cache.save("document-a", workspace("A"));
  cache.save("document-a", { toolResultTracks: [], verifyArtifact: null });

  assert.equal(cache.load("document-a"), null);
  assert.equal(cache.size(), 0);
  assert.equal(cache.save("  ", workspace("bad")), false);
});

test("LRU capacity keeps recently revisited documents", () => {
  const cache = createDocumentResultWorkspaceCache({ maxEntries: 2 });
  cache.save("document-a", workspace("A"));
  cache.save("document-b", workspace("B"));
  cache.load("document-a");
  cache.save("document-c", workspace("C"));

  assert.deepEqual(cache.documentIds(), ["document-a", "document-c"]);
  assert.equal(cache.load("document-b"), null);
});
