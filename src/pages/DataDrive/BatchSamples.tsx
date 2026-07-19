import { Button, Icon, InputGroup, Tag } from "@blueprintjs/core";
import { useMemo, useState } from "react";

import { langFormat } from "@/lang";
import type {
  DataAssetRecord,
  DataBatchSummary,
  DataSampleRecord,
  SampleAssetBindingRecord,
} from "@/services/tauri/dataDriveClient";

import BatchSampleCard from "./BatchSampleCard";
import {
  deriveSampleSuggestions,
  type SampleSuggestion,
} from "./sampleGroupingSuggestions";

export type { SampleSuggestion } from "./sampleGroupingSuggestions";

type BatchSamplesProps = {
  assets: DataAssetRecord[];
  batch: DataBatchSummary;
  busy: boolean;
  samples: DataSampleRecord[];
  onApplySuggestions: (suggestions: SampleSuggestion[]) => Promise<void>;
  onAssign: (
    sampleId: string,
    assetId: string,
    role: SampleAssetBindingRecord["role"],
  ) => Promise<void>;
  onCreate: (name: string) => Promise<void>;
  onDelete: (sample: DataSampleRecord) => Promise<void>;
  onRename: (sample: DataSampleRecord, name: string) => Promise<void>;
  onUnassign: (
    sampleId: string,
    binding: SampleAssetBindingRecord,
  ) => Promise<void>;
};

const BatchSamples = ({
  assets,
  batch,
  busy,
  samples,
  onApplySuggestions,
  onAssign,
  onCreate,
  onDelete,
  onRename,
  onUnassign,
}: BatchSamplesProps) => {
  const [newName, setNewName] = useState("");
  const assignableAssets = useMemo(
    () => assets.filter((asset) => asset.kind !== "attachment"),
    [assets],
  );
  const assetById = useMemo(
    () => new Map(assets.map((asset) => [asset.id, asset])),
    [assets],
  );
  const suggestions = useMemo(
    () => deriveSampleSuggestions(assets, samples),
    [assets, samples],
  );

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    try {
      await onCreate(name);
      setNewName("");
    } catch {
      // The workspace owns the visible error callout; keep the draft editable.
    }
  };

  return (
    <section className="ibf-data-drive__samples">
      <div className="ibf-data-drive__sample-intro">
        <div>
          <strong>{langFormat("dataDrive.samples.title")}</strong>
          <p>{langFormat("dataDrive.samples.description")}</p>
        </div>
        <Tag minimal>{samples.length}</Tag>
      </div>

      {suggestions.length ? (
        <div className="ibf-data-drive__sample-suggestions">
          <span>
            <Icon icon="predictive-analysis" size={14} />
            <span>
              {langFormat("dataDrive.samples.suggestions", {
                count: suggestions.length,
              })}
              <small title={suggestions.map((item) => item.name).join(", ")}>
                {suggestions
                  .slice(0, 4)
                  .map((item) => item.name)
                  .join(" · ")}
                {suggestions.length > 4 ? " …" : ""}
              </small>
            </span>
          </span>
          <Button
            minimal
            small
            loading={busy}
            onClick={() =>
              void onApplySuggestions(suggestions).catch(() => undefined)
            }
          >
            {langFormat("dataDrive.samples.applySuggestions")}
          </Button>
        </div>
      ) : null}

      <div className="ibf-data-drive__sample-create">
        <InputGroup
          small
          placeholder={langFormat("dataDrive.samples.namePlaceholder")}
          value={newName}
          onChange={(event) => setNewName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void create();
          }}
        />
        <Button
          small
          icon="add"
          disabled={!newName.trim()}
          loading={busy}
          onClick={() => void create()}
        >
          {langFormat("dataDrive.samples.create")}
        </Button>
      </div>

      <div className="ibf-data-drive__sample-list">
        {samples.map((sample) => (
          <BatchSampleCard
            assetById={assetById}
            assignableAssets={assignableAssets}
            busy={busy}
            key={sample.id}
            method={batch.method}
            sample={sample}
            onAssign={onAssign}
            onDelete={onDelete}
            onRename={onRename}
            onUnassign={onUnassign}
          />
        ))}
      </div>

      {!samples.length ? (
        <p className="ibf-data-drive__asset-empty">
          {langFormat("dataDrive.samples.empty")}
        </p>
      ) : null}
    </section>
  );
};

export default BatchSamples;
