// Turns one reviewed consensus file into an existing Library create command.
// Parsing and name conflict handling reuse the Library import pipeline so this
// path cannot quietly invent a second format parser or a second naming policy.

import {
  DUPLICATE_NAME_STRATEGIES,
  planBatchImportNames,
  preflightSequenceFiles,
} from "../library/batchSequenceImport.js";
import {
  inspectSequencingAsset,
  OBSERVATION_KIND,
} from "./sequencingModality.js";

export const CONSENSUS_PROMOTION_REASON = Object.freeze({
  BLOCKED: "blocked",
  MISSING: "missing",
  MULTIPLE_RECORDS: "multiple_records",
  REVIEW_REQUIRED: "review_required",
});

export const selectConsensusPromotionCandidate = (
  assets,
  { hasReference = false } = {},
) => {
  const list = Array.isArray(assets) ? assets.filter(Boolean) : [];
  if (hasReference || list.length !== 1) return null;
  return inspectSequencingAsset(list[0]).observationKind ===
    OBSERVATION_KIND.CONSENSUS
    ? list[0]
    : null;
};

export const prepareConsensusPromotion = async ({
  circular,
  existingNames = [],
  source,
} = {}) => {
  if (!source) {
    return { ok: false, reason: CONSENSUS_PROMOTION_REASON.MISSING };
  }

  const preflight = await preflightSequenceFiles([source]);
  if (!preflight.summary.canImport) {
    return {
      ok: false,
      reason: CONSENSUS_PROMOTION_REASON.BLOCKED,
      blockingErrors: preflight.files.flatMap(
        (file) => file.blockingErrors ?? [],
      ),
    };
  }
  if (preflight.records.length !== 1) {
    return {
      ok: false,
      reason: CONSENSUS_PROMOTION_REASON.MULTIPLE_RECORDS,
      recordCount: preflight.records.length,
    };
  }

  const [record] = preflight.records;
  if (record.status !== "ready") {
    return {
      ok: false,
      reason: CONSENSUS_PROMOTION_REASON.REVIEW_REQUIRED,
      warnings: record.warnings,
    };
  }

  const plan = planBatchImportNames([record], {
    existingNames,
    strategy: DUPLICATE_NAME_STRATEGIES.KEEP_BOTH,
  });
  const [entry] = plan.entries;
  const parsedSequence = {
    ...entry.parsedSequence,
    circular: Boolean(circular),
    name: entry.resolvedName,
  };

  return {
    ok: true,
    input: {
      name: entry.resolvedName,
      circular: Boolean(circular),
      sequence: String(entry.parsedSequence.sequence || ""),
      sequenceDataJson: JSON.stringify(parsedSequence),
      formatOrigin: entry.format,
      sourcePath: entry.fileName,
      folderId: null,
      tags: [],
    },
    renamed: entry.resolvedName !== entry.originalName,
  };
};
