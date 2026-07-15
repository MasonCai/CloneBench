import { suggestSequencingSampleGroups } from "@/features/sequencing/suggestSampleGroups.js";
import type {
  DataAssetRecord,
  DataSampleRecord,
  SampleAssetBindingRecord,
} from "@/services/tauri/dataDriveClient";

export type SampleSuggestion = {
  name: string;
  bindings: Array<{
    assetId: string;
    role: SampleAssetBindingRecord["role"];
  }>;
};

const ROLE_MAP: Record<string, SampleAssetBindingRecord["role"] | undefined> = {
  consensus: "consensus",
  illumina_r1: "illumina_r1",
  illumina_r2: "illumina_r2",
  reference: "reference",
  sanger_forward: "forward",
  sanger_reverse: "reverse",
};

export const deriveSampleSuggestions = (
  assets: DataAssetRecord[],
  samples: DataSampleRecord[],
): SampleSuggestion[] => {
  const candidates = assets.filter(
    (asset) => asset.kind !== "attachment" && asset.kind !== "reference",
  );
  const proposed = suggestSequencingSampleGroups(
    candidates.map((asset) => ({
      name: asset.originalName,
      size: asset.byteSize,
    })),
  ) as {
    files: Array<{ fileId: string; suggestedRole: string }>;
    groups: Array<{
      conflicts: string[];
      fileIds: string[];
      suggestedSampleName: string | null;
    }>;
  };
  const candidateByFileId = new Map(
    proposed.files.map((file, index) => [file.fileId, candidates[index]]),
  );
  const roleByFileId = new Map(
    proposed.files.map((file) => [file.fileId, ROLE_MAP[file.suggestedRole]]),
  );
  const occupiedAssets = new Set(
    samples.flatMap((sample) =>
      sample.bindings
        .filter((binding) => binding.role !== "reference")
        .map((binding) => binding.assetId),
    ),
  );
  const existingNames = new Set(
    samples.map((sample) => sample.name.trim().toLocaleLowerCase()),
  );

  return proposed.groups.flatMap((group) => {
    const name = group.suggestedSampleName?.trim();
    if (
      !name ||
      group.conflicts.length ||
      existingNames.has(name.toLocaleLowerCase())
    ) {
      return [];
    }
    const bindings = group.fileIds.flatMap((fileId) => {
      const asset = candidateByFileId.get(fileId);
      const role = roleByFileId.get(fileId);
      return asset && role && !occupiedAssets.has(asset.id)
        ? [{ assetId: asset.id, role }]
        : [];
    });
    return bindings.length === group.fileIds.length ? [{ name, bindings }] : [];
  });
};
