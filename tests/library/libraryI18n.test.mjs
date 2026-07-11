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
