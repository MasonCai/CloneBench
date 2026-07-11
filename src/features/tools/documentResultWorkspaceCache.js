// T9-A session-only result workspace cache.
//
// Verification evidence and map-result tracks can be large and may contain
// private read-derived data. Keep them in process memory only: never serialize
// this cache to localStorage/sessionStorage, logs, telemetry, or URLs. The LRU
// bound prevents a long editing session from retaining every opened document.

const normalizedId = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
};

const normalizedLimit = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 1) return 8;
  return Math.max(1, Math.floor(numeric));
};

const copyWorkspace = (workspace) => ({
  toolResultTracks: Array.isArray(workspace?.toolResultTracks)
    ? [...workspace.toolResultTracks]
    : [],
  verifyArtifact: workspace?.verifyArtifact ?? null,
});

const hasResults = (workspace) =>
  Boolean(workspace.verifyArtifact) || workspace.toolResultTracks.length > 0;

export const createDocumentResultWorkspaceCache = ({ maxEntries = 8 } = {}) => {
  const entries = new Map();
  const limit = normalizedLimit(maxEntries);

  const remove = (documentId) => {
    const id = normalizedId(documentId);
    return id ? entries.delete(id) : false;
  };

  const save = (documentId, workspace) => {
    const id = normalizedId(documentId);
    if (!id) return false;
    const copied = copyWorkspace(workspace);
    if (!hasResults(copied)) {
      entries.delete(id);
      return true;
    }
    entries.delete(id);
    entries.set(id, copied);
    while (entries.size > limit) {
      const oldest = entries.keys().next().value;
      entries.delete(oldest);
    }
    return true;
  };

  const load = (documentId) => {
    const id = normalizedId(documentId);
    if (!id || !entries.has(id)) return null;
    const workspace = entries.get(id);
    // Touch on read so recently revisited plasmids survive LRU eviction.
    entries.delete(id);
    entries.set(id, workspace);
    return copyWorkspace(workspace);
  };

  return {
    clear: () => entries.clear(),
    documentIds: () => [...entries.keys()],
    load,
    remove,
    save,
    size: () => entries.size,
  };
};
