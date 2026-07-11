// Deterministic multi-format fidelity audit for Tools > Convert.
//
// Interface contract for UI/command callers:
//   formatFidelityAudit(input, { format?, fileName? }?) -> {
//     ok:boolean,
//     toolId:"format-fidelity-audit",
//     format:string|null,
//     supported:boolean,
//     passed:boolean,
//     lossy:boolean,
//     stages:{ parseSuccess:boolean, exportSuccess:boolean, reparseSuccess:boolean },
//     summary:{
//       inputRecordCount:number, outputRecordCount:number,
//       checkCount:number, failedCheckCount:number, warningCount:number
//     },
//     checks:{ id:string, passed:boolean, severity:"error"|"warning", expected?:unknown, actual?:unknown }[],
//     messages:string[],
//     warnings:string[],
//     exportedText?:string,
//     reason?:string
//   }
//   listFormatFidelityProfiles() -> { id, label, supported, aliases }[]
//
// Geometry/format convention:
// - Coordinates are parser-native, zero-based half-open, matching OVE
//   parsedSequence objects.
// - GenBank, Plasmidsaurus-style .gbk, and ApE are audited through the existing
//   GenBank parser/exporter path.
// - FASTA export is intentionally audited as lossy when the source record has
//   circular topology, features, or primers, because FASTA cannot carry them.
// - Teselagen JSON is audited as a single-record structured format.
// - EMBL and binary .dna are reported as unsupported for export here rather than
//   silently routed through fallback parsers that can corrupt metadata.
//
// Compliance boundary:
// - This module ships no proprietary format samples, vendor records, REBASE
//   data, pLannotate output, or private application content. It is a
//   deterministic adapter over the parser dependency already used by OVE.

import * as bioParsers from "@teselagen/bio-parsers";

import {
  classifyImportMessage,
  hasLossyImportMessages,
} from "./formatWarnings.js";

const {
  anyToJson,
  fastaToJson,
  genbankToJson,
  jsonToFasta,
  jsonToGenbank,
  jsonToJsonString,
} = bioParsers;

const TOOL_ID = "format-fidelity-audit";

const emptyStages = Object.freeze({
  parseSuccess: false,
  exportSuccess: false,
  reparseSuccess: false,
});

const unsupportedProfiles = Object.freeze({
  embl: {
    id: "embl",
    label: "EMBL",
    aliases: ["embl"],
    supported: false,
    reason:
      "formatFidelityAudit: EMBL export/import is not supported by the current parser path",
  },
  "dna-binary": {
    id: "dna-binary",
    label: ".dna",
    aliases: ["dna", ".dna", "snapgene-dna"],
    supported: false,
    reason:
      "formatFidelityAudit: .dna export is unsupported because no writer is available",
  },
});

const supportedProfiles = Object.freeze({
  genbank: {
    id: "genbank",
    label: "GenBank",
    aliases: ["genbank", "gb", "gbk"],
    parser: (text) => genbankToJson(text),
    exporter: (records) =>
      records.map((record) => jsonToGenbank(record)).join("\n"),
  },
  "plasmidsaurus-gbk": {
    id: "plasmidsaurus-gbk",
    label: "Plasmidsaurus .gbk",
    aliases: ["plasmidsaurus", "plasmidsaurus-gbk", "ps-gbk"],
    parser: (text) => genbankToJson(text),
    exporter: (records) =>
      records.map((record) => jsonToGenbank(record)).join("\n"),
  },
  ape: {
    id: "ape",
    label: "ApE GenBank dialect",
    aliases: ["ape", "ape-genbank"],
    parser: (text) => genbankToJson(text),
    exporter: (records) =>
      records.map((record) => jsonToGenbank(record)).join("\n"),
  },
  fasta: {
    id: "fasta",
    label: "FASTA",
    aliases: ["fasta", "fa", "fna"],
    parser: (text) => fastaToJson(text),
    exporter: (records) =>
      records.map((record) => jsonToFasta(record)).join("\n"),
  },
  "teselagen-json": {
    id: "teselagen-json",
    label: "JSON (structured)",
    aliases: ["json", "teselagen-json", "tg-json"],
    singleRecord: true,
    parser: (text) => anyToJson(text, { fileName: "audit.json" }),
    exporter: (records) => jsonToJsonString(records[0]),
  },
});

const allProfiles = Object.freeze({
  ...supportedProfiles,
  ...unsupportedProfiles,
});

const profileAliases = new Map();
for (const profile of Object.values(allProfiles)) {
  profileAliases.set(profile.id, profile.id);
  for (const alias of profile.aliases || []) {
    profileAliases.set(String(alias).toLowerCase(), profile.id);
  }
}

const asArray = (value) => (Array.isArray(value) ? value : []);

const isParsedSequence = (value) =>
  value &&
  typeof value === "object" &&
  typeof value.sequence === "string" &&
  !("parsedSequence" in value);

const normalizeFormat = (format) => {
  if (format == null || format === "") return null;
  return profileAliases.get(String(format).trim().toLowerCase()) || null;
};

const detectFormat = (input, fileName = "") => {
  const lowerName = String(fileName || "").toLowerCase();
  if (/\.(gb|gbk|gbff)$/.test(lowerName)) return "genbank";
  if (/\.ape$/.test(lowerName)) return "ape";
  if (/\.(fa|fasta|fna|faa)$/.test(lowerName)) return "fasta";
  if (/\.json$/.test(lowerName)) return "teselagen-json";
  if (/\.embl$/.test(lowerName)) return "embl";
  if (/\.dna$/.test(lowerName)) return "dna-binary";

  if (typeof input !== "string") return "genbank";
  const text = input.trim();
  if (/^LOCUS\s/m.test(text)) return "genbank";
  if (text.startsWith(">")) return "fasta";
  if (/^[{[]/.test(text)) return "teselagen-json";
  if (/^ID\s{3}/m.test(text) && /^SQ\s{3}/m.test(text)) return "embl";
  return null;
};

const stable = (value) => {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stable(value[key])]),
  );
};

const same = (expected, actual) =>
  JSON.stringify(stable(expected)) === JSON.stringify(stable(actual));

const makeCheck = (id, expected, actual, severity = "error") =>
  Object.freeze({
    id,
    passed: same(expected, actual),
    severity,
    expected,
    actual,
  });

const locationFingerprint = (location) => ({
  start: Number.isFinite(location?.start) ? location.start : null,
  end: Number.isFinite(location?.end) ? location.end : null,
});

const featureFingerprint = (feature) => ({
  name: String(feature?.name || ""),
  type: String(feature?.type || ""),
  start: Number.isFinite(feature?.start) ? feature.start : null,
  end: Number.isFinite(feature?.end) ? feature.end : null,
  strand: feature?.strand ?? null,
  locations: asArray(feature?.locations).map(locationFingerprint),
  notes: stable(feature?.notes || {}),
});

const recordSummary = (record) => ({
  name: record?.name == null ? null : String(record.name),
  sequence: String(record?.sequence || ""),
  circular: Boolean(record?.circular),
  features: asArray(record?.features).map(featureFingerprint),
  primers: asArray(record?.primers).map(featureFingerprint),
});

const parserMessages = (results) =>
  asArray(results).flatMap((result) => asArray(result?.messages).map(String));

const recordsFromResults = (results) =>
  asArray(results)
    .filter((result) => result?.success && result?.parsedSequence)
    .map((result) => result.parsedSequence);

const failedParserResults = (results) =>
  asArray(results).filter(
    (result) => !result?.success || !result?.parsedSequence,
  );

const fail = ({
  format = null,
  reason,
  supported = true,
  stages = emptyStages,
  messages = [],
  checks = [],
}) => {
  const warnings = messages.filter(
    (message) => classifyImportMessage(message, true) !== "info",
  );
  return {
    ok: false,
    toolId: TOOL_ID,
    format,
    supported,
    passed: false,
    lossy: hasLossyImportMessages(messages),
    stages,
    summary: {
      inputRecordCount: 0,
      outputRecordCount: 0,
      checkCount: checks.length,
      failedCheckCount: checks.filter((check) => !check.passed).length,
      warningCount: warnings.length,
    },
    checks,
    messages,
    warnings,
    reason,
  };
};

const inputRecords = async (input, profile) => {
  if (Array.isArray(input) && input.every(isParsedSequence)) {
    return { records: input, messages: [] };
  }
  if (isParsedSequence(input)) return { records: [input], messages: [] };
  if (typeof input !== "string" || !input.trim()) {
    return {
      reason:
        "formatFidelityAudit: input must be non-empty text or parsedSequence",
    };
  }

  const results = await profile.parser(input);
  const messages = parserMessages(results);
  const failed = failedParserResults(results);
  const records = recordsFromResults(results);
  if (failed.length || !records.length) {
    return {
      reason: "formatFidelityAudit: initial parse failed",
      messages,
    };
  }
  return { records, messages };
};

const exportRecords = (records, profile) => {
  if (profile.singleRecord && records.length !== 1) {
    return {
      reason: `${profile.label} audit requires exactly one record`,
    };
  }
  try {
    return { text: profile.exporter(records) };
  } catch (error) {
    return {
      reason: `formatFidelityAudit: export failed: ${error?.message || error}`,
    };
  }
};

const buildChecks = (before, after) => {
  const checks = [makeCheck("record-count", before.length, after.length)];
  const count = Math.min(before.length, after.length);
  for (let index = 0; index < count; index += 1) {
    const expected = recordSummary(before[index]);
    const actual = recordSummary(after[index]);
    const prefix = `record-${index + 1}`;
    checks.push(
      makeCheck(`${prefix}.name`, expected.name, actual.name, "warning"),
      makeCheck(`${prefix}.sequence`, expected.sequence, actual.sequence),
      makeCheck(`${prefix}.circular`, expected.circular, actual.circular),
      makeCheck(
        `${prefix}.feature-count`,
        expected.features.length,
        actual.features.length,
      ),
      makeCheck(
        `${prefix}.primer-count`,
        expected.primers.length,
        actual.primers.length,
      ),
      makeCheck(`${prefix}.features`, expected.features, actual.features),
      makeCheck(`${prefix}.primers`, expected.primers, actual.primers),
    );
  }
  return checks;
};

export const listFormatFidelityProfiles = () =>
  Object.values(allProfiles).map((profile) => ({
    id: profile.id,
    label: profile.label,
    supported: Boolean(profile.supported !== false),
    aliases: [...(profile.aliases || [])],
  }));

export const formatFidelityAudit = async (
  input,
  { format, fileName, includeExportedText = false } = {},
) => {
  const formatId = normalizeFormat(format) || detectFormat(input, fileName);
  if (!formatId || !allProfiles[formatId]) {
    return fail({
      format: null,
      supported: false,
      reason: "formatFidelityAudit: unsupported or undetected format",
    });
  }

  const profile = allProfiles[formatId];
  if (profile.supported === false) {
    return fail({
      format: profile.id,
      supported: false,
      reason: profile.reason,
    });
  }

  const initial = await inputRecords(input, profile);
  if (initial.reason) {
    return fail({
      format: profile.id,
      reason: initial.reason,
      stages: {
        parseSuccess: false,
        exportSuccess: false,
        reparseSuccess: false,
      },
      messages: initial.messages || [],
    });
  }

  const exported = exportRecords(initial.records, profile);
  if (exported.reason) {
    return fail({
      format: profile.id,
      reason: exported.reason,
      stages: {
        parseSuccess: true,
        exportSuccess: false,
        reparseSuccess: false,
      },
      messages: initial.messages,
    });
  }

  const reparseResults = await profile.parser(exported.text);
  const reparseMessages = parserMessages(reparseResults);
  const messages = [...initial.messages, ...reparseMessages];
  const failedReparse = failedParserResults(reparseResults);
  const reparsed = recordsFromResults(reparseResults);
  if (failedReparse.length || !reparsed.length) {
    return fail({
      format: profile.id,
      reason: "formatFidelityAudit: exported text did not reparse",
      stages: {
        parseSuccess: true,
        exportSuccess: true,
        reparseSuccess: false,
      },
      messages,
    });
  }

  const checks = buildChecks(initial.records, reparsed);
  const failedChecks = checks.filter((check) => !check.passed);
  const parserWarnings = messages.filter(
    (message) => classifyImportMessage(message, false) !== "info",
  );
  const mismatchWarnings = failedChecks.map(
    (check) => `round-trip mismatch: ${check.id}`,
  );
  const warnings = [...parserWarnings, ...mismatchWarnings];
  const lossy = hasLossyImportMessages(messages) || failedChecks.length > 0;

  return {
    ok: true,
    toolId: TOOL_ID,
    format: profile.id,
    supported: true,
    passed: failedChecks.length === 0 && !hasLossyImportMessages(messages),
    lossy,
    stages: {
      parseSuccess: true,
      exportSuccess: true,
      reparseSuccess: true,
    },
    summary: {
      inputRecordCount: initial.records.length,
      outputRecordCount: reparsed.length,
      checkCount: checks.length,
      failedCheckCount: failedChecks.length,
      warningCount: warnings.length,
    },
    checks,
    messages,
    warnings,
    ...(includeExportedText ? { exportedText: exported.text } : {}),
  };
};

export default formatFidelityAudit;
