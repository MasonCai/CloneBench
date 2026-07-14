// I18n coverage for the Library homepage/workbench surface.
//
// Fixture source/license: UI copy keys are project-authored metadata for the
// local ibioflow library page (CC0/no biological sequence content). Expected
// values are the key set consumed by src/pages/Library/index.tsx.

import assert from "node:assert/strict";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const LIBRARY_HOMEPAGE_KEYS = [
  "library.emptySearch.subtitle",
  "library.search.clear",
  "library.search.previewPlaceholder",
  "library.subtitle.local",
  "library.subtitle.preview",
  "library.preview.sample",
  "library.workspace.title",
  "library.workspace.library",
  "library.workspace.librarySubtitle",
  "library.workspace.results",
  "library.workspace.resultsSubtitle",
  "library.workspace.tools",
  "library.workspace.toolsSubtitle",
  "library.overview.title",
  "library.stat.sequences",
  "library.stat.circular",
  "library.stat.linear",
  "library.stat.bp",
  "library.backup.shortStatus",
  "library.verification.pass",
  "library.verification.warn",
  "library.verification.fail",
  "library.verification.stale",
  "library.verification.summary",
];

test("library homepage has complete English and Chinese copy", () => {
  for (const key of LIBRARY_HOMEPAGE_KEYS) {
    assert.equal(typeof enUS[key], "string", `en-US missing ${key}`);
    assert.equal(typeof zhCN[key], "string", `zh-CN missing ${key}`);
    assert.notEqual(enUS[key].trim(), "", `en-US empty ${key}`);
    assert.notEqual(zhCN[key].trim(), "", `zh-CN empty ${key}`);
    assert.notEqual(enUS[key], "Not has key", `en-US unresolved ${key}`);
    assert.notEqual(zhCN[key], "Not has key", `zh-CN unresolved ${key}`);
  }
});

test("library cards load verification summaries in one batch and expose stale state", async () => {
  const source = await import("node:fs/promises").then(({ readFile }) =>
    readFile(
      new URL("../../src/pages/Library/index.tsx", import.meta.url),
      "utf8",
    ),
  );

  assert.match(source, /listLatestVerificationStatuses\(/);
  assert.match(source, /new Map\(statuses\.map/);
  assert.match(source, /<VerificationStatusLine/);
  assert.match(source, /status\.stale/);
});

test("batch import copy used by the dialog and drop target is complete in both languages", async () => {
  const { readFile } = await import("node:fs/promises");
  const sources = await Promise.all([
    readFile(
      new URL("../../src/pages/Library/BatchImportDialog.tsx", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL(
        "../../src/pages/Library/BatchImportReviewTable.tsx",
        import.meta.url,
      ),
      "utf8",
    ),
    readFile(
      new URL("../../src/pages/Library/index.tsx", import.meta.url),
      "utf8",
    ),
  ]);
  const keys = new Set(
    sources.flatMap((source) =>
      [
        ...source.matchAll(/langFormat\(\s*"(library\.batchImport\.[^"]+)"/g),
      ].map((match) => match[1]),
    ),
  );

  assert.ok(keys.size >= 30, "expected the complete batch-import copy surface");
  for (const key of keys) {
    assert.equal(typeof enUS[key], "string", `en-US missing ${key}`);
    assert.equal(typeof zhCN[key], "string", `zh-CN missing ${key}`);
    assert.notEqual(enUS[key].trim(), "", `en-US empty ${key}`);
    assert.notEqual(zhCN[key].trim(), "", `zh-CN empty ${key}`);
  }
});

test("library search states use dedicated preview and no-results copy", async () => {
  const source = await import("node:fs/promises").then(({ readFile }) =>
    readFile(
      new URL("../../src/pages/Library/index.tsx", import.meta.url),
      "utf8",
    ),
  );

  assert.match(source, /library\.search\.previewPlaceholder/);
  assert.match(source, /library\.emptySearch\.subtitle/);
  assert.match(source, /library\.search\.clear/);
  assert.match(source, /hasSearchQuery && !inTrash/);
});
