// Localization smoke tests for the sequencing results workspace.
//
// Fixture source/license: project-authored UI keys only (CC0/no sequence data).
// This protects the result-file-first surface from drifting out of bilingual
// coverage while it remains separate from the editor comparison dock.
import assert from "node:assert/strict";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const REQUIRED_KEYS = [
  "library.action.results",
  "rail.sequencing",
  "sequencingResults.title",
  "sequencingResults.subtitle",
  "sequencingResults.back",
  "sequencingResults.run",
  "sequencingResults.clear",
  "sequencingResults.reference",
  "sequencingResults.reads",
  "sequencingResults.chooseReference",
  "sequencingResults.chooseReads",
  "sequencingResults.file.none",
  "sequencingResults.readCount",
  "sequencingResults.localOnly",
  "sequencingResults.status.idle",
  "sequencingResults.metric.reference",
  "sequencingResults.metric.reads",
  "sequencingResults.metric.aligned",
  "sequencingResults.metric.coverage",
  "sequencingResults.metric.variants",
  "sequencingResults.metric.warnings",
  "sequencingResults.table.title",
  "sequencingResults.sample.local",
  "sequencingResults.col.sample",
  "sequencingResults.col.reference",
  "sequencingResults.col.verdict",
  "sequencingResults.col.coverage",
  "sequencingResults.col.reads",
  "sequencingResults.col.variants",
  "sequencingResults.col.warnings",
  "sequencingResults.col.read",
  "sequencingResults.col.status",
  "sequencingResults.col.range",
  "sequencingResults.col.identity",
  "sequencingResults.col.action",
  "sequencingResults.openInEditor",
  "sequencingResults.openInEditorDone",
  "sequencingResults.openInEditorStale",
  "sequencingResults.openInEditorError",
  "sequencingResults.reads.title",
  "sequencingResults.variants.title",
  "sequencingResults.warnings.title",
  "sequencingResults.warnings.none",
  "sequencingResults.record.title",
  "sequencingResults.record.status.ready",
  "sequencingResults.record.status.pending",
  "sequencingResults.record.source",
  "sequencingResults.record.source.results",
  "sequencingResults.record.files",
  "sequencingResults.record.evidence",
  "sequencingResults.record.evidenceValue",
  "sequencingResults.record.payload",
  "sequencingResults.record.payload.summary",
  "sequencingResults.record.rawReads",
  "sequencingResults.record.rawReads.excluded",
  "sequencingResults.record.empty",
  "sequencingResults.empty",
  "sequencingResults.error.needFiles",
  "sequencingResults.error.run",
];

test("sequencing results workspace keys exist in every supported language", () => {
  for (const key of REQUIRED_KEYS) {
    assert.equal(typeof enUS[key], "string", `missing en-US ${key}`);
    assert.equal(typeof zhCN[key], "string", `missing zh-CN ${key}`);
    assert.notEqual(enUS[key], "", `empty en-US ${key}`);
    assert.notEqual(zhCN[key], "", `empty zh-CN ${key}`);
  }
});

test("workspace copy names only the file classes currently supported", () => {
  assert.equal(enUS["sequencingResults.title"], "Sequencing results");
  assert.equal(zhCN["sequencingResults.title"], "测序结果");
  assert.doesNotMatch(enUS["sequencingResults.subtitle"], /NGS|Nanopore/i);
  assert.doesNotMatch(zhCN["sequencingResults.subtitle"], /二代|Nanopore/i);
  assert.equal(enUS["rail.sequencing"], "Sequencing");
  assert.equal(zhCN["rail.sequencing"], "测序");
});

test("sequencing results interpolation placeholders are preserved", () => {
  assert.match(enUS["sequencingResults.readCount"], /\{total\}/);
  assert.match(zhCN["sequencingResults.readCount"], /\{total\}/);
  assert.match(enUS["sequencingResults.record.evidenceValue"], /\{aligned\}/);
  assert.match(enUS["sequencingResults.record.evidenceValue"], /\{total\}/);
  assert.match(enUS["sequencingResults.record.evidenceValue"], /\{variants\}/);
  assert.match(zhCN["sequencingResults.record.evidenceValue"], /\{aligned\}/);
  assert.match(zhCN["sequencingResults.record.evidenceValue"], /\{total\}/);
  assert.match(zhCN["sequencingResults.record.evidenceValue"], /\{variants\}/);
});
