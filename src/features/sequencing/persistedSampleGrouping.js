// Adapt confirmed managed sample bindings to the existing deterministic
// per-sample analysis planner. The caller supplies analysis assets in the same
// order as the File objects passed to buildSampleAnalysisPlan.

export const buildPersistedSampleGroupingReview = (samples, assets) => {
  const managedSamples = Array.isArray(samples) ? samples : [];
  const analysisAssets = Array.isArray(assets) ? assets : [];
  if (managedSamples.length === 0 || analysisAssets.length === 0) return null;

  const fileIdByAsset = new Map(
    analysisAssets.map((asset, index) => [asset.id, `file-${index + 1}`]),
  );
  const groups = managedSamples.flatMap((sample) => {
    const relevant = (sample.bindings ?? []).filter((binding) =>
      fileIdByAsset.has(binding.assetId),
    );
    if (relevant.length === 0) return [];
    const confirmed = relevant.every((binding) => Boolean(binding.confirmedAt));
    return [
      {
        assignments: relevant.map((binding) => ({
          fileId: fileIdByAsset.get(binding.assetId),
          role: binding.role,
        })),
        conflicts: confirmed ? [] : ["grouping_review_required"],
        groupId: sample.id,
        sampleName: sample.name,
        source: "user",
        status: confirmed && sample.state === "ready" ? "accepted" : "pending",
      },
    ];
  });
  if (groups.length === 0) return null;

  return {
    audit: [],
    files: analysisAssets.map((asset, index) => ({
      fileId: `file-${index + 1}`,
      metadata: { name: asset.originalName, size: asset.byteSize },
    })),
    freshness: { reasonCodes: [], status: "current" },
    groups,
    origin: "managed",
    schemaVersion: 1,
  };
};
