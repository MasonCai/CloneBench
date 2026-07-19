// Browser-preview sample data for the Tasks workspace. Mirrors the sequencing
// batches in DataDrive/demoDataDrive.ts so the two pages tell one coherent story
// (a run here traces back to a batch there). Read-only: the preview never calls
// Tauri, so selecting a task/record resolves from these maps instead of the
// backend. Every managed run is a `sequencing_verify` task, matching the only
// task type the real pipeline emits today.

import type {
  AnalysisArtifactRecord,
  AnalysisTaskDetail,
  AnalysisTaskRecord,
  TaskInputRecord,
} from "@/services/tauri/dataDriveClient";
import type {
  LatestVerificationStatus,
  SequenceSummary,
  VerificationRecord,
  VerificationRecordSummary,
} from "@/services/tauri/libraryClient";

// A fake but plausible checksum so provenance rows have something to render.
const checksum = (seed: string): string =>
  `${seed}00000000000000000000000000000000000000000000000000`.slice(0, 64);

const reference = (
  taskId: string,
  name: string,
  version: number,
): TaskInputRecord => ({
  id: `${taskId}-ref`,
  taskId,
  sourceKind: "sequence",
  sourceId: `demo-seq-${taskId}`,
  sourceVersion: version,
  checksum: checksum(`ref-${taskId}`),
  role: "reference",
  // inputIndex 0 marks the reference; ordinals let the run pass the frozen-input
  // ordering contract (orderFrozenAssetInputs), so the detail reads as a healthy
  // rerunnable run rather than a "can't rerun" legacy record.
  snapshotJson: JSON.stringify({
    name,
    format: "genbank",
    kind: "reference",
    inputIndex: 0,
  }),
  createdAt: "2026-07-15T16:40:00",
});

const readInput = (
  taskId: string,
  fileName: string,
  format: string,
  index: number,
): TaskInputRecord => ({
  id: `${taskId}-read-${index}`,
  taskId,
  sourceKind: "asset",
  // Deliberately not referenced by any artifact's selectedAssetIds, so the
  // editor-handoff button never appears in the preview (it would need Tauri).
  sourceId: `demo-asset-${taskId}-${index}`,
  sourceVersion: null,
  checksum: checksum(`read-${taskId}-${index}`),
  role: "read",
  // index is 1-based (reference is 0); reads are ordered 0-based via readIndex.
  snapshotJson: JSON.stringify({
    name: fileName,
    format,
    kind: "raw_read",
    inputIndex: index,
    readIndex: index - 1,
  }),
  createdAt: "2026-07-15T16:40:00",
});

const artifact = (
  taskId: string,
  index: number,
  sampleName: string,
  verdict: string,
  evidence: {
    coverage: number;
    totalReads: number;
    alignedReads: number;
    variantCount: number;
  },
  warningCodes: string[] = [],
): AnalysisArtifactRecord => ({
  id: `${taskId}-art-${index}`,
  taskId,
  sampleId: `${taskId}-sample-${index}`,
  kind: "sample_verify",
  summaryJson: JSON.stringify({
    sampleName,
    verdict,
    // Points at an id with no matching asset input on purpose — keeps the
    // "open in editor" affordance out of the read-only preview.
    selectedAssetIds: [`demo-unbound-${taskId}-${index}`],
    warningCodes,
  }),
  evidenceJson: JSON.stringify(evidence),
  createdAt: "2026-07-15T16:41:00",
});

const task = (
  overrides: Partial<AnalysisTaskRecord> &
    Pick<
      AnalysisTaskRecord,
      "id" | "method" | "status" | "sourceBatchName" | "createdAt"
    >,
): AnalysisTaskRecord => ({
  taskType: "sequencing_verify",
  paramsJson: JSON.stringify({ method: overrides.method }),
  rerunOf: null,
  boundSequenceId: null,
  inputCount: 0,
  artifactCount: 0,
  sourceBatchId: `demo-batch-${overrides.id}`,
  latestVerdict: null,
  startedAt: overrides.createdAt,
  finishedAt: overrides.createdAt,
  errorCode: null,
  ...overrides,
});

// ---- managed runs (default tab) --------------------------------------------

const EGFP = task({
  id: "egfp-sanger",
  method: "sanger",
  status: "done",
  sourceBatchName: "菌落验证 · pUC19-EGFP（3 克隆）",
  latestVerdict: "PASS",
  inputCount: 4,
  artifactCount: 3,
  createdAt: "2026-07-15T16:41:00",
});

const WGS = task({
  id: "wgs-illumina",
  method: "short_read",
  status: "done",
  sourceBatchName: "Illumina WGS · 表达载体",
  latestVerdict: "WARN",
  inputCount: 3,
  artifactCount: 2,
  createdAt: "2026-07-14T10:12:00",
});

const NANO = task({
  id: "nanopore-fulllength",
  method: "long_read",
  status: "running",
  sourceBatchName: "Nanopore 全长 · 哺乳表达",
  latestVerdict: null,
  inputCount: 2,
  artifactCount: 0,
  createdAt: "2026-07-13T09:35:00",
  startedAt: "2026-07-13T09:35:00",
  finishedAt: null,
});

const CRISPR = task({
  id: "crispr-reseq",
  method: "short_read",
  status: "failed",
  sourceBatchName: "重测序 · CRISPR 敲入验证",
  latestVerdict: null,
  inputCount: 3,
  artifactCount: 0,
  errorCode: "analysis_failed",
  createdAt: "2026-07-12T18:20:00",
});

export const DEMO_MANAGED_TASKS: AnalysisTaskRecord[] = [
  EGFP,
  WGS,
  NANO,
  CRISPR,
];

export const DEMO_MANAGED_DETAILS: Record<string, AnalysisTaskDetail> = {
  [EGFP.id]: {
    task: EGFP,
    sourceBatchId: EGFP.sourceBatchId,
    sourceBatchName: EGFP.sourceBatchName,
    inputs: [
      reference(EGFP.id, "pUC19-EGFP", 3),
      readInput(EGFP.id, "colony-1_M13F.ab1", "ab1", 1),
      readInput(EGFP.id, "colony-2_M13F.ab1", "ab1", 2),
      readInput(EGFP.id, "colony-3_M13F.ab1", "ab1", 3),
    ],
    artifacts: [
      artifact(EGFP.id, 1, "colony-1", "PASS", {
        coverage: 0.998,
        totalReads: 2,
        alignedReads: 2,
        variantCount: 0,
      }),
      artifact(EGFP.id, 2, "colony-2", "PASS", {
        coverage: 0.994,
        totalReads: 2,
        alignedReads: 2,
        variantCount: 0,
      }),
      artifact(EGFP.id, 3, "colony-3", "WARN", {
        coverage: 0.91,
        totalReads: 2,
        alignedReads: 1,
        variantCount: 1,
      }),
    ],
  },
  [WGS.id]: {
    task: WGS,
    sourceBatchId: WGS.sourceBatchId,
    sourceBatchName: WGS.sourceBatchName,
    inputs: [
      reference(WGS.id, "pET28a-Insert", 5),
      readInput(WGS.id, "wgs_R1.fastq.gz", "fastq", 1),
      readInput(WGS.id, "wgs_R2.fastq.gz", "fastq", 2),
    ],
    artifacts: [
      artifact(
        WGS.id,
        1,
        "pool-A",
        "WARN",
        {
          coverage: 0.87,
          totalReads: 184203,
          alignedReads: 161000,
          variantCount: 2,
        },
        ["low_coverage_region"],
      ),
      artifact(WGS.id, 2, "pool-B", "PASS", {
        coverage: 0.97,
        totalReads: 201884,
        alignedReads: 199120,
        variantCount: 0,
      }),
    ],
  },
  [NANO.id]: {
    task: NANO,
    sourceBatchId: NANO.sourceBatchId,
    sourceBatchName: NANO.sourceBatchName,
    inputs: [
      reference(NANO.id, "mammalian-expression", 2),
      readInput(NANO.id, "nanopore_pass.fastq", "fastq", 1),
    ],
    artifacts: [],
  },
  [CRISPR.id]: {
    task: CRISPR,
    sourceBatchId: CRISPR.sourceBatchId,
    sourceBatchName: CRISPR.sourceBatchName,
    inputs: [
      reference(CRISPR.id, "knock-in-locus", 1),
      readInput(CRISPR.id, "reseq_R1.fastq.gz", "fastq", 1),
      readInput(CRISPR.id, "reseq_R2.fastq.gz", "fastq", 2),
    ],
    artifacts: [],
  },
};

// ---- saved sequence evidence (second tab) ----------------------------------

const savedSequence = (
  id: string,
  name: string,
  length: number,
  circular: boolean,
): SequenceSummary => ({
  id,
  name,
  circular,
  length,
  folderId: null,
  tags: [],
  formatOrigin: "genbank",
  updatedAt: "2026-07-15T16:40:00",
  lastOpenedAt: "2026-07-16T09:00:00",
});

const savedStatus = (
  sequenceId: string,
  recordId: string,
  overrides: Partial<LatestVerificationStatus>,
): LatestVerificationStatus => ({
  sequenceId,
  recordId,
  method: "sanger",
  verdict: "PASS",
  createdAt: "2026-07-15T16:41:00",
  sequenceVersion: 3,
  currentSequenceVersion: 3,
  coverage: 0.99,
  variantCount: 0,
  warningCount: 0,
  stale: false,
  ...overrides,
});

const recordSummary = (
  status: LatestVerificationStatus,
  referenceName: string,
): VerificationRecordSummary => ({
  id: status.recordId ?? "",
  sequenceVersion: status.sequenceVersion ?? 1,
  sourceSurface: "workspace",
  referenceName,
  verdict: status.verdict ?? "PASS",
  coverage: status.coverage ?? 0,
  totalReads: 2,
  alignedReads: status.verdict === "FAIL" ? 1 : 2,
  variantCount: status.variantCount ?? 0,
  createdAt: status.createdAt ?? "2026-07-15T16:41:00",
});

const recordDetail = (
  sequence: SequenceSummary,
  summary: VerificationRecordSummary,
  method: string,
): VerificationRecord => ({
  ...summary,
  sequenceId: sequence.id,
  referenceChecksum: checksum(`rec-${sequence.id}`),
  referenceLength: sequence.length,
  referenceCircular: sequence.circular,
  evidenceJson: JSON.stringify({
    engine: "clonebench-align",
    engineVersion: "1.0.0",
    coverage: summary.coverage,
    analysisParameters: { method },
    reads: [
      {
        id: "read-1",
        aligned: true,
        refStart: 12,
        refEnd: 742,
        identity: 0.997,
        crossesOrigin: false,
      },
      {
        id: "read-2",
        aligned: summary.alignedReads > 1,
        refStart: 760,
        refEnd: 1490,
        identity: 0.981,
        crossesOrigin: sequence.circular,
      },
    ],
    variants:
      summary.variantCount > 0
        ? [
            {
              type: "substitution",
              refPos: 431,
              ref: "G",
              read: "A",
              readId: "read-2",
            },
          ]
        : [],
  }),
  importReportJson: JSON.stringify({ reference: {}, reads: [] }),
  inputFilesJson: JSON.stringify([
    { name: "colony-1_M13F.ab1", role: "read", bytes: 90112 },
  ]),
  userNote: null,
});

type SavedEntry = {
  sequence: SequenceSummary;
  status: LatestVerificationStatus;
  summary: VerificationRecordSummary;
  detail: VerificationRecord;
};

const savedEntry = (
  sequence: SequenceSummary,
  status: LatestVerificationStatus,
  method: string,
): SavedEntry => {
  const summary = recordSummary(status, sequence.name);
  return {
    sequence,
    status,
    summary,
    detail: recordDetail(sequence, summary, method),
  };
};

const SAVED_ENTRIES: SavedEntry[] = [
  savedEntry(
    savedSequence("demo-saved-egfp", "pUC19-EGFP", 3243, true),
    savedStatus("demo-saved-egfp", "rec-egfp-1", {
      verdict: "PASS",
      coverage: 0.998,
      variantCount: 0,
    }),
    "sanger",
  ),
  savedEntry(
    savedSequence("demo-saved-pet28", "pET28a-Insert", 5642, true),
    savedStatus("demo-saved-pet28", "rec-pet28-1", {
      method: "short_read",
      verdict: "WARN",
      coverage: 0.87,
      variantCount: 2,
      warningCount: 1,
      sequenceVersion: 4,
      currentSequenceVersion: 5,
      stale: true,
    }),
    "short_read",
  ),
  savedEntry(
    savedSequence("demo-saved-ki", "knock-in-locus", 4120, false),
    savedStatus("demo-saved-ki", "rec-ki-1", {
      method: "short_read",
      verdict: "FAIL",
      coverage: 0.62,
      variantCount: 5,
      warningCount: 0,
      createdAt: "2026-07-12T18:20:00",
    }),
    "short_read",
  ),
];

export const DEMO_SAVED_ROWS: {
  sequence: SequenceSummary;
  status: LatestVerificationStatus;
}[] = SAVED_ENTRIES.map((entry) => ({
  sequence: entry.sequence,
  status: entry.status,
}));

export const DEMO_SAVED_RECORDS: Record<string, VerificationRecordSummary[]> =
  Object.fromEntries(
    SAVED_ENTRIES.map((entry) => [entry.sequence.id, [entry.summary]]),
  );

export const DEMO_SAVED_RECORD_DETAILS: Record<string, VerificationRecord> =
  Object.fromEntries(
    SAVED_ENTRIES.map((entry) => [entry.summary.id, entry.detail]),
  );
