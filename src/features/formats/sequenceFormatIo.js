// Deterministic sequence format I/O guard for Tools > Convert / Library import.
//
// Interface contract for UI/command callers:
//   listSequenceFormatProfiles() -> {
//     id:string, label:string, extensions:string[],
//     parseStatus:"supported"|"unsupported"|"unverified",
//     exportStatus:"supported"|"unsupported",
//     roundTrip:"lossless"|"lossy"|"unsupported"|"unverified",
//     notes:string[]
//   }[]
//   detectSequenceFormat(input, { fileName?, format? }?) -> {
//     ok:boolean, format:string|null, profile?:object, reason?:string
//   }
//   parseSequenceInput(input, opts?) -> {
//     ok:boolean, format:string|null, records:ParsedSequence[],
//     messages:string[], warnings:string[], lossy:boolean, reason?:string
//   }
//   exportSequenceRecord(record, { format, sequenceKind? }?) -> {
//     ok:boolean, format:string, text:string, fileExtension:string,
//     mimeType:string, warnings:string[], lossy:boolean, reason?:string
//   }
//
// Format policy:
// - GenBank/.gbk, Plasmidsaurus-style .gbk, ApE, FASTA, and Teselagen JSON use
//   the structured @teselagen/bio-parsers import/export APIs already used by
//   OVE.
// - EMBL is explicitly blocked because the current parser path can silently
//   misroute EMBL text through FASTA-like fallback parsing.
// - .dna is marked unverified: a reader function exists, but this repo has no
//   authorized binary golden fixture and no writer. UI must not present .dna
//   as verified round-trip support until a fixture-backed test exists.
// - FASTA export is marked lossy when topology, features, or primers would be
//   dropped.
//
// Compliance boundary:
// This module contains no bundled third-party sequences, vendor examples,
// REBASE-derived data, pLannotate output, private application content, or
// proprietary format payloads.

import * as bioParsers from "@teselagen/bio-parsers";

import {
  classifyImportMessage,
  hasLossyImportMessages,
  omitFormatControlOptions,
  shouldWarnBeforeFastaExport,
} from "./formatWarnings.js";

const {
  anyToJson,
  fastaToJson,
  genbankToJson,
  jsonToFasta,
  jsonToGenbank,
  jsonToJsonString,
} = bioParsers;

const TEXT_MIME = "text/plain";
const JSON_MIME = "application/json";

const PROFILES = Object.freeze({
  genbank: {
    id: "genbank",
    label: "GenBank",
    extensions: ["gb", "gbk", "gbff"],
    aliases: ["genbank", "gb", "gbk", "gbff"],
    parseStatus: "supported",
    exportStatus: "supported",
    roundTrip: "lossless",
    fileExtension: "gb",
    mimeType: TEXT_MIME,
    parse: (input) => genbankToJson(input),
    export: (record, opts) => jsonToGenbank(record, opts),
    notes: ["Preserves sequence, topology, features, primers, and locations."],
  },
  "plasmidsaurus-gbk": {
    id: "plasmidsaurus-gbk",
    label: "Plasmidsaurus .gbk",
    extensions: ["gbk"],
    aliases: ["plasmidsaurus", "plasmidsaurus-gbk", "ps-gbk"],
    parseStatus: "supported",
    exportStatus: "supported",
    roundTrip: "lossless",
    fileExtension: "gb",
    mimeType: TEXT_MIME,
    parse: (input) => genbankToJson(input),
    export: (record, opts) => jsonToGenbank(record, opts),
    notes: ["Handled as a GenBank dialect; no vendor sample is bundled."],
  },
  ape: {
    id: "ape",
    label: "ApE GenBank dialect",
    extensions: ["ape"],
    aliases: ["ape", "ape-genbank"],
    parseStatus: "supported",
    exportStatus: "supported",
    roundTrip: "lossy",
    fileExtension: "gb",
    mimeType: TEXT_MIME,
    parse: (input) => genbankToJson(input),
    export: (record, opts) => jsonToGenbank(record, opts),
    importMessages: [
      "Warning: ApE feature colors are preserved as qualifiers but are not mapped to editor feature colors",
    ],
    notes: [
      "ApE color qualifiers remain raw notes, not feature.color; visual colors require review.",
    ],
  },
  fasta: {
    id: "fasta",
    label: "FASTA",
    extensions: ["fa", "fasta", "fna", "faa"],
    aliases: ["fasta", "fa", "fna", "faa"],
    parseStatus: "supported",
    exportStatus: "supported",
    roundTrip: "lossy",
    fileExtension: "fasta",
    mimeType: TEXT_MIME,
    parse: (input, { fileName } = {}) => fastaToJson(input, { fileName }),
    export: (record, opts) => jsonToFasta(record, opts),
    notes: ["FASTA cannot carry topology, features, primers, or colors."],
  },
  "teselagen-json": {
    id: "teselagen-json",
    label: "JSON (structured)",
    extensions: ["json"],
    aliases: ["json", "teselagen-json", "tg-json"],
    parseStatus: "supported",
    exportStatus: "supported",
    roundTrip: "lossless",
    fileExtension: "json",
    mimeType: JSON_MIME,
    parse: (input) => anyToJson(input, { fileName: "sequence.json" }),
    export: (record) => jsonToJsonString(record),
    notes: ["Structured single-record JSON."],
  },
  embl: {
    id: "embl",
    label: "EMBL",
    extensions: ["embl"],
    aliases: ["embl"],
    parseStatus: "unsupported",
    exportStatus: "unsupported",
    roundTrip: "unsupported",
    notes: ["Blocked because current parser fallback can corrupt metadata."],
  },
  "dna-binary": {
    id: "dna-binary",
    label: ".dna",
    extensions: ["dna"],
    aliases: ["dna", ".dna", "snapgene-dna"],
    parseStatus: "unverified",
    exportStatus: "unsupported",
    roundTrip: "unverified",
    notes: [
      "Reader exists in dependency, but no authorized binary fixture is present.",
      "No writer exists, so .dna export is unsupported.",
    ],
  },
});

const aliasToId = new Map();
for (const profile of Object.values(PROFILES)) {
  aliasToId.set(profile.id, profile.id);
  for (const alias of profile.aliases) aliasToId.set(alias, profile.id);
}

const asArray = (value) => (Array.isArray(value) ? value : []);

const extensionOf = (fileName = "") => {
  const match = /\.([^.]+)$/.exec(String(fileName || "").toLowerCase());
  return match ? match[1] : "";
};

const normalizeFormat = (format) => {
  if (format == null || format === "") return null;
  return aliasToId.get(String(format).trim().toLowerCase()) || null;
};

const detectByContent = (input) => {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (!text) return null;
  if (/^LOCUS\s/m.test(text)) return "genbank";
  if (text.startsWith(">")) return "fasta";
  if (/^[{[]/.test(text)) return "teselagen-json";
  if (/^ID\s{3}/m.test(text) && /^SQ\s{3}/m.test(text)) return "embl";
  return null;
};

const unwrapParsedRecords = (results) =>
  asArray(results).map((result, index) => ({
    index,
    success: Boolean(result?.success && result?.parsedSequence),
    parsedSequence: result?.parsedSequence || null,
    messages: asArray(result?.messages).map(String),
  }));

const importWarnings = (messages, failed = false) =>
  messages.filter(
    (message) => classifyImportMessage(message, failed) !== "info",
  );

const failParse = ({ format = null, reason, messages = [] }) => ({
  ok: false,
  format,
  records: [],
  messages,
  warnings: importWarnings(messages, true),
  lossy: hasLossyImportMessages(messages),
  reason,
});

const failExport = ({ format = null, reason, warnings = [] }) => ({
  ok: false,
  format,
  text: "",
  fileExtension: "",
  mimeType: TEXT_MIME,
  warnings,
  lossy: warnings.length > 0,
  reason,
});

export const listSequenceFormatProfiles = () =>
  Object.values(PROFILES).map((profile) => ({
    id: profile.id,
    label: profile.label,
    extensions: [...profile.extensions],
    parseStatus: profile.parseStatus,
    exportStatus: profile.exportStatus,
    roundTrip: profile.roundTrip,
    notes: [...profile.notes],
  }));

export const detectSequenceFormat = (input, { fileName, format } = {}) => {
  const explicit = normalizeFormat(format);
  const extensionFormat = aliasToId.get(extensionOf(fileName)) || null;
  // Some extensions identify a dialect that shares its container markers with
  // a generic format. ApE files are GenBank text, so LOCUS alone cannot retain
  // the ApE fidelity profile (including its color-qualifier warning).
  const dialectExtension = extensionFormat === "ape" ? extensionFormat : null;
  // Content wins over the file-name extension. detectByContent only matches on
  // unambiguous markers (LOCUS, ">", "{"/"[", ID+SQ), so trusting it first is
  // safe for generic formats; dialect extensions are retained first because
  // their content markers are intentionally identical to their container. The
  // extension otherwise remains a fallback for headerless/inconclusive input.
  // The reverse generic order silently mis-parsed pasted GenBank whenever the
  // (often placeholder) file name carried a .fa/.fasta extension. (U31)
  const detected =
    explicit ||
    dialectExtension ||
    detectByContent(input) ||
    extensionFormat ||
    null;
  if (!detected || !PROFILES[detected]) {
    return {
      ok: false,
      format: null,
      reason: "detectSequenceFormat: unsupported or undetected format",
    };
  }
  return { ok: true, format: detected, profile: PROFILES[detected] };
};

export const parseSequenceInput = async (input, { fileName, format } = {}) => {
  const detected = detectSequenceFormat(input, { fileName, format });
  if (!detected.ok) return failParse({ reason: detected.reason });
  const profile = detected.profile;

  if (profile.parseStatus === "unsupported") {
    return failParse({
      format: profile.id,
      reason: `parseSequenceInput: ${profile.label} import is unsupported`,
    });
  }
  if (profile.parseStatus === "unverified") {
    return failParse({
      format: profile.id,
      reason: `parseSequenceInput: ${profile.label} import is unverified until an authorized golden fixture is added`,
    });
  }
  if (typeof input !== "string" || !input.trim()) {
    return failParse({
      format: profile.id,
      reason: "parseSequenceInput: input must be non-empty text",
    });
  }

  const results = unwrapParsedRecords(
    await profile.parse(input, {
      fileName: fileName || `sequence.${profile.fileExtension}`,
    }),
  );
  const messages = [
    ...results.flatMap((result) => result.messages),
    ...asArray(profile.importMessages),
  ];
  const failed = results.filter((result) => !result.success);
  const records = results
    .filter((result) => result.success)
    .map((result) => ({
      ...result.parsedSequence,
      messages: result.messages,
      success: true,
    }));

  if (failed.length || !records.length) {
    return failParse({
      format: profile.id,
      reason: "parseSequenceInput: parser returned no successful records",
      messages,
    });
  }

  const lossy = hasLossyImportMessages(messages);
  return {
    ok: true,
    format: profile.id,
    records,
    messages,
    warnings: importWarnings(messages, false),
    lossy,
  };
};

export const exportSequenceRecord = (
  record,
  { format = "genbank", sequenceKind, ...options } = {},
) => {
  const detected = detectSequenceFormat("", { format });
  if (!detected.ok) return failExport({ reason: detected.reason });
  const profile = detected.profile;

  if (profile.exportStatus !== "supported") {
    return failExport({
      format: profile.id,
      reason: `exportSequenceRecord: ${profile.label} export is unsupported`,
    });
  }
  if (
    !record ||
    typeof record !== "object" ||
    typeof record.sequence !== "string"
  ) {
    return failExport({
      format: profile.id,
      reason: "exportSequenceRecord: record must contain a sequence string",
    });
  }

  const warnings = [];
  const lossy =
    profile.id === "fasta" &&
    shouldWarnBeforeFastaExport(record, { sequenceKind });
  if (lossy) {
    warnings.push(
      "FASTA export drops topology, features, primers, and other rich annotations",
    );
  }

  try {
    return {
      ok: true,
      format: profile.id,
      text: profile.export(record, omitFormatControlOptions(options)),
      fileExtension: profile.fileExtension,
      mimeType: profile.mimeType,
      warnings,
      lossy,
    };
  } catch (error) {
    return failExport({
      format: profile.id,
      reason: `exportSequenceRecord: export failed: ${error?.message || error}`,
      warnings,
    });
  }
};

export default {
  detectSequenceFormat,
  exportSequenceRecord,
  listSequenceFormatProfiles,
  parseSequenceInput,
};
