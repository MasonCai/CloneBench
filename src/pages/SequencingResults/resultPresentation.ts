import type {
  PerReadResult,
  Variant,
  VerifyResult,
} from "@/features/sequencing/ui/types";

export const verdictKey = (result: VerifyResult | null): string => {
  if (!result) return "sequencingResults.status.idle";
  if (result.importReport.blocked) return "verify.verdict.blocked";
  if (result.verdict === "PASS") return "verify.verdict.pass";
  if (result.verdict === "FAIL") return "verify.verdict.fail";
  return "verify.verdict.warn";
};

export const verdictClass = (result: VerifyResult | null): string => {
  if (!result) return "idle";
  if (result.importReport.blocked) return "blocked";
  if (result.verdict === "PASS") return "pass";
  if (result.verdict === "FAIL") return "fail";
  return "warn";
};

export const savedVerdictKey = (verdict: string): string => {
  if (verdict === "PASS") return "verify.verdict.pass";
  if (verdict === "FAIL") return "verify.verdict.fail";
  if (verdict === "BLOCKED") return "verify.verdict.blocked";
  return "verify.verdict.warn";
};

export const variantChange = (variant: Variant): string => {
  if (variant.type === "insertion") return `+${variant.bases ?? ""}`;
  if (variant.type === "deletion") return `-${variant.bases ?? ""}`;
  return `${variant.ref ?? "?"}->${variant.read ?? "?"}`;
};

export const readStatusKey = (read: PerReadResult): string => {
  if (!read.aligned) return "verify.panel.read.offtarget";
  return read.variants.length > 0
    ? "verify.panel.read.variant"
    : "verify.panel.read.clean";
};
