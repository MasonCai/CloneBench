import { Button, Icon, InputGroup, Tag } from "@blueprintjs/core";
import { useEffect, useState } from "react";

import { langFormat } from "@/lang";
import type {
  DataAssetRecord,
  DataBatchSummary,
} from "@/services/tauri/dataDriveClient";

type BatchDetailProps = {
  assets: DataAssetRecord[];
  batch: DataBatchSummary | null;
  loading: boolean;
  recycleBin: boolean;
  verifyingId: string | null;
  onAddFiles: () => void;
  onAnalyze: () => void;
  onEditTags: () => void;
  onMethodChange: (method: DataBatchSummary["method"]) => void;
  onOpenTask: () => void;
  onRename: (name: string) => Promise<void>;
  onVerify: (id: string) => void;
};

const BatchDetail = ({
  assets,
  batch,
  loading,
  recycleBin,
  verifyingId,
  onAddFiles,
  onAnalyze,
  onEditTags,
  onMethodChange,
  onOpenTask,
  onRename,
  onVerify,
}: BatchDetailProps) => {
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(batch?.name ?? "");
  const [renameBusy, setRenameBusy] = useState(false);

  useEffect(() => {
    setNameDraft(batch?.name ?? "");
    setRenaming(false);
  }, [batch?.id, batch?.name]);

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
              <Tag minimal>{batch.latestTaskStatus ?? "—"}</Tag>
              {batch.latestVerdict ? (
                <Tag minimal>{batch.latestVerdict}</Tag>
              ) : null}
            </button>
          ) : null}
          <div className="ibf-data-drive__detail-actions">
            {!recycleBin ? (
              <>
                <Button small icon="add" onClick={onAddFiles}>
                  {langFormat("dataDrive.addFiles")}
                </Button>
                <Button small icon="tag" onClick={onEditTags}>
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
          <section className="ibf-data-drive__asset-list">
            <h3>{langFormat("dataDrive.detail.assetTitle")}</h3>
            {assets.map((asset) => (
              <div key={asset.id} className="ibf-data-drive__asset-row">
                <span className="ibf-data-drive__asset-icon">
                  <Icon
                    icon={
                      asset.kind === "raw_read" ? "timeline-events" : "document"
                    }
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
