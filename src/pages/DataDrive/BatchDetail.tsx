import { Button, Icon, Tag } from "@blueprintjs/core";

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
  onVerify,
}: BatchDetailProps) => (
  <aside className="ibf-data-drive__detail">
    {batch ? (
      <>
        <div className="ibf-data-drive__detail-head">
          <div>
            <span>{langFormat("dataDrive.detail.eyebrow")}</span>
            <h2>{batch.name}</h2>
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
        </dl>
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
                <strong title={asset.originalName}>{asset.originalName}</strong>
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

export default BatchDetail;
