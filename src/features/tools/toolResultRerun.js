import {
  assessArtifactContext,
  isDocumentContext,
} from "./resultArtifactContext.js";
import { isToolRunProvenance } from "./toolRunProvenance.js";

const rangeIsValid = (range, context) =>
  Boolean(
    range &&
      Number.isInteger(range.start) &&
      Number.isInteger(range.end) &&
      range.start >= 0 &&
      range.end >= 0 &&
      range.start < context.sequenceLength &&
      range.end < context.sequenceLength &&
      (context.circular || range.start <= range.end),
  );

/**
 * Builds a review-first rerun request without retaining sequence data. A stale
 * result may reopen its source tool on the current version of the same document;
 * mismatched documents are blocked. Invalid historical ranges fall back to
 * Manual so the UI cannot pretend that old coordinates are still meaningful.
 */
export const createToolResultRerunRequest = (track, currentContext) => {
  if (!isDocumentContext(currentContext)) {
    return Object.freeze({ ok: false, reason: "missing-current-context" });
  }
  if (!isToolRunProvenance(track?.provenance)) {
    return Object.freeze({ ok: false, reason: "missing-provenance" });
  }
  const assessment = assessArtifactContext(track?.context, currentContext);
  if (assessment.status === "mismatch") {
    return Object.freeze({ ok: false, reason: "document-mismatch" });
  }

  const provenance = track.provenance;
  const historicalRange = provenance.inputRange;
  const inputRange = rangeIsValid(historicalRange, currentContext)
    ? Object.freeze({ ...historicalRange })
    : null;
  const rangeRequired = ["feature", "selection"].includes(
    provenance.inputScope,
  );
  const rangeUnavailable = Boolean(historicalRange && !inputRange);

  return Object.freeze({
    contextStatus: assessment.status,
    inputRange,
    inputScope: rangeRequired && !inputRange ? "manual" : provenance.inputScope,
    ok: true,
    parameters: Object.freeze({ ...provenance.parameters }),
    requestedInputScope: provenance.inputScope,
    toolId: provenance.toolId,
    warning: rangeUnavailable ? "input-range-unavailable" : null,
  });
};
