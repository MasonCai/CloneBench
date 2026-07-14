// Project-authored UI wiring contract; no sequence fixtures are involved.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Tasks opens the newest saved run and can switch exact evidence records", async () => {
  const page = await read("../../src/pages/Tasks/index.tsx");

  assert.match(page, /setSelectedRecordId\(records\[0\]\?\.id \?\? null\)/);
  assert.match(
    page,
    /libraryClient\.getVerificationRecord\(selectedRecordId\)/,
  );
  assert.match(page, /onClick=\{\(\) => setSelectedRecordId\(record\.id\)\}/);
  assert.match(page, /<VerificationRecordDetail/);
  assert.match(page, /TASK_TIME_FILTER\.WEEK/);
  assert.match(page, /TASK_METHOD_FILTER\.LONG_READ/);
  assert.match(
    page,
    /setSelectedId\(filteredRows\[0\]\?\.sequence\.id \?\? null\)/,
  );
});

test("saved task detail uses redacted evidence payloads, not raw sequence fields", async () => {
  const detail = await read(
    "../../src/pages/Tasks/VerificationRecordDetail.tsx",
  );

  assert.match(detail, /record\.evidenceJson/);
  assert.match(detail, /record\.inputFilesJson/);
  assert.match(detail, /record\.importReportJson/);
  assert.doesNotMatch(detail, /record\.(sequence\b|rawReads|chromatogramData)/);
  assert.match(detail, /tasksPage\.record\.privacy/);
  assert.match(detail, /analysisParameters\.method/);
  assert.match(detail, /tasksPage\.record\.method/);
});

test("saved task detail copy is bilingual", () => {
  const keys = [
    "tasksPage.record.loading",
    "tasksPage.record.loadFailed",
    "tasksPage.record.title",
    "tasksPage.record.reads",
    "tasksPage.record.topology",
    "tasksPage.record.engine",
    "tasksPage.record.source",
    "tasksPage.record.source.editor",
    "tasksPage.record.source.workspace",
    "tasksPage.record.files",
    "tasksPage.record.none",
    "tasksPage.record.readEvidence",
    "tasksPage.record.aligned",
    "tasksPage.record.unaligned",
    "tasksPage.record.variantEvidence",
    "tasksPage.record.warnings",
    "tasksPage.record.privacy",
    "tasksPage.time.label",
    "tasksPage.time.all",
    "tasksPage.time.day",
    "tasksPage.time.week",
    "tasksPage.time.month",
    "tasksPage.method.label",
    "tasksPage.method.all",
    "tasksPage.method.unknown",
    "tasksPage.displayCount",
    "tasksPage.record.method",
  ];

  for (const key of keys) {
    assert.equal(typeof enUS[key], "string", `missing en-US ${key}`);
    assert.equal(typeof zhCN[key], "string", `missing zh-CN ${key}`);
    assert.ok(enUS[key].trim(), `empty en-US ${key}`);
    assert.ok(zhCN[key].trim(), `empty zh-CN ${key}`);
  }
});
