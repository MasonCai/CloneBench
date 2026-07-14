// Types for the T9 verification UI. The engine modules under
// src/features/sequencing/*.js are plain JS; these mirror their runtime shapes
// so the React layer is type-checked. Keep in sync with verifySequencing.js /
// verifyFromParsedFiles.js return contracts.

export type Verdict = "PASS" | "PASS_WITH_WARNINGS" | "FAIL";

export type Variant = {
  type: "snv" | "insertion" | "deletion";
  refPos: number;
  readId?: string | number;
  ref?: string; // snv: reference base
  read?: string; // snv: read base
  bases?: string; // insertion/deletion: the inserted/deleted bases
};

export type PerReadResult = {
  id: string | number;
  aligned: boolean;
  identity: number;
  variants: Variant[];
  refStart?: number;
  refEnd?: number;
  crossesOrigin?: boolean;
  strand?: number;
  score?: number;
  chromatogramData?: {
    baseCalls?: string[];
    basePos?: number[];
    qualNums?: number[];
    baseTraces?: Array<{
      aTrace?: number[];
      cTrace?: number[];
      gTrace?: number[];
      tTrace?: number[];
    }>;
  };
  chromatogramQc?: {
    status: "pass" | "warn" | "fail";
    summary: null | {
      meanQuality: number | null;
      lowQualityCount: number;
      mixedPeakCount: number;
      clearRange: { start: number; end: number; length: number };
    };
    warnings: string[];
    failures: string[];
  };
};

export type FileInspect = {
  ok: boolean;
  blockingErrors: string[];
  formatWarnings: string[];
  lossy: boolean;
  severity: "info" | "warning" | "error";
};

export type VerifyEvidence = {
  referenceLength: number;
  circular: boolean;
  totalReads: number;
  alignedReads: number;
  unalignedReads: Array<string | number>;
  coverage: number;
  variantCount: number;
  variantsByType: { snv: number; insertion: number; deletion: number };
};

export type ImportReport = {
  reference: FileInspect;
  reads: Array<FileInspect & { id: string | number }>;
  anyLossy: boolean;
  blocked: boolean;
};

export type VerifyResult = {
  verdict: Verdict;
  reads: PerReadResult[];
  variants: Variant[];
  evidence: VerifyEvidence;
  importReport: ImportReport;
  analysisParameters?: {
    method?: "sanger" | "short_read" | "long_read" | "unknown";
    sangerTrims?: Array<{
      readId: string;
      policyVersion: string;
      selectionSource: "user" | "recommended";
      coordinateConvention: "zero-based-half-open";
      range: { start: number; end: number; length: number };
      sourceBaseCount: number;
      retainedBaseCount: number;
      minimumRetainedBases: number;
      baseCallsChanged: false;
    }>;
  };
};

// A file chosen in the browser: a native File carries its own bytes, so both
// anyToJson and ab1ToJson accept it directly (same mechanism as the editor's
// Dropzone import). content stays a Blob/File — never a path.
export type PickedFile = { name: string; content: File };
