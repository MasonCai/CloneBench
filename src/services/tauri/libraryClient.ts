import { invoke } from "@tauri-apps/api/core";

// Mirrors the Rust command layer (src-tauri/src/commands). Tauri converts
// camelCase JS argument keys to the snake_case Rust params automatically.

export type SequenceSummary = {
  id: string;
  name: string;
  circular: boolean;
  length: number;
  folderId: string | null;
  tags: string[];
  formatOrigin: string | null;
  updatedAt: string;
  lastOpenedAt: string | null;
};

export type SequenceRecord = {
  id: string;
  version: number;
  name: string;
  circular: boolean;
  sequence: string;
  sequenceDataJson: string;
  formatOrigin: string | null;
  sourcePath: string | null;
  folderId: string | null;
  tags: string[];
  checksum: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
};

export type FolderRecord = {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type VersionSummary = {
  id: string;
  version: number;
  reason: string;
  createdAt: string;
};

export type BackupSummary = {
  path: string;
  fileName: string;
  bytes: number;
  modifiedAt: string | null;
  integrity: string;
};

export type VerificationRecordSummary = {
  id: string;
  sequenceVersion: number;
  sourceSurface: string;
  referenceName: string;
  verdict: string;
  coverage: number;
  totalReads: number;
  alignedReads: number;
  variantCount: number;
  createdAt: string;
};

export type VerificationRecord = VerificationRecordSummary & {
  sequenceId: string;
  referenceChecksum: string;
  referenceLength: number;
  referenceCircular: boolean;
  evidenceJson: string;
  importReportJson: string;
  inputFilesJson: string;
  userNote: string | null;
};

export type LatestVerificationStatus = {
  sequenceId: string;
  recordId: string | null;
  method: "sanger" | "short_read" | "long_read" | "unknown" | null;
  verdict: string | null;
  createdAt: string | null;
  sequenceVersion: number | null;
  currentSequenceVersion: number;
  coverage: number | null;
  variantCount: number | null;
  warningCount: number | null;
  stale: boolean;
};

export type CreateVerificationRecordInput = {
  sequenceId: string;
  expectedSequenceVersion: number;
  sourceSurface: string;
  referenceName: string;
  referenceChecksum: string;
  referenceLength: number;
  referenceCircular: boolean;
  verdict: string;
  coverage: number;
  totalReads: number;
  alignedReads: number;
  variantCount: number;
  evidenceJson: string;
  importReportJson: string;
  inputFilesJson: string;
  userNote?: string | null;
};

export type ListQuery = {
  folderId?: string;
  rootOnly?: boolean;
  tag?: string;
  limit?: number;
  offset?: number;
  sort?: "recent" | "name";
};

export type SearchScope = {
  folderId?: string;
  rootOnly?: boolean;
};

export type CreateSequenceInput = {
  name: string;
  circular?: boolean;
  sequence?: string;
  sequenceDataJson: string;
  formatOrigin?: string | null;
  sourcePath?: string | null;
  folderId?: string | null;
  tags?: string[];
};

export type UpdateSequencePatch = {
  name?: string;
  circular?: boolean;
  sequence?: string;
  sequenceDataJson?: string;
  tags?: string[];
  reason?: string;
  recordVersion?: boolean;
};

/** True only inside the Tauri desktop runtime (the local library is unavailable
 * in a plain browser, e.g. the Vite dev preview). */
export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const libraryClient = {
  list: (query: ListQuery = {}) =>
    invoke<SequenceSummary[]>("library_list_sequences", { query }),
  listDeleted: (limit?: number) =>
    invoke<SequenceSummary[]>("library_list_deleted_sequences", { limit }),
  search: (query: string, limit?: number, scope: SearchScope = {}) =>
    invoke<SequenceSummary[]>("library_search_sequences", {
      query,
      limit,
      folderId: scope.folderId,
      rootOnly: scope.rootOnly,
    }),
  get: (id: string) => invoke<SequenceRecord>("library_get_sequence", { id }),
  create: (input: CreateSequenceInput) =>
    invoke<SequenceRecord>("library_create_sequence", { input }),
  update: (id: string, patch: UpdateSequencePatch, expectedVersion: number) =>
    invoke<SequenceRecord>("library_update_sequence", {
      id,
      patch,
      expectedVersion,
    }),
  remove: (id: string, hard = false) =>
    invoke<void>("library_delete_sequence", { id, hard }),
  restore: (id: string) => invoke<void>("library_restore_sequence", { id }),
  duplicate: (id: string, name?: string) =>
    invoke<SequenceRecord>("library_duplicate_sequence", { id, name }),
  move: (id: string, folderId: string | null) =>
    invoke<void>("library_move_sequence", { id, folderId }),
  listFolders: () => invoke<FolderRecord[]>("library_list_folders"),
  createFolder: (name: string, parentId?: string | null) =>
    invoke<FolderRecord>("library_create_folder", { name, parentId }),
  renameFolder: (id: string, name: string) =>
    invoke<void>("library_rename_folder", { id, name }),
  deleteFolder: (id: string) => invoke<void>("library_delete_folder", { id }),
  createVerificationRecord: (input: CreateVerificationRecordInput) =>
    invoke<VerificationRecord>("library_create_verification_record", { input }),
  listVerificationRecords: (sequenceId: string) =>
    invoke<VerificationRecordSummary[]>("library_list_verification_records", {
      sequenceId,
    }),
  listLatestVerificationStatuses: (sequenceIds: string[]) =>
    invoke<LatestVerificationStatus[]>(
      "library_list_latest_verification_statuses",
      { sequenceIds },
    ),
  getVerificationRecord: (id: string) =>
    invoke<VerificationRecord>("library_get_verification_record", { id }),
  deleteVerificationRecord: (id: string) =>
    invoke<void>("library_delete_verification_record", { id }),
  listVersions: (sequenceId: string) =>
    invoke<VersionSummary[]>("library_list_versions", { sequenceId }),
  getSequenceVersion: (sequenceId: string, version: number) =>
    invoke<string>("library_get_sequence_version", { sequenceId, version }),
  restoreVersion: (sequenceId: string, version: number) =>
    invoke<SequenceRecord>("library_restore_version", { sequenceId, version }),
  healthcheck: () => invoke<string>("library_healthcheck"),
  createBackup: () => invoke<string>("library_create_backup"),
  listBackups: () => invoke<BackupSummary[]>("library_list_backups"),
  restoreBackup: (fileName: string) =>
    invoke<string>("library_restore_backup", { fileName }),
  exportAll: (targetPath: string) =>
    invoke<string>("library_export_all", { targetPath }),
};
