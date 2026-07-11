// T9-A Tools context-header wiring tests.
//
// Fixture source/license: project-authored UI contract (CC0; no biological
// sequence content). These checks prevent the global Tools page from silently
// substituting the example plasmid when no source document is bound.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (path) =>
  readFile(new URL(path, import.meta.url), { encoding: "utf8" });

test("Tools exposes bound, unbound, loading, and unavailable map context", async () => {
  const source = await read("../../src/pages/Tools/index.tsx");
  for (const token of [
    "SourceDocumentHeader",
    'status: "unbound"',
    'status: "loading"',
    'status: "unavailable"',
    'status: "ready"',
    "data-context-status",
    "demoSequenceDataForId",
    "libraryClient.get",
  ]) {
    assert.match(
      source,
      new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    );
  }
});

test("map-linked tools never fall back to the example document", async () => {
  const page = await read("../../src/pages/Tools/index.tsx");
  const routes = await read(
    "../../src/features/tools/editorToolIntegration.js",
  );
  assert.doesNotMatch(page, /sourceRecordId \?\? ["']example["']/);
  assert.doesNotMatch(routes, /recordId\s*=\s*["']example["']/);
  assert.match(page, /sourceDocumentState\.status !== "ready"/);
  assert.match(page, /history\.push\("\/library"\)/);
  assert.match(
    page,
    /editorToolRoute\(tool\.id, sourceDocumentState\.document\.id\)/,
  );
});

test("Tools map-context copy is complete in English and Chinese", async () => {
  const page = await read("../../src/pages/Tools/index.tsx");
  const [english, chinese] = await Promise.all([
    read("../../src/lang/en-US/index.js"),
    read("../../src/lang/zh-CN/index.js"),
  ]);
  const keys = new Set(
    [
      ...page.matchAll(/["'](toolsPage\.(?:context|status)\.[a-zA-Z]+)["']/g),
    ].map((match) => match[1]),
  );
  assert.ok(keys.size >= 12);
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(english, new RegExp(`["']${escaped}["']\\s*:`), key);
    assert.match(chinese, new RegExp(`["']${escaped}["']\\s*:`), key);
  }
});
