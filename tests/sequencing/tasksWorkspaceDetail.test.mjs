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

test("Tasks exposes managed runs, frozen inputs, artifacts, and deep links", async () => {
  const [page, panel, client, dataPage] = await Promise.all([
    read("../../src/pages/Tasks/index.tsx"),
    read("../../src/pages/Tasks/ManagedTasksPanel.tsx"),
    read("../../src/services/tauri/dataDriveClient.ts"),
    read("../../src/pages/DataDrive/index.tsx"),
  ]);
  assert.match(page, /\.listTasks\(200, 0\)/);
  assert.match(page, /\.listTasks\(200, managedTasks\.length\)/);
  assert.match(page, /<ManagedTasksPanel/);
  assert.match(page, /initialTaskId/);
  assert.match(panel, /dataDriveClient[\s\S]*\.getTask\(selectedId\)/);
  assert.match(panel, /detail\.inputs\.map/);
  assert.match(panel, /detail\.artifacts\.map/);
  assert.match(panel, /tasksPage\.managed\.privacy/);
  assert.match(panel, /dataDriveClient\.cancelTask\(detail\.task\.id\)/);
  assert.match(panel, /rerunTaskId/);
  assert.match(panel, /tasksPage\.managed\.error\.appInterrupted/);
  assert.match(panel, /summary\.selectedAssetIds/);
  assert.match(panel, /parseReadsAndVerify/);
  assert.match(panel, /singleReadResultForEditor/);
  assert.match(panel, /reference\.version !== referenceInput\.sourceVersion/);
  assert.match(
    panel,
    /managedFile\.asset\.checksum !== candidate\.input\.checksum/,
  );
  assert.match(panel, /replay\.reads\.length !== 1/);
  assert.doesNotMatch(panel, /evidence\.(sequence|rawReads|alignment)/);
  assert.match(client, /data_get_analysis_task/);
  assert.match(client, /cancelTask:[\s\S]*status: "cancelled"/);
  assert.match(dataPage, /batchIdFromSearch/);
  const sequencingPage = await read(
    "../../src/pages/SequencingResults/index.tsx",
  );
  assert.match(sequencingPage, /get\("rerunTaskId"\)/);
  assert.match(sequencingPage, /dataDriveClient\.getTask\(rerunTaskId\)/);
  assert.match(sequencingPage, /asset\.checksum !== input\.checksum/);
  assert.match(sequencingPage, /setManagedTaskId\(rerunDetail\?\.task\.id/);
  assert.match(sequencingPage, /rerunOf: managedTaskId/);
  assert.match(
    sequencingPage,
    /if \(!runGuard\.isCurrent\(generation\)\) \{[\s\S]*?await cancelDurableTask\(\)/,
  );
  assert.match(
    sequencingPage,
    /\(\) => \(\) => \{[\s\S]*?runGuard\.invalidate\(\)/,
  );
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
    "tasksPage.mode.managed",
    "tasksPage.mode.saved",
    "tasksPage.managed.loadMore",
    "tasksPage.managed.status.running",
    "tasksPage.managed.inputSnapshots",
    "tasksPage.managed.artifacts",
    "tasksPage.managed.privacy",
    "tasksPage.managed.cancel",
    "tasksPage.managed.rerun",
    "tasksPage.managed.rerunUnavailableLegacy",
    "tasksPage.managed.cancelledNotice",
    "tasksPage.managed.actionFailed",
    "tasksPage.managed.error.appInterrupted",
    "tasksPage.managed.error.analysisFailed",
    "tasksPage.managed.error.unknown",
    "sequencingResults.error.rerunUnavailable",
    "tasksPage.managed.editor.choose",
    "tasksPage.managed.editor.legacy",
    "tasksPage.managed.editor.rawUnsupported",
    "tasksPage.managed.editor.referenceUnavailable",
    "tasksPage.managed.editor.referenceStale",
    "tasksPage.managed.editor.sourceChanged",
    "tasksPage.managed.editor.topologyMismatch",
    "tasksPage.managed.editor.topologyUnavailable",
    "tasksPage.managed.editor.engineMismatch",
    "tasksPage.managed.editor.sourceBlocked",
    "tasksPage.managed.editor.multipleSequences",
    "tasksPage.managed.editor.unaligned",
    "tasksPage.managed.editor.openFailed",
    "verify.panel.sourceTask",
    "verify.panel.sourceTaskMeta",
    "verify.panel.backToTask",
  ];

  for (const key of keys) {
    assert.equal(typeof enUS[key], "string", `missing en-US ${key}`);
    assert.equal(typeof zhCN[key], "string", `missing zh-CN ${key}`);
    assert.ok(enUS[key].trim(), `empty en-US ${key}`);
    assert.ok(zhCN[key].trim(), `empty zh-CN ${key}`);
  }
});

test("managed artifact handoff keeps task provenance and a return path in the editor", async () => {
  const [editor, verifyPanel, handoff] = await Promise.all([
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/pages/Editor/VerifyPanel.tsx"),
    read("../../src/features/sequencing/editorHandoff.js"),
  ]);

  assert.match(editor, /sourceTask: handoff\.source/);
  assert.match(editor, /sourceTask=\{verifyArtifact\?\.sourceTask \?\? null\}/);
  assert.match(verifyPanel, /verify\.panel\.backToTask/);
  assert.match(verifyPanel, /onReturnToSource\(sourceTask\.returnPath\)/);
  assert.match(handoff, /\^\\\/tasks\(\?:\[\/\?#\]\|\$\)/);
  assert.doesNotMatch(handoff, /source\.(sequence|rawReads|alignment)/);
});
