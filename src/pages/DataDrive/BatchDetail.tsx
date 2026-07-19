import {
  Button,
  Icon,
  type IconName,
  InputGroup,
  Tag,
} from "@blueprintjs/core";
import { useEffect, useState } from "react";

import { langFormat } from "@/lang";
import type {
  DataAssetRecord,
  DataBatchSummary,
  DataSampleRecord,
  SampleAssetBindingRecord,
} from "@/services/tauri/dataDriveClient";

import BatchSamples, { type SampleSuggestion } from "./BatchSamples";

type TagIntent = "none" | "primary" | "success" | "warning" | "danger";

// Color the analysis chips by meaning instead of showing raw enum words.
const STATUS_INTENT: Record<string, TagIntent> = {
  done: "success",
  running: "primary",
  queued: "none",
  failed: "danger",
  cancelled: "none",
};
const VERDICT_INTENT: Record<string, TagIntent> = {
  pass: "success",
  fail: "danger",
  warn: "warning",
  blocked: "danger",
  differences: "warning",
};

// Per-kind file glyphs — the old calendar icon (timeline-events) read wrong for
// a sequencing read.
const KIND_ICON: Record<DataAssetRecord["kind"], IconName> = {
  raw_read: "align-justify",
  consensus: "layers",
  reference: "book",
  attachment: "paperclip",
};

// langFormat returns the sentinel "Not has key" for unknown keys; fall back to
// the raw value so an unmapped status/verdict still reads sensibly.
const localizedOr = (key: string, fallback: string): string => {
  const value = langFormat(key);
  return value === "Not has key" ? fallback : value;
};

type BatchDetailProps = {
  assets: DataAssetRecord[];
  batch: DataBatchSummary | null;
  desktop: boolean;
  loading: boolean;
  recycleBin: boolean;
  sampleBusy: boolean;
  samples: DataSampleRecord[];
  verifyingId: string | null;
  onAddFiles: () => void;
  onAnalyze: () => void;
  onEditTags: () => void;
  onMethodChange: (method: DataBatchSummary["method"]) => void;
  onOpenTask: () => void;
  onRename: (name: string) => Promise<void>;
  onApplySampleSuggestions: (suggestions: SampleSuggestion[]) => Promise<void>;
  onAssignSampleAsset: (
    sampleId: string,
    assetId: string,
    role: SampleAssetBindingRecord["role"],
  ) => Promise<void>;
  onCreateSample: (name: string) => Promise<void>;
  onDeleteSample: (sample: DataSampleRecord) => Promise<void>;
  onRenameSample: (sample: DataSampleRecord, name: string) => Promise<void>;
  onUnassignSampleAsset: (
    sampleId: string,
    binding: SampleAssetBindingRecord,
  ) => Promise<void>;
  onVerify: (id: string) => void;
};

const BatchDetail = ({
  assets,
  batch,
  desktop,
  loading,
  recycleBin,
  sampleBusy,
  samples,
  verifyingId,
  onAddFiles,
  onAnalyze,
  onEditTags,
  onMethodChange,
  onOpenTask,
  onRename,
  onApplySampleSuggestions,
  onAssignSampleAsset,
  onCreateSample,
  onDeleteSample,
  onRenameSample,
  onUnassignSampleAsset,
  onVerify,
}: BatchDetailProps) => {
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(batch?.name ?? "");
  const [renameBusy, setRenameBusy] = useState(false);
  const [activeSection, setActiveSection] = useState<"files" | "samples">(
    "files",
  );

  useEffect(() => {
    setNameDraft(batch?.name ?? "");
    setRenaming(false);
  }, [batch?.id, batch?.name]);

  useEffect(() => {
    setActiveSection("files");
  }, [batch?.id]);

  const saveName = async () => {
    const name = nameDraft.trim();
    if (!batch || !name || name === batch.name) {
      setRenaming(false);
      return;
    }
    setRenameBusy(true);
    try {
      await onRename(name);
      setRenaming(false);
    } finally {
      setRenameBusy(false);
    }
  };

  return (
    <aside className="ibf-data-drive__detail">
      {batch ? (
        <>
          <div className="ibf-data-drive__detail-head">
            <div>
              <span>{langFormat("dataDrive.detail.eyebrow")}</span>
              {renaming ? (
                <div className="ibf-data-drive__rename-row">
                  <InputGroup
                    autoFocus
                    small
                    value={nameDraft}
                    onChange={(event) =>
                      setNameDraft(event.currentTarget.value)
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void saveName();
                      if (event.key === "Escape") setRenaming(false);
                    }}
                  />
                  <Button
                    minimal
                    small
                    icon="tick"
                    loading={renameBusy}
                    disabled={!nameDraft.trim()}
                    onClick={() => void saveName()}
                  />
                </div>
              ) : (
                <span className="ibf-data-drive__title-row">
                  <h2>{batch.name}</h2>
                  {!recycleBin ? (
                    <Button
                      minimal
                      small
                      icon="edit"
                      disabled={!desktop}
                      title={langFormat("dataDrive.rename")}
                      onClick={() => setRenaming(true)}
                    />
                  ) : null}
                </span>
              )}
            </div>
            <Tag minimal>{langFormat(`dataDrive.state.${batch.state}`)}</Tag>
          </div>
          <dl className="ibf-data-drive__facts">
            <div>
              <dt>{langFormat("dataDrive.detail.files")}</dt>
              <dd>{batch.assetCount}</dd>
            </div>
            <div>
              <dt>{langFormat("dataDrive.detail.samples")}</dt>
              <dd>{batch.sampleCount}</dd>
            </div>
            <div>
              <dt>{langFormat("dataDrive.detail.storage")}</dt>
              <dd>{langFormat("dataDrive.storage.managed")}</dd>
            </div>
            <div>
              <dt>{langFormat("dataDrive.detail.folder")}</dt>
              <dd>{batch.folderName ?? langFormat("dataDrive.folder.root")}</dd>
            </div>
          </dl>
          {!recycleBin ? (
            <label className="ibf-data-drive__detail-method">
              <span>{langFormat("dataDrive.import.method")}</span>
              <select
                value={batch.method}
                disabled={!desktop}
                onChange={(event) =>
                  onMethodChange(
                    event.currentTarget.value as DataBatchSummary["method"],
                  )
                }
              >
                {(
                  ["unknown", "sanger", "short_read", "long_read"] as const
                ).map((value) => (
                  <option key={value} value={value}>
                    {langFormat(
                      value === "unknown"
                        ? "dataDrive.method.unknown"
                        : `sequencingResults.method.${value}`,
                    )}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {batch.latestTaskId ? (
            <button
              type="button"
              className="ibf-data-drive__latest-task"
              onClick={onOpenTask}
            >
              <span>
                <Icon icon="history" size={13} />
                {langFormat("dataDrive.detail.latestTask")}
              </span>
              <Tag
                minimal
                intent={
                  batch.latestTaskStatus
                    ? (STATUS_INTENT[batch.latestTaskStatus] ?? "none")
                    : "none"
                }
              >
                {batch.latestTaskStatus
                  ? localizedOr(
                      `dataDrive.taskStatus.${batch.latestTaskStatus}`,
                      batch.latestTaskStatus,
                    )
                  : "—"}
              </Tag>
              {batch.latestVerdict ? (
                <Tag
                  minimal
                  intent={
                    VERDICT_INTENT[batch.latestVerdict.toLowerCase()] ?? "none"
                  }
                >
                  {localizedOr(
                    `dataDrive.verdict.${batch.latestVerdict.toLowerCase()}`,
                    batch.latestVerdict,
                  )}
                </Tag>
              ) : null}
            </button>
          ) : null}
          <div className="ibf-data-drive__detail-actions">
            {!recycleBin ? (
              <>
                <Button
                  small
                  icon="add"
                  disabled={!desktop}
                  onClick={onAddFiles}
                >
                  {langFormat("dataDrive.addFiles")}
                </Button>
                <Button
                  small
                  icon="tag"
                  disabled={!desktop}
                  onClick={onEditTags}
                >
                  {langFormat("dataDrive.tags.action")}
                </Button>
                <Button
                  small
                  intent="primary"
                  icon="series-add"
                  onClick={onAnalyze}
                >
                  {langFormat("dataDrive.bindAnalysis")}
                </Button>
              </>
            ) : null}
          </div>
          <div className="ibf-data-drive__detail-tabs" role="tablist">
            {(["files", "samples"] as const).map((section) => (
              <button
                aria-selected={activeSection === section}
                className={activeSection === section ? "is-active" : ""}
                key={section}
                role="tab"
                type="button"
                onClick={() => setActiveSection(section)}
              >
                {langFormat(`dataDrive.detail.tab.${section}`)}
                <span>
                  {section === "files" ? assets.length : samples.length}
                </span>
              </button>
            ))}
          </div>
          {activeSection === "files" ? (
            <section className="ibf-data-drive__asset-list">
              {assets.map((asset) => (
                <div key={asset.id} className="ibf-data-drive__asset-row">
                  <span className="ibf-data-drive__asset-icon">
                    <Icon
                      icon={KIND_ICON[asset.kind] ?? "document"}
                      size={15}
                    />
                  </span>
                  <span>
                    <strong title={asset.originalName}>
                      {asset.originalName}
                    </strong>
                    <small>
                      {asset.format.toUpperCase()} ·{" "}
                      {langFormat(`dataDrive.kind.${asset.kind}`)}
                    </small>
                  </span>
                  <Button
                    minimal
                    small
                    icon="confirm"
                    disabled={!desktop}
                    loading={verifyingId === asset.id}
                    title={langFormat("dataDrive.verifyObject")}
                    aria-label={langFormat("dataDrive.verifyObject")}
                    onClick={() => onVerify(asset.id)}
                  />
                </div>
              ))}
              {!assets.length && !loading ? (
                <p className="ibf-data-drive__asset-empty">
                  {langFormat("dataDrive.detail.assetEmpty")}
                </p>
              ) : null}
            </section>
          ) : (
            <BatchSamples
              assets={assets}
              batch={batch}
              busy={sampleBusy}
              samples={samples}
              onApplySuggestions={onApplySampleSuggestions}
              onAssign={onAssignSampleAsset}
              onCreate={onCreateSample}
              onDelete={onDeleteSample}
              onRename={onRenameSample}
              onUnassign={onUnassignSampleAsset}
            />
          )}
        </>
      ) : (
        <div className="ibf-data-drive__detail-empty">
          <Icon icon="hand-up" size={26} />
          <strong>{langFormat("dataDrive.detail.emptyTitle")}</strong>
          <span>{langFormat("dataDrive.detail.emptyDescription")}</span>
        </div>
      )}
    </aside>
  );
};

export default BatchDetail;
