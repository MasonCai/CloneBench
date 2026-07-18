// Browser-preview sample data for the sequencing data drive — the analog of
// `Library/demoLibrary.ts`. The desktop app manages real local files; this
// gives the preview a realistic file-management view (mixed methods, vendor
// deliveries, references, attachments) instead of an empty shell. Never used
// when `isTauri()` is true.

import type { FolderRecord } from "@/services/tauri/libraryClient";
import type {
  DataAssetRecord,
  DataBatchSummary,
  DataSampleRecord,
  DataTag,
  ListDataBatchesQuery,
  ObjectStoreStats,
} from "@/services/tauri/dataDriveClient";

const FOLDER_PROJECT = "demo-data-project-a";
const FOLDER_VENDOR = "demo-data-vendor";

export const DEMO_DATA_FOLDERS: FolderRecord[] = [
  {
    id: FOLDER_PROJECT,
    name: "项目 A · EGFP 报告子",
    parentId: null,
    sortOrder: 0,
    createdAt: "2026-06-28T00:00:00Z",
    updatedAt: "2026-07-14T00:00:00Z",
  },
  {
    id: FOLDER_VENDOR,
    name: "厂商交付",
    parentId: null,
    sortOrder: 1,
    createdAt: "2026-06-28T00:00:00Z",
    updatedAt: "2026-07-10T00:00:00Z",
  },
];

// id === name keeps the tag filter trivial regardless of whether the toolbar
// passes an id or a display name.
const tag = (name: string): DataTag => ({
  id: name,
  name,
  color: null,
  createdAt: "2026-06-28T00:00:00Z",
  updatedAt: "2026-06-28T00:00:00Z",
});

// Purpose / project tags — deliberately NOT the sequencing method (that has its
// own column), so a batch doesn't show "Sanger" twice.
export const DEMO_DATA_TAGS: DataTag[] = [
  tag("菌落验证"),
  tag("EGFP"),
  tag("WGS"),
  tag("表达载体"),
  tag("全长"),
  tag("CRISPR"),
  tag("厂商交付"),
  tag("报告"),
];

export const DEMO_DATA_BATCHES: DataBatchSummary[] = [
  {
    id: "demo-batch-sanger",
    name: "[demo] 菌落验证 · pUC19-EGFP（3 克隆）",
    method: "sanger",
    folderId: FOLDER_PROJECT,
    folderName: "项目 A · EGFP 报告子",
    state: "ready",
    note: null,
    assetCount: 4,
    sampleCount: 3,
    totalBytes: 372_000,
    tags: ["菌落验证", "EGFP"],
    hasReference: true,
    latestTaskId: "demo-task-sanger",
    latestTaskStatus: "done",
    latestVerdict: "pass",
    createdAt: "2026-07-12T09:10:00Z",
    updatedAt: "2026-07-15T16:40:00Z",
    deletedAt: null,
  },
  {
    id: "demo-batch-illumina",
    name: "[demo] Illumina WGS · 表达载体文库",
    method: "short_read",
    folderId: FOLDER_PROJECT,
    folderName: "项目 A · EGFP 报告子",
    state: "ready",
    note: null,
    assetCount: 5,
    sampleCount: 2,
    totalBytes: 1_204_000_000,
    tags: ["WGS", "表达载体"],
    hasReference: true,
    latestTaskId: "demo-task-illumina",
    latestTaskStatus: "done",
    latestVerdict: "pass",
    createdAt: "2026-07-08T11:00:00Z",
    updatedAt: "2026-07-14T10:05:00Z",
    deletedAt: null,
  },
  {
    id: "demo-batch-nanopore",
    name: "[demo] Nanopore 全长 · 哺乳表达质粒",
    method: "long_read",
    folderId: null,
    folderName: null,
    state: "needs_review",
    note: "一致性序列末端待人工确认",
    assetCount: 3,
    sampleCount: 1,
    totalBytes: 646_000_000,
    tags: ["全长", "哺乳表达"],
    hasReference: true,
    latestTaskId: null,
    latestTaskStatus: null,
    latestVerdict: null,
    createdAt: "2026-07-11T14:20:00Z",
    updatedAt: "2026-07-13T09:30:00Z",
    deletedAt: null,
  },
  {
    id: "demo-batch-vendor",
    name: "[demo] Azenta 交付 · 2026-07-10（待整理）",
    method: "sanger",
    folderId: FOLDER_VENDOR,
    folderName: "厂商交付",
    state: "incomplete",
    note: "部分 .ab1 尚未绑定参考序列",
    assetCount: 4,
    sampleCount: 0,
    totalBytes: 486_000,
    tags: ["厂商交付"],
    hasReference: false,
    latestTaskId: null,
    latestTaskStatus: null,
    latestVerdict: null,
    createdAt: "2026-07-10T08:00:00Z",
    updatedAt: "2026-07-10T08:00:00Z",
    deletedAt: null,
  },
  {
    id: "demo-batch-diff",
    name: "[demo] 重测序 · CRISPR 敲入验证",
    method: "short_read",
    folderId: FOLDER_PROJECT,
    folderName: "项目 A · EGFP 报告子",
    state: "ready",
    note: null,
    assetCount: 4,
    sampleCount: 2,
    totalBytes: 902_000_000,
    tags: ["CRISPR", "敲入验证"],
    hasReference: true,
    latestTaskId: "demo-task-diff",
    latestTaskStatus: "done",
    latestVerdict: "differences",
    createdAt: "2026-07-06T13:00:00Z",
    updatedAt: "2026-07-12T18:15:00Z",
    deletedAt: null,
  },
  {
    id: "demo-batch-attach",
    name: "[demo] 交付报告与色谱图（PDF / PNG）",
    method: "unknown",
    folderId: FOLDER_VENDOR,
    folderName: "厂商交付",
    state: "ready",
    note: null,
    assetCount: 5,
    sampleCount: 0,
    totalBytes: 14_800_000,
    tags: ["报告", "厂商交付"],
    hasReference: false,
    latestTaskId: null,
    latestTaskStatus: null,
    latestVerdict: null,
    createdAt: "2026-07-10T08:05:00Z",
    updatedAt: "2026-07-10T08:05:00Z",
    deletedAt: null,
  },
];

const asset = (
  batchId: string,
  n: number,
  kind: DataAssetRecord["kind"],
  format: string,
  originalName: string,
  byteSize: number,
): DataAssetRecord => ({
  id: `${batchId}-asset-${n}`,
  batchId,
  kind,
  format,
  originalName,
  byteSize,
  checksum: `demo-${batchId}-${n}`,
  storageMode: "managed",
  state: "stored",
  createdAt: "2026-07-12T09:10:00Z",
  deletedAt: null,
});

export const DEMO_DATA_ASSETS: Record<string, DataAssetRecord[]> = {
  "demo-batch-sanger": [
    asset("demo-batch-sanger", 1, "raw_read", "ab1", "colony-1_M13F.ab1", 121_000),
    asset("demo-batch-sanger", 2, "raw_read", "ab1", "colony-2_M13F.ab1", 118_000),
    asset("demo-batch-sanger", 3, "raw_read", "ab1", "colony-3_M13F.ab1", 122_000),
    asset("demo-batch-sanger", 4, "reference", "gb", "pUC19-EGFP.gb", 11_000),
  ],
  "demo-batch-illumina": [
    asset("demo-batch-illumina", 1, "raw_read", "fastq.gz", "lib01_S1_R1.fastq.gz", 312_000_000),
    asset("demo-batch-illumina", 2, "raw_read", "fastq.gz", "lib01_S1_R2.fastq.gz", 308_000_000),
    asset("demo-batch-illumina", 3, "raw_read", "fastq.gz", "lib02_S2_R1.fastq.gz", 290_000_000),
    asset("demo-batch-illumina", 4, "raw_read", "fastq.gz", "lib02_S2_R2.fastq.gz", 294_000_000),
    asset("demo-batch-illumina", 5, "reference", "fasta", "expression_backbone.fasta", 9_000),
  ],
  "demo-batch-nanopore": [
    asset("demo-batch-nanopore", 1, "raw_read", "fastq", "barcode07.fastq", 331_000_000),
    asset("demo-batch-nanopore", 2, "consensus", "fasta", "barcode07_consensus.fasta", 12_000),
    asset("demo-batch-nanopore", 3, "reference", "gb", "mammalian_vector.gb", 15_000),
  ],
  "demo-batch-vendor": [
    asset("demo-batch-vendor", 1, "raw_read", "ab1", "WELL_A01_T7.ab1", 120_000),
    asset("demo-batch-vendor", 2, "raw_read", "ab1", "WELL_A02_T7.ab1", 123_000),
    asset("demo-batch-vendor", 3, "raw_read", "ab1", "WELL_A03_T7.ab1", 121_000),
    asset("demo-batch-vendor", 4, "raw_read", "ab1", "WELL_A04_T7.ab1", 122_000),
  ],
  "demo-batch-diff": [
    asset("demo-batch-diff", 1, "raw_read", "fastq.gz", "ki_clone1_R1.fastq.gz", 226_000_000),
    asset("demo-batch-diff", 2, "raw_read", "fastq.gz", "ki_clone1_R2.fastq.gz", 224_000_000),
    asset("demo-batch-diff", 3, "raw_read", "fastq.gz", "ki_clone2_R1.fastq.gz", 226_000_000),
    asset("demo-batch-diff", 4, "reference", "gb", "knockin_design.gb", 18_000),
  ],
  "demo-batch-attach": [
    asset("demo-batch-attach", 1, "attachment", "pdf", "delivery_report.pdf", 2_100_000),
    asset("demo-batch-attach", 2, "attachment", "pdf", "run_summary.pdf", 1_400_000),
    asset("demo-batch-attach", 3, "attachment", "png", "chromatogram_A01.png", 5_200_000),
    asset("demo-batch-attach", 4, "attachment", "png", "chromatogram_A02.png", 5_100_000),
    asset("demo-batch-attach", 5, "attachment", "csv", "qc_metrics.csv", 1_000_000),
  ],
};

const sample = (
  batchId: string,
  n: number,
  name: string,
  state: DataSampleRecord["state"],
  bindings: DataSampleRecord["bindings"],
): DataSampleRecord => ({
  id: `${batchId}-sample-${n}`,
  batchId,
  name,
  state,
  createdAt: "2026-07-12T09:10:00Z",
  bindings,
});

export const DEMO_DATA_SAMPLES: Record<string, DataSampleRecord[]> = {
  "demo-batch-sanger": [
    sample("demo-batch-sanger", 1, "colony-1", "ready", [
      { assetId: "demo-batch-sanger-asset-1", role: "read", source: "user", confirmedAt: "2026-07-15T16:40:00Z" },
    ]),
    sample("demo-batch-sanger", 2, "colony-2", "ready", [
      { assetId: "demo-batch-sanger-asset-2", role: "read", source: "user", confirmedAt: "2026-07-15T16:40:00Z" },
    ]),
    sample("demo-batch-sanger", 3, "colony-3", "ready", [
      { assetId: "demo-batch-sanger-asset-3", role: "read", source: "user", confirmedAt: "2026-07-15T16:40:00Z" },
    ]),
  ],
  "demo-batch-illumina": [
    sample("demo-batch-illumina", 1, "lib01", "ready", [
      { assetId: "demo-batch-illumina-asset-1", role: "illumina_r1", source: "filename_suggestion", confirmedAt: "2026-07-14T10:05:00Z" },
      { assetId: "demo-batch-illumina-asset-2", role: "illumina_r2", source: "filename_suggestion", confirmedAt: "2026-07-14T10:05:00Z" },
    ]),
    sample("demo-batch-illumina", 2, "lib02", "ready", [
      { assetId: "demo-batch-illumina-asset-3", role: "illumina_r1", source: "filename_suggestion", confirmedAt: "2026-07-14T10:05:00Z" },
      { assetId: "demo-batch-illumina-asset-4", role: "illumina_r2", source: "filename_suggestion", confirmedAt: "2026-07-14T10:05:00Z" },
    ]),
  ],
  "demo-batch-nanopore": [
    sample("demo-batch-nanopore", 1, "barcode07", "pending", [
      { assetId: "demo-batch-nanopore-asset-1", role: "read", source: "filename_suggestion", confirmedAt: null },
    ]),
  ],
  "demo-batch-diff": [
    sample("demo-batch-diff", 1, "ki_clone1", "ready", [
      { assetId: "demo-batch-diff-asset-1", role: "illumina_r1", source: "user", confirmedAt: "2026-07-12T18:15:00Z" },
      { assetId: "demo-batch-diff-asset-2", role: "illumina_r2", source: "user", confirmedAt: "2026-07-12T18:15:00Z" },
    ]),
    sample("demo-batch-diff", 2, "ki_clone2", "pending", [
      { assetId: "demo-batch-diff-asset-3", role: "illumina_r1", source: "filename_suggestion", confirmedAt: null },
    ]),
  ],
};

export const DEMO_DATA_STATS: ObjectStoreStats = {
  objectCount: DEMO_DATA_BATCHES.reduce((sum, batch) => sum + batch.assetCount, 0),
  objectBytes: DEMO_DATA_BATCHES.reduce((sum, batch) => sum + batch.totalBytes, 0),
  stagingCount: 2,
  stagingBytes: 12_400_000,
};

export const getDemoDataAssets = (batchId: string): DataAssetRecord[] =>
  DEMO_DATA_ASSETS[batchId] ?? [];

export const getDemoDataSamples = (batchId: string): DataSampleRecord[] =>
  DEMO_DATA_SAMPLES[batchId] ?? [];

const hasAttachment = (batchId: string): boolean =>
  getDemoDataAssets(batchId).some((entry) => entry.kind === "attachment");

// Client-side mirror of the backend's list query so the preview's filters,
// smart views, and sort actually do something.
export const filterDemoDataBatches = (
  filters: ListDataBatchesQuery,
): DataBatchSummary[] => {
  if (filters.deleted) return [];
  let rows = DEMO_DATA_BATCHES.filter((batch) => !batch.deletedAt);

  if (filters.method && filters.method !== "all") {
    rows = rows.filter((batch) => batch.method === filters.method);
  }
  if (filters.rootOnly) {
    rows = rows.filter((batch) => batch.folderId === null);
  } else if (filters.folderId) {
    rows = rows.filter((batch) => batch.folderId === filters.folderId);
  }
  if (filters.tag) {
    rows = rows.filter((batch) => batch.tags.includes(filters.tag as string));
  }
  const needle = filters.query?.trim().toLowerCase();
  if (needle) {
    rows = rows.filter(
      (batch) =>
        batch.name.toLowerCase().includes(needle) ||
        batch.tags.some((entry) => entry.toLowerCase().includes(needle)),
    );
  }
  switch (filters.smartView) {
    case "needs_reference":
      rows = rows.filter((batch) => !batch.hasReference);
      break;
    case "analyzable":
      rows = rows.filter(
        (batch) => batch.state === "ready" && batch.hasReference,
      );
      break;
    case "needs_review":
      rows = rows.filter((batch) => batch.state === "needs_review");
      break;
    case "incomplete":
      rows = rows.filter((batch) => batch.state === "incomplete");
      break;
    case "differences":
      rows = rows.filter((batch) => batch.latestVerdict === "differences");
      break;
    case "attachments":
      rows = rows.filter((batch) => hasAttachment(batch.id));
      break;
    default:
      break;
  }

  const sorted = [...rows];
  switch (filters.sort) {
    case "oldest":
      sorted.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      break;
    case "name":
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case "largest":
      sorted.sort((a, b) => b.totalBytes - a.totalBytes);
      break;
    default:
      sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      break;
  }
  return sorted;
};
