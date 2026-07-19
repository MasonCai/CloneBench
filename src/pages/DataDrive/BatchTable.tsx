import { Button, Checkbox, Icon, Tag } from "@blueprintjs/core";

import { langFormat } from "@/lang";
import type { DataBatchSummary } from "@/services/tauri/dataDriveClient";

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = units[0];
  for (let index = 1; index < units.length && value >= 1024; index += 1) {
    value /= 1024;
    unit = units[index];
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${unit}`;
};

type BatchTableProps = {
  batches: DataBatchSummary[];
  hasMore: boolean;
  loading: boolean;
  selectedId: string | null;
  selectedIds: string[];
  onLoadMore: () => void;
  onSelect: (id: string) => void;
  onSelectionChange: (ids: string[]) => void;
};

const BatchTable = ({
  batches,
  hasMore,
  loading,
  selectedId,
  selectedIds,
  onLoadMore,
  onSelect,
  onSelectionChange,
}: BatchTableProps) => {
  const allSelected =
    batches.length > 0 &&
    batches.every((batch) => selectedIds.includes(batch.id));
  return (
    <section className="ibf-data-drive__table-panel">
      <div className="ibf-data-drive__table-head" role="row">
        <Checkbox
          checked={allSelected}
          indeterminate={!allSelected && selectedIds.length > 0}
          aria-label={langFormat("dataDrive.selectAll")}
          onChange={(event) =>
            onSelectionChange(
              event.currentTarget.checked
                ? batches.map((batch) => batch.id)
                : [],
            )
          }
        />
        <span>{langFormat("dataDrive.column.batch")}</span>
        <span>{langFormat("dataDrive.column.method")}</span>
        <span>{langFormat("dataDrive.column.contents")}</span>
        <span>{langFormat("dataDrive.column.size")}</span>
        <span>{langFormat("dataDrive.column.updated")}</span>
      </div>
      <div className="ibf-data-drive__rows">
        {batches.map((batch) => (
          <div
            key={batch.id}
            className={`ibf-data-drive__row${selectedId === batch.id ? " is-active" : ""}`}
            role="row"
            tabIndex={0}
            onClick={() => onSelect(batch.id)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ")
                onSelect(batch.id);
            }}
          >
            <Checkbox
              checked={selectedIds.includes(batch.id)}
              aria-label={langFormat("dataDrive.selectBatch", {
                name: batch.name,
              })}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) =>
                onSelectionChange(
                  event.currentTarget.checked
                    ? [...new Set([...selectedIds, batch.id])]
                    : selectedIds.filter((id) => id !== batch.id),
                )
              }
            />
            <span className="ibf-data-drive__batch-name">
              <span className="ibf-data-drive__batch-icon">
                <Icon icon="folder-close" size={15} />
              </span>
              <span>
                <strong>{batch.name}</strong>
                <small className="ibf-data-drive__batch-sub">
                  {/* Flag only the states that need action; "ready" stays quiet
                      so the eye lands on batches to triage. */}
                  {batch.state !== "ready" ? (
                    <span
                      className={`ibf-data-drive__state-pill is-${batch.state}`}
                    >
                      {langFormat(`dataDrive.state.${batch.state}`)}
                    </span>
                  ) : null}
                  <span className="ibf-data-drive__batch-tags">
                    {batch.tags.length
                      ? batch.tags.join(" · ")
                      : langFormat("dataDrive.tags.none")}
                  </span>
                </small>
              </span>
            </span>
            <span>
              <Tag minimal>
                {langFormat(
                  batch.method === "unknown"
                    ? "dataDrive.method.unknown"
                    : `sequencingResults.method.${batch.method}`,
                )}
              </Tag>
            </span>
            <span>
              {langFormat("dataDrive.contents", {
                files: batch.assetCount,
                samples: batch.sampleCount,
              })}
            </span>
            <span>{formatBytes(batch.totalBytes)}</span>
            <span>{batch.updatedAt.replace("T", " ").slice(0, 16)}</span>
          </div>
        ))}
      </div>
      {!batches.length && !loading ? (
        <div className="ibf-data-drive__empty-list">
          <Icon icon="folder-open" size={28} />
          <strong>{langFormat("dataDrive.empty.title")}</strong>
          <span>{langFormat("dataDrive.empty.description")}</span>
        </div>
      ) : null}
      {hasMore ? (
        <Button minimal loading={loading} onClick={onLoadMore}>
          {langFormat("dataDrive.loadMore")}
        </Button>
      ) : null}
    </section>
  );
};

export default BatchTable;
