import { Button, InputGroup, Tag } from "@blueprintjs/core";
import { useState } from "react";

import { langFormat } from "@/lang";
import type {
  DataAssetRecord,
  DataBatchSummary,
  DataSampleRecord,
  SampleAssetBindingRecord,
} from "@/services/tauri/dataDriveClient";

type BatchSampleCardProps = {
  assetById: Map<string, DataAssetRecord>;
  assignableAssets: DataAssetRecord[];
  busy: boolean;
  method: DataBatchSummary["method"];
  sample: DataSampleRecord;
  onAssign: (
    sampleId: string,
    assetId: string,
    role: SampleAssetBindingRecord["role"],
  ) => Promise<void>;
  onDelete: (sample: DataSampleRecord) => Promise<void>;
  onRename: (sample: DataSampleRecord, name: string) => Promise<void>;
  onUnassign: (
    sampleId: string,
    binding: SampleAssetBindingRecord,
  ) => Promise<void>;
};

const rolesForMethod = (
  method: DataBatchSummary["method"],
): SampleAssetBindingRecord["role"][] => {
  if (method === "sanger") {
    return ["forward", "reverse", "read", "consensus", "reference"];
  }
  if (method === "short_read") {
    return ["illumina_r1", "illumina_r2", "read", "consensus", "reference"];
  }
  return ["read", "consensus", "reference"];
};

const initialRole = (
  asset: DataAssetRecord | undefined,
): SampleAssetBindingRecord["role"] => {
  if (asset?.kind === "reference") return "reference";
  if (asset?.kind === "consensus") return "consensus";
  return "read";
};

const BatchSampleCard = ({
  assetById,
  assignableAssets,
  busy,
  method,
  sample,
  onAssign,
  onDelete,
  onRename,
  onUnassign,
}: BatchSampleCardProps) => {
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(sample.name);
  const [assetId, setAssetId] = useState("");
  const [role, setRole] = useState<SampleAssetBindingRecord["role"]>("read");
  const available = assignableAssets.filter(
    (asset) => !sample.bindings.some((binding) => binding.assetId === asset.id),
  );

  const saveRename = () => {
    if (!renameDraft.trim()) return;
    void onRename(sample, renameDraft)
      .then(() => setRenaming(false))
      .catch(() => undefined);
  };

  return (
    <article className="ibf-data-drive__sample-card">
      <header>
        {renaming ? (
          <InputGroup
            autoFocus
            small
            disabled={busy}
            value={renameDraft}
            onChange={(event) => setRenameDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setRenaming(false);
              if (event.key === "Enter") saveRename();
            }}
          />
        ) : (
          <strong>{sample.name}</strong>
        )}
        <Tag minimal intent={sample.state === "ready" ? "success" : "warning"}>
          {langFormat(`dataDrive.samples.state.${sample.state}`)}
        </Tag>
        <Button
          minimal
          small
          icon="edit"
          aria-label={langFormat("dataDrive.samples.rename")}
          disabled={busy}
          onClick={() => {
            setRenaming(true);
            setRenameDraft(sample.name);
          }}
        />
        <Button
          minimal
          small
          icon="trash"
          intent="danger"
          aria-label={langFormat("dataDrive.samples.delete")}
          disabled={busy}
          onClick={() => void onDelete(sample).catch(() => undefined)}
        />
      </header>

      {sample.bindings.map((binding) => {
        const asset = assetById.get(binding.assetId);
        return (
          <div
            className="ibf-data-drive__sample-binding"
            key={`${binding.assetId}:${binding.role}`}
          >
            <span title={asset?.originalName ?? binding.assetId}>
              {asset?.originalName ?? binding.assetId}
            </span>
            <Tag minimal>
              {langFormat(`dataDrive.samples.role.${binding.role}`)}
            </Tag>
            <Button
              minimal
              small
              icon="cross"
              aria-label={langFormat("dataDrive.samples.unassign")}
              disabled={busy}
              onClick={() =>
                void onUnassign(sample.id, binding).catch(() => undefined)
              }
            />
          </div>
        );
      })}

      {available.length ? (
        <div className="ibf-data-drive__sample-assign">
          <select
            aria-label={langFormat("dataDrive.samples.file")}
            disabled={busy}
            value={assetId}
            onChange={(event) => {
              const nextId = event.currentTarget.value;
              setAssetId(nextId);
              setRole(initialRole(assetById.get(nextId)));
            }}
          >
            <option value="">
              {langFormat("dataDrive.samples.chooseFile")}
            </option>
            {available.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.originalName}
              </option>
            ))}
          </select>
          <select
            aria-label={langFormat("dataDrive.samples.role")}
            disabled={busy}
            value={role}
            onChange={(event) =>
              setRole(
                event.currentTarget.value as SampleAssetBindingRecord["role"],
              )
            }
          >
            {rolesForMethod(method).map((value) => (
              <option key={value} value={value}>
                {langFormat(`dataDrive.samples.role.${value}`)}
              </option>
            ))}
          </select>
          <Button
            minimal
            small
            icon="link"
            disabled={busy || !assetId}
            onClick={() => {
              if (!assetId) return;
              void onAssign(sample.id, assetId, role)
                .then(() => setAssetId(""))
                .catch(() => undefined);
            }}
          />
        </div>
      ) : null}
    </article>
  );
};

export default BatchSampleCard;
