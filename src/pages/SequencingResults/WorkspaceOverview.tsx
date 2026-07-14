import "./workspaceOverview.css";

import { Button, Checkbox, Icon, InputGroup, Tag } from "@blueprintjs/core";
import { useEffect, useState } from "react";

import { formatNumber } from "@/features/sequencing/ui/evidenceDisplay.js";
import type { VerifyResult } from "@/features/sequencing/ui/types";
import {
  matchesWorkspaceFileFilter,
  sortWorkspaceRows,
  WORKSPACE_FILE_FILTER,
  WORKSPACE_FILE_SORT,
  WORKSPACE_FILE_TYPE,
  workspaceFileTypeKey,
} from "@/features/sequencing/workspaceFileList.js";
import { langFormat } from "@/lang";

type RunStatus = "idle" | "running" | "done" | "error";
type FileFilter =
  | "all"
  | "attention"
  | "consensus"
  | "raw"
  | "reference"
  | "sanger";
type FileSort = "imported" | "name" | "size" | "state" | "type";
type FileState = "aligned" | "difference" | "queued" | "reference" | "review";

type WorkspaceFile = {
  bytes?: number;
  name: string;
};

type WorkspaceRow = WorkspaceFile & {
  fileType: string;
  id: string;
  readIndex?: number;
  reference: boolean;
  role: string;
  state: FileState;
};

type WorkspaceOverviewProps = {
  hasReference: boolean;
  libraryReference: boolean;
  onRemoveFiles: (selection: {
    readIndexes: number[];
    reference: boolean;
  }) => void;
  reads: WorkspaceFile[];
  reference: WorkspaceFile | null;
  result: VerifyResult | null;
  status: RunStatus;
  warningCount: number;
};

const formatBytes = (bytes?: number): string => {
  if (typeof bytes !== "number") return "—";
  if (bytes < 1024) return `${formatNumber(bytes)} B`;
  const compact = (value: number) => value.toFixed(1).replace(/\.0$/, "");
  if (bytes < 1024 * 1024) return `${compact(bytes / 1024)} KB`;
  return `${compact(bytes / (1024 * 1024))} MB`;
};

const stateKey = (state: FileState): string =>
  `sequencingResults.fileState.${state}`;

const WorkspaceOverview = ({
  hasReference,
  libraryReference,
  onRemoveFiles,
  reads,
  reference,
  result,
  status,
  warningCount,
}: WorkspaceOverviewProps) => {
  const [fileFilter, setFileFilter] = useState<FileFilter>("all");
  const [fileSort, setFileSort] = useState<FileSort>("imported");
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [visibleLimit, setVisibleLimit] = useState(100);
  const hasReads = reads.length > 0;
  const resultIsCurrent = status !== "running";
  const hasDifferences = Boolean(
    resultIsCurrent &&
      result &&
      !result.importReport.blocked &&
      result.verdict === "FAIL",
  );
  const needsReview = Boolean(
    resultIsCurrent &&
      result &&
      !hasDifferences &&
      (result.importReport.blocked ||
        result.verdict !== "PASS" ||
        warningCount > 0 ||
        result.reads.some((read) => !read.aligned)),
  );
  const inboxCounts = {
    binding: hasReads && !hasReference ? 1 : 0,
    ready: hasReads && hasReference && !result && status !== "running" ? 1 : 0,
    review: needsReview ? 1 : 0,
    differences: hasDifferences ? 1 : 0,
  };

  let nextStepKey = "sequencingResults.nextStep.import";
  if (status === "running") {
    nextStepKey = "sequencingResults.nextStep.running";
  } else if (hasReads && !hasReference) {
    nextStepKey = "sequencingResults.nextStep.bind";
  } else if (hasReference && !hasReads) {
    nextStepKey = "sequencingResults.nextStep.addReads";
  } else if (hasReference && hasReads && !result) {
    nextStepKey = "sequencingResults.nextStep.run";
  } else if (result?.importReport.blocked) {
    nextStepKey = "sequencingResults.nextStep.fix";
  } else if (hasDifferences) {
    nextStepKey = "sequencingResults.nextStep.reviewDifferences";
  } else if (needsReview) {
    nextStepKey = "sequencingResults.nextStep.review";
  } else if (result && libraryReference) {
    nextStepKey = "sequencingResults.nextStep.saveOrOpen";
  } else if (result) {
    nextStepKey = "sequencingResults.nextStep.complete";
  }

  const readState = (index: number): FileState => {
    if (status === "running") return "queued";
    if (result?.importReport.blocked) return "review";
    // One source file can expand to several parsed records. In that case a
    // source-level status would be misleading, so keep it explicitly reviewable.
    if (result && reads.length !== result.reads.length) return "review";
    const read = result?.reads[index];
    if (!read) return "queued";
    if (!read.aligned) return "review";
    if (read.variants.length > 0) return "difference";
    return "aligned";
  };

  const rows: WorkspaceRow[] = [];
  if (hasReference) {
    rows.push({
      bytes: reference?.bytes,
      fileType: workspaceFileTypeKey(reference?.name ?? "", libraryReference),
      id: "reference",
      name:
        reference?.name ??
        langFormat("sequencingResults.batch.referenceSelected"),
      reference: true,
      role: "sequencingResults.fileRole.reference",
      state: "reference",
    });
  }
  reads.forEach((read, index) => {
    rows.push({
      ...read,
      fileType: workspaceFileTypeKey(read.name),
      id: `read-${index}`,
      readIndex: index,
      reference: false,
      role: "sequencingResults.fileRole.result",
      state: readState(index),
    });
  });

  const rowIdentity = rows.map((row) => `${row.id}:${row.name}`).join("|");
  useEffect(() => {
    setSelectedIds([]);
  }, [rowIdentity]);
  useEffect(() => {
    setVisibleLimit(100);
  }, [fileFilter, fileSort, query, rowIdentity]);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredRows = sortWorkspaceRows(
    rows.filter((row) => {
      if (!matchesWorkspaceFileFilter(row, fileFilter)) return false;
      if (!normalizedQuery) return true;
      return [row.name, langFormat(row.role), langFormat(row.fileType)]
        .join(" ")
        .toLocaleLowerCase()
        .includes(normalizedQuery);
    }),
    fileSort,
  ) as WorkspaceRow[];
  const displayedRows = filteredRows.slice(0, visibleLimit);

  const selectedRows = rows.filter((row) => selectedIds.includes(row.id));
  const allVisibleSelected =
    displayedRows.length > 0 &&
    displayedRows.every((row) => selectedIds.includes(row.id));
  const someVisibleSelected = displayedRows.some((row) =>
    selectedIds.includes(row.id),
  );

  const removeRows = (selected: WorkspaceRow[]) => {
    if (selected.length === 0) return;
    onRemoveFiles({
      readIndexes: selected.flatMap((row) =>
        typeof row.readIndex === "number" ? [row.readIndex] : [],
      ),
      reference: selected.some((row) => row.reference),
    });
    setSelectedIds([]);
  };

  const toggleVisibleRows = () => {
    const visibleIds = displayedRows.map((row) => row.id);
    setSelectedIds((current) =>
      allVisibleSelected
        ? current.filter((id) => !visibleIds.includes(id))
        : Array.from(new Set([...current, ...visibleIds])),
    );
  };

  return (
    <div className="ibf-seq-overview">
      <section
        className="ibf-seq-overview__inbox"
        aria-label={langFormat("sequencingResults.inbox.title")}
      >
        <div className="ibf-seq-overview__inbox-title">
          <Icon icon="inbox" size={14} />
          <strong>{langFormat("sequencingResults.inbox.title")}</strong>
        </div>
        <div className="ibf-seq-overview__inbox-status is-binding">
          <span>{langFormat("sequencingResults.inbox.binding")}</span>
          <strong>{inboxCounts.binding}</strong>
        </div>
        <div className="ibf-seq-overview__inbox-status is-ready">
          <span>{langFormat("sequencingResults.inbox.ready")}</span>
          <strong>{inboxCounts.ready}</strong>
        </div>
        <div className="ibf-seq-overview__inbox-status is-review">
          <span>{langFormat("sequencingResults.inbox.review")}</span>
          <strong>{inboxCounts.review}</strong>
        </div>
        <div className="ibf-seq-overview__inbox-status is-difference">
          <span>{langFormat("sequencingResults.inbox.differences")}</span>
          <strong>{inboxCounts.differences}</strong>
        </div>
      </section>

      <section className="ibf-seq-overview__batch">
        <div className="ibf-seq-overview__batch-heading">
          <div>
            <h2>{langFormat("sequencingResults.batch.title")}</h2>
            <p>{langFormat("sequencingResults.batch.subtitle")}</p>
          </div>
          <span className="ibf-seq-overview__batch-count">
            {langFormat("sequencingResults.batch.displayCount", {
              matching: filteredRows.length,
              total: rows.length,
              visible: displayedRows.length,
            })}
          </span>
        </div>

        <div className="ibf-seq-overview__toolbar">
          <InputGroup
            leftIcon="search"
            placeholder={langFormat("sequencingResults.batch.search")}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
          <label className="ibf-seq-overview__filter">
            <span>{langFormat("sequencingResults.batch.filter.label")}</span>
            <select
              value={fileFilter}
              onChange={(event) =>
                setFileFilter(event.currentTarget.value as FileFilter)
              }
            >
              {(
                [
                  WORKSPACE_FILE_FILTER.ALL,
                  WORKSPACE_FILE_FILTER.REFERENCE,
                  WORKSPACE_FILE_FILTER.SANGER,
                  WORKSPACE_FILE_FILTER.CONSENSUS,
                  WORKSPACE_FILE_FILTER.RAW,
                  WORKSPACE_FILE_FILTER.ATTENTION,
                ] as FileFilter[]
              ).map((filter) => (
                <option key={filter} value={filter}>
                  {langFormat(`sequencingResults.batch.filter.${filter}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="ibf-seq-overview__filter">
            <span>{langFormat("sequencingResults.batch.sort.label")}</span>
            <select
              value={fileSort}
              onChange={(event) =>
                setFileSort(event.currentTarget.value as FileSort)
              }
            >
              {(
                [
                  WORKSPACE_FILE_SORT.IMPORTED,
                  WORKSPACE_FILE_SORT.NAME,
                  WORKSPACE_FILE_SORT.TYPE,
                  WORKSPACE_FILE_SORT.SIZE,
                  WORKSPACE_FILE_SORT.STATE,
                ] as FileSort[]
              ).map((sort) => (
                <option key={sort} value={sort}>
                  {langFormat(`sequencingResults.batch.sort.${sort}`)}
                </option>
              ))}
            </select>
          </label>
          <div className="ibf-seq-overview__selection-actions">
            <span>
              {langFormat("sequencingResults.batch.selected", {
                count: selectedRows.length,
              })}
            </span>
            <Button
              minimal
              small
              icon="trash"
              intent="danger"
              disabled={selectedRows.length === 0 || status === "running"}
              onClick={() => removeRows(selectedRows)}
            >
              {langFormat("sequencingResults.batch.removeSelected")}
            </Button>
          </div>
        </div>

        <div className="ibf-seq-overview__table" role="table">
          <div className="ibf-seq-overview__table-head" role="row">
            <Checkbox
              checked={allVisibleSelected}
              indeterminate={!allVisibleSelected && someVisibleSelected}
              aria-label={langFormat("sequencingResults.batch.selectVisible")}
              disabled={displayedRows.length === 0}
              onChange={toggleVisibleRows}
            />
            <span>{langFormat("sequencingResults.batch.col.file")}</span>
            <span>{langFormat("sequencingResults.batch.col.type")}</span>
            <span>{langFormat("sequencingResults.batch.col.size")}</span>
            <span>{langFormat("sequencingResults.batch.col.status")}</span>
            <span aria-hidden="true" />
          </div>
          <div className="ibf-seq-overview__table-body">
            {displayedRows.map((row) => (
              <div
                className={`ibf-seq-overview__table-row${selectedIds.includes(row.id) ? " is-selected" : ""}`}
                key={row.id}
                role="row"
              >
                <Checkbox
                  checked={selectedIds.includes(row.id)}
                  aria-label={langFormat("sequencingResults.batch.selectFile", {
                    name: row.name,
                  })}
                  onChange={() =>
                    setSelectedIds((current) =>
                      current.includes(row.id)
                        ? current.filter((id) => id !== row.id)
                        : [...current, row.id],
                    )
                  }
                />
                <div className="ibf-seq-overview__file-name">
                  <span
                    className={`ibf-seq-overview__file-icon${row.reference ? " is-reference" : ""}`}
                  >
                    <Icon
                      icon={
                        row.reference && libraryReference
                          ? "database"
                          : row.fileType === WORKSPACE_FILE_TYPE.SANGER
                            ? "pulse"
                            : "document"
                      }
                      size={14}
                    />
                  </span>
                  <span>
                    <strong title={row.name}>{row.name}</strong>
                    <small>{langFormat(row.role)}</small>
                  </span>
                </div>
                <span className="ibf-seq-overview__file-type">
                  {langFormat(row.fileType)}
                </span>
                <span className="ibf-seq-overview__file-size">
                  {formatBytes(row.bytes)}
                </span>
                <Tag
                  minimal
                  className={`ibf-seq-overview__file-state is-${row.state}`}
                >
                  {langFormat(stateKey(row.state))}
                </Tag>
                <Button
                  minimal
                  small
                  icon="cross"
                  disabled={status === "running"}
                  aria-label={langFormat("sequencingResults.batch.removeFile", {
                    name: row.name,
                  })}
                  onClick={() => removeRows([row])}
                />
              </div>
            ))}
            {filteredRows.length === 0 ? (
              <div className="ibf-seq-overview__table-empty">
                <Icon
                  icon={rows.length === 0 ? "import" : "search"}
                  size={18}
                />
                <strong>
                  {langFormat(
                    rows.length === 0
                      ? "sequencingResults.batch.empty"
                      : "sequencingResults.batch.noMatch",
                  )}
                </strong>
                <span>
                  {langFormat(
                    rows.length === 0
                      ? "sequencingResults.batch.emptyHint"
                      : "sequencingResults.batch.noMatchHint",
                  )}
                </span>
              </div>
            ) : null}
            {displayedRows.length < filteredRows.length ? (
              <div className="ibf-seq-overview__load-more">
                <Button
                  minimal
                  icon="chevron-down"
                  onClick={() => setVisibleLimit((current) => current + 100)}
                >
                  {langFormat("sequencingResults.batch.loadMore", {
                    count: Math.min(
                      100,
                      filteredRows.length - displayedRows.length,
                    ),
                  })}
                </Button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="ibf-seq-overview__next-step">
          <Icon icon="direction-right" size={15} />
          <div>
            <strong>{langFormat("sequencingResults.nextStep.title")}</strong>
            <span>{langFormat(nextStepKey)}</span>
          </div>
        </div>
      </section>
    </div>
  );
};

export default WorkspaceOverview;
