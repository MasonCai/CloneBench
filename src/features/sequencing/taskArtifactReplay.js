// A historical task artifact may be replayed into the editor only when the
// topology used by the task, stored evidence, and current editor document all
// agree. Falling back to the library's current topology can silently change a
// cross-origin alignment and therefore its coverage, variants, and verdict.

import {
  VERIFICATION_RECORD_ENGINE,
  VERIFICATION_RECORD_ENGINE_VERSION,
} from "./verificationRecord.js";

const objectFromJson = (value) => {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
};

export const resolveTaskArtifactTopology = ({
  currentCircular,
  evidenceJson,
  taskParamsJson,
} = {}) => {
  const params = objectFromJson(taskParamsJson);
  const evidence = objectFromJson(evidenceJson);
  if (
    typeof params?.circular !== "boolean" ||
    typeof evidence?.circular !== "boolean" ||
    params.circular !== evidence.circular
  ) {
    return { ok: false, reason: "frozen_topology_unavailable" };
  }
  if (
    evidence.engine !== VERIFICATION_RECORD_ENGINE ||
    evidence.engineVersion !== VERIFICATION_RECORD_ENGINE_VERSION
  ) {
    return { ok: false, reason: "engine_version_mismatch" };
  }
  if (currentCircular !== params.circular) {
    return { ok: false, reason: "editor_topology_mismatch" };
  }
  return { circular: params.circular, ok: true };
};
