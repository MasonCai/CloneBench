import { Button, Icon, InputGroup, Spinner, Tag } from "@blueprintjs/core";
import { useEffect, useMemo, useState } from "react";

import {
  singleReadResultForEditor,
  stageSequencingEditorHandoff,
} from "@/features/sequencing/editorHandoff.js";
import {
  parseReadsAndVerify,
  referenceFromLibrary,
} from "@/features/sequencing/parseSequencingFiles.js";
import { resolveTaskArtifactTopology } from "@/features/sequencing/taskArtifactReplay.js";
import { formatPercent } from "@/features/sequencing/ui/evidenceDisplay.js";
import type { VerifyResult } from "@/features/sequencing/ui/types";
import { sequenceChecksum } from "@/features/tools/resultArtifactContext.js";
import { langFormat } from "@/lang";
import {
  type AnalysisArtifactRecord,
  type AnalysisTaskDetail,
  type AnalysisTaskRecord,
  dataDriveClient,
  type TaskInputRecord,
} from "@/services/tauri/dataDriveClient";
import { libraryClient } from "@/services/tauri/libraryClient";

import { orderFrozenAssetInputs } from "../SequencingResults/taskRerunContract.js";

type ManagedTasksPanelProps = {
  // Preview runs read-only from demoDetails; desktop fetches live task detail.
  desktop: boolean;
  demoDetails?: Record<string, AnalysisTaskDetail>;
  history: { push: (path: string) => void };
  hasMore: boolean;
  initialTaskId: string | null;
  loading: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onTaskChanged: (task: AnalysisTaskRecord) => void;
  tasks: AnalysisTaskRecord[];
};

type JsonObject = Record<string, unknown>;

type ArtifactEditorCandidate = {
  input: TaskInputRecord;
  name: string;
};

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

const stringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is string => typeof item === "string" && Boolean(item),
      )
    : [];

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

const taskErrorLabel = (errorCode: string | null): string | null => {
  if (!errorCode) return null;
  if (errorCode === "app_interrupted") {
    return langFormat("tasksPage.managed.error.appInterrupted");
  }
  if (errorCode === "analysis_failed") {
    return langFormat("tasksPage.managed.error.analysisFailed");
  }
  return langFormat("tasksPage.managed.error.unknown", { code: errorCode });
};

const editorCandidates = (
  task: AnalysisTaskRecord,
  inputs: TaskInputRecord[],
  artifact: AnalysisArtifactRecord,
): ArtifactEditorCandidate[] => {
  const summary = objectFromJson(artifact.summaryJson);
  const selected = new Set(stringArray(summary.selectedAssetIds));
  if (!selected.size) return [];
  return inputs.flatMap((input) => {
    if (input.sourceKind !== "asset" || !selected.has(input.sourceId)) {
      return [];
    }
    const snapshot = objectFromJson(input.snapshotJson);
    const kind = stringValue(snapshot.kind);
    // The current deterministic editor projection supports one Sanger read or
    // one consensus sequence. Raw short/long-read datasets stay in Tasks/Data;
    // they must never be loaded wholesale into OVE.
    if (task.method !== "sanger" && kind !== "consensus") return [];
    return [
      {
        input,
        name: stringValue(snapshot.name) ?? input.sourceId,
      },
    ];
  });
};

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
  candidates,
  index,
  openingSourceId,
  onOpenInEditor,
}: {
  artifact: AnalysisArtifactRecord;
  candidates: ArtifactEditorCandidate[];
  index: number;
  openingSourceId: string | null;
  onOpenInEditor: (
    artifact: AnalysisArtifactRecord,
    candidate: ArtifactEditorCandidate,
  ) => void;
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
  const capturedSources = stringArray(summary.selectedAssetIds);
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
      {candidates.length > 0 ? (
        <div className="ibf-tasks__artifact-actions">
          <span>{langFormat("tasksPage.managed.editor.choose")}</span>
          {candidates.map((candidate) => (
            <Button
              key={candidate.input.sourceId}
              minimal
              small
              icon="comparison"
              loading={openingSourceId === candidate.input.sourceId}
              disabled={openingSourceId !== null}
              title={candidate.name}
              onClick={() => onOpenInEditor(artifact, candidate)}
            >
              {candidate.name}
            </Button>
          ))}
        </div>
      ) : (
        <p className="ibf-tasks__artifact-editor-note">
          {langFormat(
            capturedSources.length > 0
              ? "tasksPage.managed.editor.rawUnsupported"
              : "tasksPage.managed.editor.legacy",
          )}
        </p>
      )}
      <small>{formatWhen(artifact.createdAt)}</small>
    </article>
  );
};

const ManagedTasksPanel = ({
  desktop,
  demoDetails,
  history,
  hasMore,
  initialTaskId,
  loading,
  loadingMore,
  onLoadMore,
  onTaskChanged,
  tasks,
}: ManagedTasksPanelProps) => {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [method, setMethod] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(initialTaskId);
  const [detail, setDetail] = useState<AnalysisTaskDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [openingSourceId, setOpeningSourceId] = useState<string | null>(null);
  const [actionPending, setActionPending] = useState(false);

  const cancelQueuedTask = async () => {
    if (!desktop) return;
    if (!detail || detail.task.status !== "queued" || actionPending) return;
    setActionPending(true);
    try {
      await dataDriveClient.cancelTask(detail.task.id);
      const next = await dataDriveClient.getTask(detail.task.id);
      setDetail(next);
      onTaskChanged(next.task);
      window.toastr?.success?.(langFormat("tasksPage.managed.cancelledNotice"));
    } catch {
      window.toastr?.error?.(langFormat("tasksPage.managed.actionFailed"));
    } finally {
      setActionPending(false);
    }
  };

  const rerunTask = () => {
    if (!detail?.sourceBatchId || actionPending) return;
    const query = new URLSearchParams({
      batchId: detail.sourceBatchId,
      rerunTaskId: detail.task.id,
    });
    history.push(`/tasks/new/sequencing?${query.toString()}`);
  };

  const exactRerunAvailable = (() => {
    if (!detail?.sourceBatchId) return false;
    try {
      orderFrozenAssetInputs(
        detail.inputs.filter((input) => input.sourceKind === "asset"),
      );
      return true;
    } catch {
      return false;
    }
  })();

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
    if (!desktop) {
      setDetail(demoDetails?.[selectedId] ?? null);
      setDetailLoading(false);
      setDetailError(null);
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
  }, [selectedId, desktop, demoDetails]);

  const openArtifactInEditor = async (
    artifact: AnalysisArtifactRecord,
    candidate: ArtifactEditorCandidate,
  ) => {
    if (!detail || openingSourceId) return;
    const referenceInput = detail.inputs.find(
      (input) => input.sourceKind === "sequence" && input.role === "reference",
    );
    if (!referenceInput || referenceInput.sourceVersion == null) {
      window.toastr?.error?.(
        langFormat("tasksPage.managed.editor.referenceUnavailable"),
      );
      return;
    }

    setOpeningSourceId(candidate.input.sourceId);
    try {
      const [reference, managedFile] = await Promise.all([
        libraryClient.get(referenceInput.sourceId),
        dataDriveClient.readAsset(candidate.input.sourceId),
      ]);
      const referenceSnapshot = objectFromJson(referenceInput.snapshotJson);
      if (
        reference.version !== referenceInput.sourceVersion ||
        reference.checksum !== referenceInput.checksum ||
        (typeof referenceSnapshot.circular === "boolean" &&
          reference.circular !== referenceSnapshot.circular)
      ) {
        throw new Error(langFormat("tasksPage.managed.editor.referenceStale"));
      }
      if (
        managedFile.asset.id !== candidate.input.sourceId ||
        managedFile.asset.checksum !== candidate.input.checksum
      ) {
        throw new Error(langFormat("tasksPage.managed.editor.sourceChanged"));
      }
      const replayTopology = resolveTaskArtifactTopology({
        currentCircular: reference.circular,
        evidenceJson: artifact.evidenceJson,
        taskParamsJson: detail.task.paramsJson,
      });
      if (!replayTopology.ok) {
        throw new Error(
          langFormat(
            replayTopology.reason === "editor_topology_mismatch"
              ? "tasksPage.managed.editor.topologyMismatch"
              : replayTopology.reason === "engine_version_mismatch"
                ? "tasksPage.managed.editor.engineMismatch"
                : "tasksPage.managed.editor.topologyUnavailable",
          ),
        );
      }

      const file = {
        content: new File(
          [Uint8Array.from(managedFile.bytes)],
          managedFile.asset.originalName,
        ),
        name: managedFile.asset.originalName,
      };
      const replay = (await parseReadsAndVerify(
        referenceFromLibrary({
          circular: replayTopology.circular,
          name: reference.name,
          sequence: reference.sequence,
        }),
        [file],
        { circular: replayTopology.circular },
      )) as VerifyResult;
      if (replay.importReport.blocked) {
        throw new Error(langFormat("tasksPage.managed.editor.sourceBlocked"));
      }
      if (replay.reads.length !== 1) {
        throw new Error(
          langFormat("tasksPage.managed.editor.multipleSequences"),
        );
      }
      if (replay.reads[0]?.aligned !== true) {
        throw new Error(langFormat("tasksPage.managed.editor.unaligned"));
      }

      const projected = singleReadResultForEditor(replay, 0);
      const summary = objectFromJson(artifact.summaryJson);
      const sampleName =
        stringValue(summary.sampleName) ?? stringValue(summary.sampleKey);
      const returnPath = `/tasks?taskId=${encodeURIComponent(detail.task.id)}`;
      const token = stageSequencingEditorHandoff({
        inputFiles: [
          {
            bytes: managedFile.asset.byteSize,
            name: managedFile.asset.originalName,
            role: "read",
          },
        ],
        referenceChecksum: sequenceChecksum(reference.sequence),
        referenceCircular: replayTopology.circular,
        referenceSequence: reference.sequence,
        result: projected,
        sequenceId: reference.id,
        sequenceVersion: reference.version,
        source: {
          artifactId: artifact.id,
          fileName: managedFile.asset.originalName,
          returnPath,
          sampleId: artifact.sampleId,
          sampleName,
          taskId: detail.task.id,
        },
      });
      history.push(
        `/editor/${encodeURIComponent(reference.id)}?panel=verify&sequencingHandoff=${encodeURIComponent(token)}`,
      );
    } catch (error) {
      window.toastr?.error?.(
        error instanceof Error
          ? error.message
          : langFormat("tasksPage.managed.editor.openFailed"),
      );
    } finally {
      setOpeningSourceId(null);
    }
  };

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
              <div className="ibf-tasks__detail-actions">
                {detail.task.status === "queued" ? (
                  <Button
                    small
                    icon="stop"
                    loading={actionPending}
                    onClick={() => void cancelQueuedTask()}
                  >
                    {langFormat("tasksPage.managed.cancel")}
                  </Button>
                ) : null}
                {detail.sourceBatchId &&
                ["done", "failed", "cancelled"].includes(detail.task.status) ? (
                  <Button
                    small
                    intent={
                      detail.task.status === "failed" ? "primary" : "none"
                    }
                    icon="repeat"
                    disabled={!exactRerunAvailable}
                    title={
                      exactRerunAvailable
                        ? undefined
                        : langFormat("tasksPage.managed.rerunUnavailableLegacy")
                    }
                    onClick={rerunTask}
                  >
                    {langFormat("tasksPage.managed.rerun")}
                  </Button>
                ) : null}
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
            </div>
            {taskErrorLabel(detail.task.errorCode) ? (
              <div className="ibf-tasks__record-state is-error">
                <Icon icon="warning-sign" />
                {taskErrorLabel(detail.task.errorCode)}
              </div>
            ) : null}
            {detail.sourceBatchId &&
            ["done", "failed", "cancelled"].includes(detail.task.status) &&
            !exactRerunAvailable ? (
              <p className="ibf-tasks__managed-rerun">
                {langFormat("tasksPage.managed.rerunUnavailableLegacy")}
              </p>
            ) : null}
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
                  candidates={editorCandidates(
                    detail.task,
                    detail.inputs,
                    artifact,
                  )}
                  index={index}
                  key={artifact.id}
                  openingSourceId={openingSourceId}
                  onOpenInEditor={(selectedArtifact, candidate) =>
                    void openArtifactInEditor(selectedArtifact, candidate)
                  }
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
