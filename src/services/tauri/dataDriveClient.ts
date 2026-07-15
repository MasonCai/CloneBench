import { invoke } from "@tauri-apps/api/core";

export type SequencingMethod =
  | "sanger"
  | "short_read"
  | "long_read"
  | "unknown";

export type DataBatchSummary = {
  id: string;
  name: string;
  method: SequencingMethod;
  folderId: string | null;
  folderName: string | null;
  state: "ready" | "needs_review" | "incomplete";
  note: string | null;
  assetCount: number;
  sampleCount: number;
  totalBytes: number;
  tags: string[];
  hasReference: boolean;
  latestTaskId: string | null;
  latestTaskStatus: AnalysisTaskRecord["status"] | null;
  latestVerdict: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type DataAssetRecord = {
  id: string;
  batchId: string;
  kind: "raw_read" | "consensus" | "reference" | "attachment";
  format: string;
  originalName: string;
  byteSize: number;
  checksum: string;
  storageMode: "managed";
  state: string;
  createdAt: string;
  deletedAt: string | null;
};

export type SampleAssetBindingRecord = {
  assetId: string;
  role:
    | "forward"
    | "reverse"
    | "read"
    | "consensus"
    | "reference"
    | "illumina_r1"
    | "illumina_r2";
  source: "filename_suggestion" | "user";
  confirmedAt: string | null;
};

export type DataSampleRecord = {
  id: string;
  batchId: string;
  name: string;
  state: "pending" | "ready";
  createdAt: string;
  bindings: SampleAssetBindingRecord[];
};

export type DataTag = {
  id: string;
  name: string;
  color: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ListDataBatchesQuery = {
  query?: string;
  method?: SequencingMethod | "all";
  state?: DataBatchSummary["state"] | "all";
  folderId?: string;
  rootOnly?: boolean;
  assetKind?: DataAssetRecord["kind"];
  smartView?:
    | "all"
    | "recent"
    | "needs_reference"
    | "analyzable"
    | "needs_review"
    | "incomplete"
    | "differences"
    | "attachments";
  tag?: string;
  deleted?: boolean;
  limit?: number;
  offset?: number;
  sort?: "recent" | "oldest" | "name" | "largest";
};

export type ImportDataFilesReport = {
  batchId: string;
  imported: number;
  failed: number;
  reusedObjects: number;
  cancelled: boolean;
  outcomes: Array<{
    originalName: string;
    asset: DataAssetRecord | null;
    reusedObject: boolean;
    errorKind: string | null;
    errorMessage: string | null;
  }>;
};

export type DataImportProgress = {
  sessionId: string;
  processedFiles: number;
  totalFiles: number;
  currentFileBytes: number;
  currentFileSize: number;
};

export type TaskInputDraft = {
  sourceKind: "asset" | "sequence";
  sourceId: string;
  sourceVersion?: number | null;
  checksum: string;
  role: string;
  snapshotJson: string;
};

export type AnalysisTaskRecord = {
  id: string;
  taskType: string;
  method: SequencingMethod;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  paramsJson: string;
  rerunOf: string | null;
  boundSequenceId: string | null;
  inputCount: number;
  artifactCount: number;
  sourceBatchId: string | null;
  sourceBatchName: string | null;
  latestVerdict: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  errorCode: string | null;
};

export type AnalysisArtifactRecord = {
  id: string;
  taskId: string;
  sampleId: string | null;
  kind: string;
  summaryJson: string;
  evidenceJson: string;
  createdAt: string;
};

export type TaskInputRecord = {
  id: string;
  taskId: string;
  sourceKind: "asset" | "sequence";
  sourceId: string;
  sourceVersion: number | null;
  checksum: string;
  role: string;
  snapshotJson: string;
  createdAt: string;
};

export type AnalysisTaskDetail = {
  task: AnalysisTaskRecord;
  inputs: TaskInputRecord[];
  artifacts: AnalysisArtifactRecord[];
  sourceBatchId: string | null;
  sourceBatchName: string | null;
};

export type ObjectStoreStats = {
  objectCount: number;
  objectBytes: number;
  stagingCount: number;
  stagingBytes: number;
};

export type FullBackupEstimate = {
  databaseBytes: number;
  objectCount: number;
  objectBytes: number;
  estimatedBytes: number;
  availableBytes: number | null;
};

export type FullBackupProgress = {
  copiedObjects: number;
  totalObjects: number;
  copiedBytes: number;
  totalBytes: number;
};

export type FullBackupReport = {
  path: string;
  databaseBytes: number;
  objectCount: number;
  objectBytes: number;
};

export type FullRestoreReport = {
  recoveryPath: string;
  objectCount: number;
  objectBytes: number;
};

export type BatchPackageProgress = {
  copiedObjects: number;
  totalObjects: number;
  copiedBytes: number;
  totalBytes: number;
};

export type BatchPackageExportReport = {
  path: string;
  batchCount: number;
  assetCount: number;
  taskCount: number;
  objectCount: number;
  objectBytes: number;
};

export type BatchPackageImportReport = {
  batchIds: string[];
  batchCount: number;
  assetCount: number;
  taskCount: number;
  copiedObjects: number;
  reusedObjects: number;
};

export type DataHealthReport = {
  referencedObjects: number;
  missingObjects: number;
  orphanObjects: number;
  removedStagingFiles: number;
};

export const dataDriveClient = {
  createBatch: (input: {
    name: string;
    method: SequencingMethod;
    folderId?: string | null;
    note?: string | null;
  }) => invoke<DataBatchSummary>("data_create_batch", { input }),
  listBatches: (query: ListDataBatchesQuery = {}) =>
    invoke<DataBatchSummary[]>("data_list_batches", { query }),
  updateBatch: (
    id: string,
    patch: {
      name?: string;
      method?: SequencingMethod;
      folderId?: string | null;
      note?: string | null;
    },
  ) => invoke<DataBatchSummary>("data_update_batch", { id, patch }),
  moveBatches: (ids: string[], folderId: string | null) =>
    invoke<void>("data_move_batches", { ids, folderId }),
  listAssets: (batchId: string) =>
    invoke<DataAssetRecord[]>("data_list_assets", { batchId }),
  createSample: (batchId: string, name: string) =>
    invoke<DataSampleRecord>("data_create_sample", { batchId, name }),
  listSamples: (batchId: string) =>
    invoke<DataSampleRecord[]>("data_list_samples", { batchId }),
  renameSample: (id: string, name: string) =>
    invoke<DataSampleRecord>("data_rename_sample", { id, name }),
  deleteSample: (id: string) => invoke<void>("data_delete_sample", { id }),
  assignAsset: (
    sampleId: string,
    assetId: string,
    role: SampleAssetBindingRecord["role"],
    source: SampleAssetBindingRecord["source"] = "user",
    confirmed = true,
  ) =>
    invoke<void>("data_assign_asset", {
      sampleId,
      assetId,
      role,
      source,
      confirmed,
    }),
  unassignAsset: (
    sampleId: string,
    assetId: string,
    role: SampleAssetBindingRecord["role"],
  ) => invoke<void>("data_unassign_asset", { sampleId, assetId, role }),
  importFiles: (
    batchId: string,
    files: Array<{ sourcePath: string; kind?: DataAssetRecord["kind"] }>,
    sessionId: string,
  ) =>
    invoke<ImportDataFilesReport>("data_import_files", {
      input: { batchId, files, sessionId },
    }),
  cancelImport: (sessionId: string) =>
    invoke<void>("data_cancel_import", { sessionId }),
  createTag: (name: string, color?: string | null) =>
    invoke<DataTag>("data_create_tag", { name, color }),
  listTags: () => invoke<DataTag[]>("data_list_tags"),
  setBatchTags: (batchIds: string[], tagIds: string[]) =>
    invoke<void>("data_set_batch_tags", { batchIds, tagIds }),
  deleteBatches: (ids: string[]) =>
    invoke<void>("data_delete_batches", { ids }),
  restoreBatches: (ids: string[]) =>
    invoke<void>("data_restore_batches", { ids }),
  purgeBatches: (ids: string[]) =>
    invoke<number>("data_purge_batches", { ids }),
  verifyAsset: (id: string) => invoke<void>("data_verify_asset", { id }),
  readAsset: (id: string) =>
    invoke<{ asset: DataAssetRecord; bytes: number[] }>("data_read_asset", {
      id,
    }),
  createTask: (input: {
    taskType: string;
    method: SequencingMethod;
    paramsJson: string;
    rerunOf?: string | null;
    boundSequenceId?: string | null;
    inputs: TaskInputDraft[];
  }) => invoke<AnalysisTaskRecord>("data_create_analysis_task", { input }),
  listTasks: (limit = 100, offset = 0) =>
    invoke<AnalysisTaskRecord[]>("data_list_analysis_tasks", {
      limit,
      offset,
    }),
  getTask: (id: string) =>
    invoke<AnalysisTaskDetail>("data_get_analysis_task", { id }),
  updateTaskStatus: (
    id: string,
    status: AnalysisTaskRecord["status"],
    errorCode?: string | null,
  ) =>
    invoke<void>("data_update_analysis_task_status", {
      id,
      status,
      errorCode,
    }),
  cancelTask: (id: string) =>
    invoke<void>("data_update_analysis_task_status", {
      id,
      status: "cancelled",
      errorCode: null,
    }),
  createArtifact: (input: {
    taskId: string;
    sampleId?: string | null;
    kind: string;
    summaryJson: string;
    evidenceJson: string;
  }) =>
    invoke<AnalysisArtifactRecord>("data_create_analysis_artifact", { input }),
  storageStats: () => invoke<ObjectStoreStats>("data_storage_stats"),
  estimateFullBackup: (targetPath?: string | null) =>
    invoke<FullBackupEstimate>("data_estimate_full_backup", {
      targetPath: targetPath ?? null,
    }),
  exportFullBackup: (targetPath: string) =>
    invoke<FullBackupReport>("data_export_full_backup", { targetPath }),
  restoreFullBackup: (packagePath: string) =>
    invoke<FullRestoreReport>("data_restore_full_backup", { packagePath }),
  exportBatchPackage: (batchIds: string[], targetPath: string) =>
    invoke<BatchPackageExportReport>("data_export_batch_package", {
      batchIds,
      targetPath,
    }),
  importBatchPackage: (packagePath: string) =>
    invoke<BatchPackageImportReport>("data_import_batch_package", {
      packagePath,
    }),
  healthcheck: () => invoke<DataHealthReport>("data_healthcheck"),
};
