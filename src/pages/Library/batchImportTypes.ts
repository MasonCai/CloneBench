export type DuplicateStrategy = "keep-both" | "skip";

export type PreflightRecord = {
  id: string;
  fileName: string;
  format: string;
  name: string;
  length: number;
  circular: boolean;
  status: "ready" | "warning";
  warnings: string[];
  parsedSequence: Record<string, unknown> & {
    sequence?: string;
    circular?: boolean;
  };
};

export type PreflightFile = {
  id: string;
  fileName: string;
  format: string | null;
  status: "ready" | "warning" | "blocked";
  warnings: string[];
  blockingErrors: { code: string; message: string }[];
  records: PreflightRecord[];
};

export type PreflightResult = {
  files: PreflightFile[];
  records: PreflightRecord[];
  summary: {
    fileCount: number;
    blockedFileCount: number;
    warningFileCount: number;
    recordCount: number;
    canImport: boolean;
  };
};

export type ImportPlanEntry = PreflightRecord & {
  originalName: string;
  resolvedName: string;
  action: "import" | "rename" | "skip";
  include: boolean;
  conflicts: ("existing" | "batch")[];
};

export type ImportErrorMap = Record<string, string>;
