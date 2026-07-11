// Deterministic GenBank round-trip fidelity audit for Tools > Convert.
//
// Interface contract for UI/command callers:
//   genbankRoundTripAudit(input, opts?) -> {
//     ok:boolean,
//     toolId:"genbank-roundtrip-audit",
//     passed:boolean,
//     lossy:boolean,
//     stages:{ parseSuccess:boolean, exportSuccess:boolean, reparseSuccess:boolean },
//     summary:{
//       name:string|null, sequenceLength:number, circular:boolean|null,
//       featureCount:number, primerCount:number,
//       checkCount:number, failedCheckCount:number, warningCount:number
//     },
//     checks:{ id:string, passed:boolean, severity:"error"|"warning", expected?:unknown, actual?:unknown }[],
//     messages:string[],
//     warnings:string[],
//     reason?:string
//   }
//
// Input convention:
// - `input` may be a GenBank text string or a bio-parsers-style parsedSequence
//   object. Text is parsed with @teselagen/bio-parsers `genbankToJson`; parsed
//   objects are exported directly with `jsonToGenbank`.
// - The audit compares parse -> export -> parse core fields: sequence,
//   topology, feature coordinates/strand, primer coordinates/strand, and counts.
// - Parser cleanup warnings such as invalid-character removal are considered
//   lossy even if the cleaned sequence round-trips stably. In that case
//   ok:true but passed:false so UI can show a yellow/red audit state instead of
//   a false green success.
//
// Boundaries:
// - This is a deterministic adapter over the existing MIT-licensed
//   @teselagen/bio-parsers dependency already used by OVE. It does not bundle
//   GenBank fixtures, public databases, SnapGene material, or vendor content.
// - It is format fidelity, not biological validation; no biological conclusion
//   is inferred from annotation names or qualifiers.

import * as bioParsers from "@teselagen/bio-parsers";

import {
  classifyImportMessage,
  hasLossyImportMessages,
} from "./formatWarnings.js";

const { genbankToJson, jsonToGenbank } = bioParsers;

const TOOL_ID = "genbank-roundtrip-audit";

const emptySummary = Object.freeze({
  name: null,
  sequenceLength: 0,
  circular: null,
  featureCount: 0,
  primerCount: 0,
  checkCount: 0,
  failedCheckCount: 0,
  warningCount: 0,
});

const fail = (reason, messages = []) => ({
  ok: false,
  toolId: TOOL_ID,
  passed: false,
  lossy: hasLossyImportMessages(messages),
  stages: {
    parseSuccess: false,
    exportSuccess: false,
    reparseSuccess: false,
  },
  summary: { ...emptySummary, warningCount: messages.length },
  checks: [],
  messages,
  warnings: messages.filter(
    (message) => classifyImportMessage(message, true) !== "info",
  ),
  reason,
});

const asArray = (value) => (Array.isArray(value) ? value : []);

const firstParseResult = async (text) => {
  const results = await genbankToJson(text);
  return Array.isArray(results) ? results[0] : null;
};

const isParsedSequence = (input) =>
  !!input &&
  typeof input === "object" &&
  typeof input.sequence === "string" &&
  (Array.isArray(input.features) || Array.isArray(input.primers));

const featureKey = (feature, index) =>
  JSON.stringify({
    index,
    name: feature.name || "",
    type: feature.type || "",
    start: Number.isFinite(feature.start) ? feature.start : null,
    end: Number.isFinite(feature.end) ? feature.end : null,
    strand: feature.strand ?? null,
    locations: asArray(feature.locations).map((location) => ({
      start: Number.isFinite(location.start) ? location.start : null,
      end: Number.isFinite(location.end) ? location.end : null,
    })),
  });

const normalizeFeatureList = (features) =>
  asArray(features).map((feature, index) => featureKey(feature, index));

const recordSummary = (record) => ({
  name: record?.name == null ? null : String(record.name),
  sequenceLength: String(record?.sequence || "").length,
  circular: record?.circular == null ? null : !!record.circular,
  featureCount: asArray(record?.features).length,
  primerCount: asArray(record?.primers).length,
});

const makeCheck = (id, expected, actual, severity = "error") =>
  Object.freeze({
    id,
    passed: JSON.stringify(expected) === JSON.stringify(actual),
    severity,
    expected,
    actual,
  });

const buildChecks = (before, after, messages) => {
  const beforeSummary = recordSummary(before);
  const afterSummary = recordSummary(after);
  return [
    makeCheck("sequence", before.sequence, after.sequence),
    makeCheck("circular", beforeSummary.circular, afterSummary.circular),
    makeCheck(
      "feature-count",
      beforeSummary.featureCount,
      afterSummary.featureCount,
    ),
    makeCheck(
      "primer-count",
      beforeSummary.primerCount,
      afterSummary.primerCount,
    ),
    makeCheck(
      "features",
      normalizeFeatureList(before.features),
      normalizeFeatureList(after.features),
    ),
    makeCheck(
      "primers",
      normalizeFeatureList(before.primers),
      normalizeFeatureList(after.primers),
    ),
    makeCheck("lossy-import-messages", false, hasLossyImportMessages(messages)),
  ];
};

const warningMessages = (messages, failed = false) =>
  messages.filter(
    (message) => classifyImportMessage(message, failed) !== "info",
  );

const parsedInput = async (input) => {
  if (typeof input === "string") {
    if (!input.trim()) return { reason: "genbankRoundTripAudit: empty input" };
    const result = await firstParseResult(input);
    if (!result) {
      return { reason: "genbankRoundTripAudit: parser returned no records" };
    }
    return {
      parsed: result.parsedSequence,
      success: !!result.success,
      messages: asArray(result.messages).map(String),
      parsedFromText: true,
    };
  }
  if (isParsedSequence(input)) {
    return {
      parsed: input,
      success: true,
      messages: [],
      parsedFromText: false,
    };
  }
  return {
    reason:
      "genbankRoundTripAudit: input must be GenBank text or parsedSequence",
  };
};

export const genbankRoundTripAudit = async (input) => {
  const initial = await parsedInput(input);
  if (initial.reason) return fail(initial.reason);
  if (!initial.success || !initial.parsed) {
    return fail(
      "genbankRoundTripAudit: initial GenBank parse failed",
      initial.messages,
    );
  }

  let exported;
  try {
    exported = jsonToGenbank(initial.parsed);
  } catch (error) {
    return {
      ...fail(
        `genbankRoundTripAudit: export failed: ${error?.message || error}`,
        initial.messages,
      ),
      stages: {
        parseSuccess: true,
        exportSuccess: false,
        reparseSuccess: false,
      },
    };
  }

  const reparsed = await firstParseResult(exported);
  const reparseMessages = asArray(reparsed?.messages).map(String);
  const messages = [...initial.messages, ...reparseMessages];
  if (!reparsed?.success || !reparsed.parsedSequence) {
    return {
      ...fail(
        "genbankRoundTripAudit: exported GenBank did not reparse",
        messages,
      ),
      stages: {
        parseSuccess: true,
        exportSuccess: true,
        reparseSuccess: false,
      },
    };
  }

  const checks = buildChecks(initial.parsed, reparsed.parsedSequence, messages);
  const failedChecks = checks.filter((check) => !check.passed);
  const warnings = warningMessages(messages);
  const lossy = hasLossyImportMessages(messages);
  const baseSummary = recordSummary(initial.parsed);

  return {
    ok: true,
    toolId: TOOL_ID,
    passed: failedChecks.length === 0 && !lossy,
    lossy,
    stages: {
      parseSuccess: true,
      exportSuccess: true,
      reparseSuccess: true,
    },
    summary: {
      ...baseSummary,
      checkCount: checks.length,
      failedCheckCount: failedChecks.length,
      warningCount: warnings.length,
    },
    checks,
    messages,
    warnings,
    exportedLength: exported.length,
  };
};

export default genbankRoundTripAudit;
