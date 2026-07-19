export type SangerTrimRange = { start: number; end: number };

export type SangerTrimSelection = {
  readId: string;
  range: SangerTrimRange;
  selectionSource: "user" | "recommended";
  policyVersion: string;
  recommendedRange?: SangerTrimRange | null;
  sourceBaseCount?: number;
  riskIndexes?: number[];
  originalMeanQuality?: number | null;
};

export type SangerTrimEditorState = {
  acknowledge: boolean;
  end: string;
  originalMeanQuality: number | null;
  readId: string;
  recommendedRange: SangerTrimRange | null;
  riskIndexes: number[];
  sourceBaseCount: number;
  start: string;
};
