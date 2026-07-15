import { Button, Icon, InputGroup, Spinner, Tag } from "@blueprintjs/core";
import { useEffect, useMemo, useState } from "react";

import { formatPercent } from "@/features/sequencing/ui/evidenceDisplay.js";
import { langFormat } from "@/lang";
import {
  type AnalysisArtifactRecord,
  type AnalysisTaskDetail,
  type AnalysisTaskRecord,
  dataDriveClient,
  type TaskInputRecord,
} from "@/services/tauri/dataDriveClient";

type ManagedTasksPanelProps = {
  history: { push: (path: string) => void };
  hasMore: boolean;
  initialTaskId: string | null;
  loading: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  tasks: AnalysisTaskRecord[];
};

type JsonObject = Record<string, unknown>;

const objectFromJson = (value: string): JsonObject => {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as JsonObject)
      : {};
  } catch {
    return {};
  }
};

const stringValue = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;

const numberValue = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const formatWhen = (value: string | null): string =>
  value ? value.replace("T", " ").slice(0, 16) : "—";

const statusIntent = (
  status: AnalysisTaskRecord["status"],
): "success" | "danger" | "warning" | "primary" | "none" => {
  if (status === "done") return "success";
  if (status === "failed") return "danger";
  if (status === "cancelled") return "warning";
  if (status === "running") return "primary";
  return "none";
};

const methodLabel = (method: AnalysisTaskRecord["method"]): string =>
  langFormat(
    method === "unknown"
      ? "tasksPage.method.unknown"
      : `sequencingResults.method.${method}`,
  );

const verdictIntent = (
  verdict: string | null,
): "success" | "danger" | "warning" | "none" => {
  if (verdict === "PASS") return "success";
  if (verdict === "FAIL") return "danger";
  if (verdict) return "warning";
  return "none";
};

const verdictLabel = (verdict: string | null): string => {
  if (verdict === "PASS") return langFormat("verify.verdict.pass");
  if (verdict === "FAIL") return langFormat("verify.verdict.fail");
  if (verdict === "BLOCKED") return langFormat("verify.verdict.blocked");
  if (verdict) return langFormat("verify.verdict.warn");
  return "—";
};

const roleLabel = (role: string): string =>
  role === "reference" || role === "read"
    ? langFormat(`tasksPage.managed.role.${role}`)
    : role;

const taskTitle = (task: AnalysisTaskRecord): string =>
  task.sourceBatchName ??
  (task.taskType === "sequencing_verify"
    ? langFormat("tasksPage.managed.type.sequencing")
    : task.taskType);

const InputRow = ({ input }: { input: TaskInputRecord }) => {
  const snapshot = objectFromJson(input.snapshotJson);
  const name = stringValue(snapshot.name) ?? input.sourceId;
  const format = stringValue(snapshot.format);
  const kind = stringValue(snapshot.kind);
  return (
    <div className="ibf-tasks__managed-input">
      <span className="ibf-tasks__managed-file-icon">
        <Icon
          icon={input.sourceKind === "sequence" ? "diagram-tree" : "document"}
        />
      </span>
      <span>
        <strong title={name}>{name}</strong>
        <small>
          {roleLabel(input.role)}
          {format ? ` · ${format.toUpperCase()}` : ""}
          {kind ? ` · ${kind}` : ""}
          {input.sourceVersion != null ? ` · v${input.sourceVersion}` : ""}
        </small>
      </span>
      <code title={input.checksum}>{input.checksum.slice(0, 12)}</code>
    </div>
  );
};

const ArtifactCard = ({
  artifact,
  index,
}: {
  artifact: AnalysisArtifactRecord;
  index: number;
}) => {
  const summary = objectFromJson(artifact.summaryJson);
  const evidence = objectFromJson(artifact.evidenceJson);
  const sampleName =
    stringValue(summary.sampleName) ??
    stringValue(summary.sampleKey) ??
    langFormat("tasksPage.managed.sample", { index: index + 1 });
  const verdict = stringValue(summary.verdict);
  const coverage = numberValue(evidence.coverage);
  const totalReads = numberValue(evidence.totalReads);
  const alignedReads = numberValue(evidence.alignedReads);
  const variantCount = numberValue(evidence.variantCount);
  const warningCount = Array.isArray(summary.warningCodes)
    ? summary.warningCodes.length
    : 0;
  return (
    <article className="ibf-tasks__artifact-card">
      <header>
        <strong>{sampleName}</strong>
        {verdict ? (
          <Tag minimal intent={verdictIntent(verdict)}>
            {verdictLabel(verdict)}
          </Tag>
        ) : null}
      </header>
      <dl>
        <div>
          <dt>{langFormat("tasksPage.col.coverage")}</dt>
          <dd>{coverage == null ? "—" : formatPercent(coverage)}</dd>
        </div>
        <div>
          <dt>{langFormat("tasksPage.record.reads")}</dt>
          <dd>
            {alignedReads == null || totalReads == null
              ? "—"
              : `${alignedReads}/${totalReads}`}
          </dd>
        </div>
        <div>
          <dt>{langFormat("tasksPage.col.variants")}</dt>
          <dd>{variantCount ?? "—"}</dd>
        </div>
        <div>
          <dt>{langFormat("tasksPage.managed.warnings")}</dt>
          <dd>{warningCount}</dd>
        </div>
      </dl>
      <small>{formatWhen(artifact.createdAt)}</small>
    </article>
  );
};

const ManagedTasksPanel = ({
  history,
  hasMore,
  initialTaskId,
  loading,
  loadingMore,
  onLoadMore,
  tasks,
}: ManagedTasksPanelProps) => {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [method, setMethod] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(initialTaskId);
  const [detail, setDetail] = useState<AnalysisTaskDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return tasks.filter((task) => {
      if (status !== "all" && task.status !== status) return false;
      if (method !== "all" && task.method !== method) return false;
      return (
        !needle ||
        taskTitle(task).toLocaleLowerCase().includes(needle) ||
        task.id.toLocaleLowerCase().includes(needle) ||
        task.taskType.toLocaleLowerCase().includes(needle)
      );
    });
  }, [method, query, status, tasks]);

  useEffect(() => {
    if (initialTaskId && tasks.some((task) => task.id === initialTaskId)) {
      setSelectedId(initialTaskId);
      return;
    }
    setSelectedId((current) =>
      filtered.some((task) => task.id === current)
        ? current
        : (filtered[0]?.id ?? null),
    );
  }, [filtered, initialTaskId, tasks]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return undefined;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    void dataDriveClient
      .getTask(selectedId)
      .then((record) => {
        if (!cancelled) setDetail(record);
      })
      .catch(() => {
        if (!cancelled) {
          setDetail(null);
          setDetailError(langFormat("tasksPage.managed.loadFailed"));
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  if (loading) {
    return (
      <div className="ibf-tasks__empty is-loading">
        <Spinner size={18} />
        <span>{langFormat("tasksPage.loading")}</span>
      </div>
    );
  }

  if (!tasks.length) {
    return (
      <div className="ibf-tasks__empty">
        <span className="ibf-tasks__empty-icon">
          <Icon icon="history" size={20} />
        </span>
        <div>
          <strong>{langFormat("tasksPage.managed.empty.title")}</strong>
          <p>{langFormat("tasksPage.managed.empty.body")}</p>
        </div>
        <Button
          intent="primary"
          icon="timeline-events"
          onClick={() => history.push("/data/sequencing")}
        >
          {langFormat("tasksPage.empty.action")}
        </Button>
      </div>
    );
  }

  return (
    <div className="ibf-tasks__body">
      <section className="ibf-tasks__list-pane">
        <div className="ibf-tasks__toolbar">
          <InputGroup
            leftIcon="search"
            placeholder={langFormat("tasksPage.managed.search")}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
          <label className="ibf-tasks__filter">
            <span>{langFormat("tasksPage.managed.status")}</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.currentTarget.value)}
            >
              {["all", "queued", "running", "done", "failed", "cancelled"].map(
                (value) => (
                  <option key={value} value={value}>
                    {langFormat(`tasksPage.managed.status.${value}`)}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="ibf-tasks__filter">
            <span>{langFormat("tasksPage.method.label")}</span>
            <select
              value={method}
              onChange={(event) => setMethod(event.currentTarget.value)}
            >
              {["all", "sanger", "short_read", "long_read", "unknown"].map(
                (value) => (
                  <option key={value} value={value}>
                    {value === "all"
                      ? langFormat("tasksPage.method.all")
                      : methodLabel(value as AnalysisTaskRecord["method"])}
                  </option>
                ),
              )}
            </select>
          </label>
        </div>
        <div className="ibf-tasks__summary">
          {langFormat("tasksPage.displayCount", {
            total: tasks.length,
            visible: filtered.length,
          })}
        </div>
        <div className="ibf-tasks__table is-managed" role="table">
          <div className="ibf-tasks__table-head" role="row">
            <span>{langFormat("tasksPage.managed.col.source")}</span>
            <span>{langFormat("tasksPage.managed.col.status")}</span>
            <span>{langFormat("tasksPage.col.verdict")}</span>
            <span>{langFormat("tasksPage.managed.col.outputs")}</span>
            <span>{langFormat("tasksPage.col.when")}</span>
          </div>
          {filtered.map((task) => (
            <button
              type="button"
              key={task.id}
              className={`ibf-tasks__row${selectedId === task.id ? " is-selected" : ""}`}
              role="row"
              onClick={() => setSelectedId(task.id)}
            >
              <span className="ibf-tasks__managed-source">
                <strong title={taskTitle(task)}>{taskTitle(task)}</strong>
                <small>
                  {methodLabel(task.method)} · {task.id.slice(0, 8)}
                </small>
              </span>
              <span>
                <Tag minimal intent={statusIntent(task.status)}>
                  {langFormat(`tasksPage.managed.status.${task.status}`)}
                </Tag>
              </span>
              <span>
                {task.latestVerdict ? (
                  <Tag minimal intent={verdictIntent(task.latestVerdict)}>
                    {verdictLabel(task.latestVerdict)}
                  </Tag>
                ) : (
                  "—"
                )}
              </span>
              <span>{task.artifactCount}</span>
              <span>{formatWhen(task.createdAt)}</span>
            </button>
          ))}
          {!filtered.length ? (
            <div className="ibf-tasks__table-empty">
              <Icon icon="search" />
              {langFormat("tasksPage.noMatch")}
            </div>
          ) : null}
          {hasMore ? (
            <Button
              minimal
              icon="more"
              loading={loadingMore}
              onClick={onLoadMore}
            >
              {langFormat("tasksPage.managed.loadMore")}
            </Button>
          ) : null}
        </div>
      </section>

      <aside className="ibf-tasks__detail">
        {detailLoading ? (
          <div className="ibf-tasks__detail-placeholder">
            <Spinner size={18} />
            {langFormat("tasksPage.managed.loadingDetail")}
          </div>
        ) : detailError ? (
          <div className="ibf-tasks__record-state is-error">{detailError}</div>
        ) : detail ? (
          <>
            <div className="ibf-tasks__detail-head">
              <div>
                <h2>{taskTitle(detail.task)}</h2>
                <span>{detail.task.id}</span>
              </div>
              {detail.sourceBatchId ? (
                <Button
                  small
                  icon="folder-open"
                  onClick={() =>
                    history.push(
                      `/data/sequencing?batchId=${encodeURIComponent(detail.sourceBatchId ?? "")}`,
                    )
                  }
                >
                  {langFormat("tasksPage.managed.openBatch")}
                </Button>
              ) : null}
            </div>
            <dl className="ibf-tasks__managed-facts">
              <div>
                <dt>{langFormat("tasksPage.managed.status")}</dt>
                <dd>
                  {langFormat(`tasksPage.managed.status.${detail.task.status}`)}
                </dd>
              </div>
              <div>
                <dt>{langFormat("tasksPage.method.label")}</dt>
                <dd>{methodLabel(detail.task.method)}</dd>
              </div>
              <div>
                <dt>{langFormat("tasksPage.managed.inputs")}</dt>
                <dd>{detail.inputs.length}</dd>
              </div>
              <div>
                <dt>{langFormat("tasksPage.managed.outputs")}</dt>
                <dd>{detail.artifacts.length}</dd>
              </div>
            </dl>
            {detail.task.rerunOf ? (
              <p className="ibf-tasks__managed-rerun">
                {langFormat("tasksPage.managed.rerunOf")}: {detail.task.rerunOf}
              </p>
            ) : null}
            <h3 className="ibf-tasks__history-title">
              {langFormat("tasksPage.managed.inputSnapshots")}
            </h3>
            <div className="ibf-tasks__managed-inputs">
              {detail.inputs.map((input) => (
                <InputRow input={input} key={input.id} />
              ))}
            </div>
            <h3 className="ibf-tasks__history-title">
              {langFormat("tasksPage.managed.artifacts")}
            </h3>
            <div className="ibf-tasks__artifact-list">
              {detail.artifacts.map((artifact, index) => (
                <ArtifactCard
                  artifact={artifact}
                  index={index}
                  key={artifact.id}
                />
              ))}
              {!detail.artifacts.length ? (
                <p className="ibf-tasks__record-empty">
                  {langFormat("tasksPage.managed.noArtifacts")}
                </p>
              ) : null}
            </div>
            <p className="ibf-tasks__managed-privacy">
              <Icon icon="shield" />
              {langFormat("tasksPage.managed.privacy")}
            </p>
          </>
        ) : (
          <div className="ibf-tasks__detail-placeholder">
            <Icon icon="select" />
            {langFormat("tasksPage.managed.select")}
          </div>
        )}
      </aside>
    </div>
  );
};

export default ManagedTasksPanel;
