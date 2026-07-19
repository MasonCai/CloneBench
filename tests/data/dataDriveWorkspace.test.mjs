import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) =>
  readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("Data route opens the persistent batch workspace and keeps session import separate", async () => {
  const [router, workspace] = await Promise.all([
    read("src/router/index.tsx"),
    read("src/pages/DataDrive/index.tsx"),
  ]);
  assert.match(router, /path="\/data\/sequencing"[\s\S]*<DataDrive/);
  assert.match(
    router,
    /path="\/data\/sequencing\/import"[\s\S]*surface="data"/,
  );
  assert.match(workspace, /dataDriveClient\.listBatches/);
  assert.match(workspace, /dataDriveClient\.storageStats/);
  assert.match(workspace, /dataDriveClient\.healthcheck/);
  assert.match(workspace, /dataDriveClient\.exportFullBackup/);
  assert.match(workspace, /dataDriveClient\.restoreFullBackup/);
  assert.match(workspace, /dataDriveClient\.exportBatchPackage/);
  assert.match(workspace, /dataDriveClient\.importBatchPackage/);
  assert.match(workspace, /data-batch-package-progress/);
  assert.match(
    workspace,
    /const errorMessage[\s\S]*"message" in cause[\s\S]*return cause\.message/,
  );
  assert.match(workspace, /PAGE_SIZE = 100/);
  assert.match(workspace, /recycleBin/);
  assert.match(workspace, /<DataDriveNavigator/);
  assert.match(workspace, /smartView === "attachments"/);
});

test("desktop data client exposes managed imports, tags, tasks, protection, and checksum verification", async () => {
  const client = await read("src/services/tauri/dataDriveClient.ts");
  for (const command of [
    "data_create_batch",
    "data_list_batches",
    "data_update_batch",
    "data_move_batches",
    "data_import_files",
    "data_cancel_import",
    "data_create_sample",
    "data_list_samples",
    "data_rename_sample",
    "data_delete_sample",
    "data_assign_asset",
    "data_unassign_asset",
    "data_set_batch_tags",
    "data_delete_batches",
    "data_restore_batches",
    "data_purge_batches",
    "data_verify_asset",
    "data_create_analysis_task",
    "data_get_analysis_task",
    "data_create_analysis_artifact",
    "data_read_asset",
    "data_storage_stats",
    "data_estimate_full_backup",
    "data_export_full_backup",
    "data_restore_full_backup",
    "data_export_batch_package",
    "data_import_batch_package",
    "data_healthcheck",
  ]) {
    assert.match(client, new RegExp(command));
  }
});

test("data-drive copy is complete in English and Chinese", async () => {
  const [english, chinese] = await Promise.all([
    read("src/lang/en-US/index.js"),
    read("src/lang/zh-CN/index.js"),
  ]);
  for (const key of [
    "dataDrive.title",
    "dataDrive.import.description",
    "dataDrive.storage.managed",
    "dataDrive.purge.confirm",
    "dataDrive.verifyObject.success",
    "dataDrive.desktop.description",
    "dataDrive.backup.confirm",
    "dataDrive.backup.restoreConfirm",
    "dataDrive.backup.restoreSuccess",
    "dataDrive.import.cancelRunning",
    "dataDrive.task.sourceBatch",
    "dataDrive.navigator.views",
    "dataDrive.smart.differences",
    "dataDrive.folder.move",
    "dataDrive.package.exportAction",
    "dataDrive.package.importAction",
    "dataDrive.package.exportConfirm",
    "dataDrive.samples.title",
    "dataDrive.samples.applySuggestions",
    "dataDrive.samples.deleteConfirm",
  ]) {
    const pattern = new RegExp(`"${key.replaceAll(".", "\\.")}"`);
    assert.match(english, pattern);
    assert.match(chinese, pattern);
  }
});

test("data navigation separates smart work queues from folder organization and enables attachments", async () => {
  const [navigator, rail] = await Promise.all([
    read("src/pages/DataDrive/DataDriveNavigator.tsx"),
    read("src/components/SideRail/index.tsx"),
  ]);
  for (const smartView of [
    "recent",
    "needs_reference",
    "analyzable",
    "needs_review",
    "incomplete",
    "differences",
    "attachments",
  ]) {
    assert.match(navigator, new RegExp(`id: "${smartView}"`));
  }
  assert.match(navigator, /onFolderScopeChange/);
  assert.match(navigator, /onCreateFolder/);
  assert.match(navigator, /onRenameFolder/);
  assert.match(navigator, /onDeleteFolder/);
  assert.match(rail, /path: "\/data\/sequencing\?view=attachments"/);
  assert.doesNotMatch(rail, /id: "attachments"[\s\S]{0,180}disabled: true/);
});

test("managed sequencing analysis freezes exact inputs and stores sample-scoped evidence", async () => {
  const workspace = await read("src/pages/SequencingResults/index.tsx");
  assert.match(workspace, /managedAnalysisAssetIds/);
  assert.match(workspace, /dataDriveClient\.readAsset/);
  assert.match(workspace, /dataDriveClient\.createTask/);
  assert.match(workspace, /dataDriveClient\.createArtifact/);
  assert.match(workspace, /sampleId: managedBatch \? sample\.sampleId : null/);
  assert.match(workspace, /buildVerificationEvidence\(sample\.result\)/);
  assert.match(workspace, /selectedAssetIds: sample\.readIndexes\.flatMap/);
  assert.match(workspace, /managedReadAssetIds\[index\]/);
  assert.match(workspace, /rerunOf: managedTaskId/);
});
