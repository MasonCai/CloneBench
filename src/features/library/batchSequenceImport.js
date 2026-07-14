// Pure-in-memory preflight for Library batch import.
//
// This module deliberately owns no picker, filesystem, database, or UI work.
// Browser File/Blob objects are retained by reference only for the lifetime of
// the returned preflight result. Sequence text is passed to the existing
// structured format adapter and is never logged here.

import { classifyImportMessage } from "../formats/formatWarnings.js";
import {
  detectSequenceFormat,
  parseSequenceInput,
} from "../formats/sequenceFormatIo.js";

export const DUPLICATE_NAME_STRATEGIES = Object.freeze({
  KEEP_BOTH: "keep-both",
  SKIP: "skip",
});

const asArray = (value) => (Array.isArray(value) ? value : []);

const stableUnique = (values) => {
  const seen = new Set();
  return values.filter((value) => {
    const text = String(value || "").trim();
    if (!text || seen.has(text)) return false;
    seen.add(text);
    return true;
  });
};

const normalizeName = (value) =>
  String(value || "")
    .trim()
    .replace(/\s+/g, " ");

const nameKey = (value) => normalizeName(value).toLowerCase();

const fileStem = (fileName) => {
  const normalized = normalizeName(fileName);
  const stem = normalized.replace(/\.[^.]+$/, "").trim();
  return stem || "Untitled sequence";
};

const sourceName = (source, index) =>
  normalizeName(source?.name) || `sequence-${index + 1}`;

const readSourceText = async (source) => {
  if (typeof source?.content === "string") return source.content;
  if (typeof source?.text === "function") return source.text();
  if (typeof source?.content?.text === "function") {
    return source.content.text();
  }
  throw new Error("file does not expose text content");
};

const blockCodeFor = (format, reason) => {
  if (format === "embl") return "format-unsupported";
  if (format === "dna-binary") return "format-unverified";
  if (/read/i.test(reason || "")) return "read-failed";
  return "parse-failed";
};

const blockedFile = ({
  source,
  fileIndex,
  fileName,
  format,
  reason,
  code,
}) => ({
  id: `file:${fileIndex}`,
  fileIndex,
  fileName,
  source,
  format,
  status: "blocked",
  warnings: [],
  blockingErrors: [{ code, message: reason }],
  records: [],
});

const recordName = (parsedSequence, fileName, recordIndex, recordCount) => {
  const parsedName = normalizeName(parsedSequence?.name);
  if (parsedName) return parsedName;
  const stem = fileStem(fileName);
  return recordCount > 1 ? `${stem} ${recordIndex + 1}` : stem;
};

const preflightOne = async (source, fileIndex) => {
  const fileName = sourceName(source, fileIndex);
  const byName = detectSequenceFormat("", { fileName });

  // Do not decode a known binary/unverified format or a known unsupported
  // format merely to rediscover that it must be blocked.
  if (
    byName.ok &&
    (byName.profile.parseStatus === "unsupported" ||
      byName.profile.parseStatus === "unverified")
  ) {
    const parsed = await parseSequenceInput("", { fileName });
    return blockedFile({
      source,
      fileIndex,
      fileName,
      format: parsed.format,
      reason: parsed.reason,
      code: blockCodeFor(parsed.format, parsed.reason),
    });
  }

  let text;
  try {
    text = await readSourceText(source);
  } catch (error) {
    const reason = `batch import: could not read ${fileName}: ${
      error?.message || error
    }`;
    return blockedFile({
      source,
      fileIndex,
      fileName,
      format: byName.ok ? byName.format : null,
      reason,
      code: "read-failed",
    });
  }

  let parsed;
  try {
    parsed = await parseSequenceInput(text, { fileName });
  } catch (error) {
    parsed = {
      ok: false,
      format: byName.ok ? byName.format : null,
      reason: `batch import: parser failed for ${fileName}: ${
        error?.message || error
      }`,
    };
  }

  if (!parsed.ok) {
    return blockedFile({
      source,
      fileIndex,
      fileName,
      format: parsed.format,
      reason: parsed.reason,
      code: blockCodeFor(parsed.format, parsed.reason),
    });
  }

  const records = parsed.records.map((parsedSequence, recordIndex) => {
    const warnings = stableUnique(
      asArray(parsedSequence.messages).filter(
        (message) => classifyImportMessage(message, false) !== "info",
      ),
    );
    return {
      id: `file:${fileIndex}:record:${recordIndex}`,
      fileId: `file:${fileIndex}`,
      fileIndex,
      recordIndex,
      fileName,
      format: parsed.format,
      name: recordName(
        parsedSequence,
        fileName,
        recordIndex,
        parsed.records.length,
      ),
      length: String(parsedSequence.sequence || "").length,
      circular: Boolean(parsedSequence.circular),
      status: warnings.length ? "warning" : "ready",
      warnings,
      parsedSequence,
    };
  });
  const warnings = stableUnique(parsed.warnings);

  return {
    id: `file:${fileIndex}`,
    fileIndex,
    fileName,
    source,
    format: parsed.format,
    status: warnings.length ? "warning" : "ready",
    warnings,
    blockingErrors: [],
    records,
  };
};

const summarizePreflight = (files, records) => ({
  fileCount: files.length,
  readyFileCount: files.filter((file) => file.status === "ready").length,
  warningFileCount: files.filter((file) => file.status === "warning").length,
  blockedFileCount: files.filter((file) => file.status === "blocked").length,
  recordCount: records.length,
  readyRecordCount: records.filter((record) => record.status === "ready")
    .length,
  warningRecordCount: records.filter((record) => record.status === "warning")
    .length,
  canImport: records.length > 0,
});

export const preflightSequenceFiles = async (sources) => {
  const list = asArray(sources).filter(Boolean);
  const files = await Promise.all(
    list.map((source, fileIndex) => preflightOne(source, fileIndex)),
  );
  const records = files.flatMap((file) => file.records);
  return {
    files,
    records,
    summary: summarizePreflight(files, records),
  };
};

const nextAvailableName = (name, usedKeys) => {
  if (!usedKeys.has(nameKey(name))) return name;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${name} (${suffix})`;
    if (!usedKeys.has(nameKey(candidate))) return candidate;
  }
};

export const planBatchImportNames = (
  records,
  { existingNames = [], strategy = DUPLICATE_NAME_STRATEGIES.KEEP_BOTH } = {},
) => {
  if (!Object.values(DUPLICATE_NAME_STRATEGIES).includes(strategy)) {
    throw new Error(`unsupported duplicate-name strategy: ${strategy}`);
  }

  const existingKeys = new Set(
    asArray(existingNames).map(nameKey).filter(Boolean),
  );
  const usedKeys = new Set(existingKeys);
  const batchOriginalKeys = new Set();
  let renamedCount = 0;
  let skippedCount = 0;
  let conflictCount = 0;

  const entries = asArray(records).map((record, index) => {
    const originalName =
      normalizeName(record?.name) || `Untitled sequence ${index + 1}`;
    const originalKey = nameKey(originalName);
    const conflicts = [];
    if (existingKeys.has(originalKey)) conflicts.push("existing");
    if (batchOriginalKeys.has(originalKey)) conflicts.push("batch");
    batchOriginalKeys.add(originalKey);

    const hasConflict = usedKeys.has(originalKey);
    if (hasConflict) conflictCount += 1;

    if (hasConflict && strategy === DUPLICATE_NAME_STRATEGIES.SKIP) {
      skippedCount += 1;
      return {
        ...record,
        originalName,
        resolvedName: originalName,
        action: "skip",
        include: false,
        conflicts,
      };
    }

    const resolvedName = nextAvailableName(originalName, usedKeys);
    const renamed = resolvedName !== originalName;
    if (renamed) renamedCount += 1;
    usedKeys.add(nameKey(resolvedName));
    return {
      ...record,
      originalName,
      resolvedName,
      action: renamed ? "rename" : "import",
      include: true,
      conflicts,
    };
  });

  return {
    strategy,
    entries,
    summary: {
      recordCount: entries.length,
      importCount: entries.filter((entry) => entry.include).length,
      conflictCount,
      renamedCount,
      skippedCount,
    },
  };
};

export default {
  DUPLICATE_NAME_STRATEGIES,
  planBatchImportNames,
  preflightSequenceFiles,
};
