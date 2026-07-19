import "./style.css";

import { Button, Icon, InputGroup, Tag } from "@blueprintjs/core";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import SideRail from "@/components/SideRail";
import {
  filterTaskRows,
  TASK_METHOD_FILTER,
  TASK_TIME_FILTER,
} from "@/features/sequencing/taskHistoryFilters.js";
import {
  formatNumber,
  formatPercent,
} from "@/features/sequencing/ui/evidenceDisplay.js";
import { langFormat } from "@/lang";
import {
  type AnalysisTaskRecord,
  dataDriveClient,
} from "@/services/tauri/dataDriveClient";
import {
  isTauri,
  type LatestVerificationStatus,
  libraryClient,
  type SequenceSummary,
  type VerificationRecord,
  type VerificationRecordSummary,
} from "@/services/tauri/libraryClient";

import {
  DEMO_MANAGED_DETAILS,
  DEMO_MANAGED_TASKS,
  DEMO_SAVED_RECORD_DETAILS,
  DEMO_SAVED_RECORDS,
  DEMO_SAVED_ROWS,
} from "./demoTasks";
import ManagedTasksPanel from "./ManagedTasksPanel";
import VerificationRecordDetail from "./VerificationRecordDetail";

// The Tasks workspace separates durable managed runs (immutable asset/sequence
// inputs plus sample-scoped artifacts) from older saved sequence evidence.
// Both remain local and auditable; the second mode preserves the existing
// sequence/version history contract from docs/DATA_TASKS_TOOLS_IA.md §6.

type TasksProps = {
  history: { push: (path: string) => void };
  location?: { search?: string };
};
type TaskMode = "managed" | "saved";
type VerdictFilter = "all" | "PASS" | "FAIL" | "WARN" | "BLOCKED";
type TimeFilter = "all" | "day" | "week" | "month";
type MethodFilter = "all" | "sanger" | "short_read" | "long_read" | "unknown";

type TaskRow = {
  sequence: SequenceSummary;
  status: LatestVerificationStatus;
};

const verdictKey = (verdict: string | null): string => {
  if (verdict === "PASS") return "verify.verdict.pass";
  if (verdict === "FAIL") return "verify.verdict.fail";
  if (verdict === "BLOCKED") return "verify.verdict.blocked";
  if (verdict) return "verify.verdict.warn";
  return "tasksPage.verdict.none";
};

const verdictClass = (verdict: string | null): string => {
  if (verdict === "PASS") return "pass";
  if (verdict === "FAIL") return "fail";
  if (verdict === "BLOCKED") return "blocked";
  if (verdict) return "warn";
  return "idle";
};

const taskMethodKey = (method: string | null): string =>
  ["sanger", "short_read", "long_read"].includes(method ?? "")
    ? `sequencingResults.method.${method}`
    : "tasksPage.method.unknown";

const formatWhen = (value: string | null): string =>
  value ? value.replace("T", " ").slice(0, 16) : "—";

const Tasks = ({ history, location }: TasksProps) => {
  const desktopRuntime = isTauri();
  const initialTaskId = useMemo(
    () => new URLSearchParams(location?.search ?? "").get("taskId"),
    [location?.search],
  );
  const [activeMode, setActiveMode] = useState<TaskMode>("managed");
  const [managedTasks, setManagedTasks] = useState<AnalysisTaskRecord[]>([]);
  const [managedLoading, setManagedLoading] = useState(desktopRuntime);
  const [managedHasMore, setManagedHasMore] = useState(false);
  const [managedLoadingMore, setManagedLoadingMore] = useState(false);
  const [loading, setLoading] = useState(desktopRuntime);
  const [rows, setRows] = useState<TaskRow[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<VerdictFilter>("all");
  const [methodFilter, setMethodFilter] = useState<MethodFilter>("all");
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [history_, setHistory] = useState<VerificationRecordSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [recordDetail, setRecordDetail] = useState<VerificationRecord | null>(
    null,
  );
  const [recordLoading, setRecordLoading] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);

  const replaceManagedTask = useCallback((task: AnalysisTaskRecord) => {
    setManagedTasks((current) =>
      current.map((item) => (item.id === task.id ? task : item)),
    );
  }, []);

  useEffect(() => {
    if (initialTaskId) setActiveMode("managed");
  }, [initialTaskId]);

  useEffect(() => {
    if (!desktopRuntime) {
      // Browser preview: populate the managed runs so the workspace reads as a
      // real analysis history instead of a "needs desktop" wall.
      setManagedTasks(DEMO_MANAGED_TASKS);
      setManagedHasMore(false);
      setManagedLoading(false);
      return undefined;
    }
    let cancelled = false;
    setManagedLoading(true);
    void dataDriveClient
      .listTasks(200, 0)
      .then((tasks) => {
        if (!cancelled) {
          setManagedTasks(tasks);
          setManagedHasMore(tasks.length === 200);
        }
      })
      .catch(() => {
        if (!cancelled) setManagedTasks([]);
      })
      .finally(() => {
        if (!cancelled) setManagedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [desktopRuntime]);

  useEffect(() => {
    if (!desktopRuntime) {
      setRows(DEMO_SAVED_ROWS);
      setSelectedId(
        (current) => current ?? DEMO_SAVED_ROWS[0]?.sequence.id ?? null,
      );
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const sequences = await libraryClient.list({
          limit: 500,
          sort: "recent",
        });
        const statuses = await libraryClient.listLatestVerificationStatuses(
          sequences.map((sequence) => sequence.id),
        );
        const statusById = new Map(
          statuses.map((status) => [status.sequenceId, status]),
        );
        // A "task" is a sequence that has at least one saved verification run.
        const next = sequences.flatMap((sequence) => {
          const status = statusById.get(sequence.id);
          return status && status.recordId ? [{ sequence, status }] : [];
        });
        if (!cancelled) {
          setRows(next);
          setSelectedId((current) => current ?? next[0]?.sequence.id ?? null);
        }
      } catch {
        if (!cancelled) setRows([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [desktopRuntime]);

  useEffect(() => {
    if (!selectedId) {
      setHistory([]);
      setSelectedRecordId(null);
      setRecordDetail(null);
      return undefined;
    }
    if (!desktopRuntime) {
      const records = DEMO_SAVED_RECORDS[selectedId] ?? [];
      setHistory(records);
      setSelectedRecordId(records[0]?.id ?? null);
      setHistoryLoading(false);
      return undefined;
    }
    let cancelled = false;
    void (async () => {
      setHistoryLoading(true);
      setSelectedRecordId(null);
      setRecordDetail(null);
      try {
        const records = await libraryClient.listVerificationRecords(selectedId);
        if (!cancelled) {
          setHistory(records);
          setSelectedRecordId(records[0]?.id ?? null);
        }
      } catch {
        if (!cancelled) {
          setHistory([]);
          setSelectedRecordId(null);
        }
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, desktopRuntime]);

  useEffect(() => {
    if (!selectedRecordId) {
      setRecordDetail(null);
      setRecordError(null);
      setRecordLoading(false);
      return undefined;
    }
    if (!desktopRuntime) {
      setRecordDetail(DEMO_SAVED_RECORD_DETAILS[selectedRecordId] ?? null);
      setRecordError(null);
      setRecordLoading(false);
      return undefined;
    }
    let cancelled = false;
    void (async () => {
      setRecordLoading(true);
      setRecordError(null);
      try {
        const record =
          await libraryClient.getVerificationRecord(selectedRecordId);
        if (!cancelled) setRecordDetail(record);
      } catch {
        if (!cancelled) {
          setRecordDetail(null);
          setRecordError(langFormat("tasksPage.record.loadFailed"));
        }
      } finally {
        if (!cancelled) setRecordLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedRecordId, desktopRuntime]);

  const filteredRows = useMemo(() => {
    return filterTaskRows(rows, {
      method: methodFilter,
      query,
      time: timeFilter,
      verdict: filter,
    }) as TaskRow[];
  }, [rows, query, filter, methodFilter, timeFilter]);

  useEffect(() => {
    if (filteredRows.some((row) => row.sequence.id === selectedId)) return;
    setSelectedId(filteredRows[0]?.sequence.id ?? null);
  }, [filteredRows, selectedId]);

  const selected = useMemo(
    () => rows.find((row) => row.sequence.id === selectedId) ?? null,
    [rows, selectedId],
  );
  const staleCount = rows.filter((row) => row.status.stale).length;

  const shell = (body: ReactNode) => (
    <div className="ibf-shell ibf-tasks-shell">
      <SideRail active="tasks" history={history} />
      <div className="ibf-shell__main ibf-tasks">
        <header className="ibf-tasks__header">
          <div>
            <h1>{langFormat("tasksPage.title")}</h1>
            <p>{langFormat("tasksPage.subtitle")}</p>
          </div>
        </header>
        <nav
          className="ibf-tasks__mode-tabs"
          aria-label={langFormat("tasksPage.mode.label")}
        >
          {(["managed", "saved"] as TaskMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={activeMode === mode ? "is-active" : ""}
              aria-current={activeMode === mode ? "page" : undefined}
              onClick={() => setActiveMode(mode)}
            >
              <Icon
                icon={mode === "managed" ? "history" : "confirm"}
                size={14}
              />
              <span>{langFormat(`tasksPage.mode.${mode}`)}</span>
              <small>
                {mode === "managed" ? managedTasks.length : rows.length}
              </small>
            </button>
          ))}
        </nav>
        {body}
      </div>
    </div>
  );

  if (activeMode === "managed") {
    return shell(
      <ManagedTasksPanel
        desktop={desktopRuntime}
        demoDetails={DEMO_MANAGED_DETAILS}
        history={history}
        hasMore={managedHasMore}
        initialTaskId={initialTaskId}
        loading={managedLoading}
        loadingMore={managedLoadingMore}
        onLoadMore={() => {
          setManagedLoadingMore(true);
          void dataDriveClient
            .listTasks(200, managedTasks.length)
            .then((tasks) => {
              setManagedTasks((current) => [...current, ...tasks]);
              setManagedHasMore(tasks.length === 200);
            })
            .catch(() =>
              window.toastr?.error?.(
                langFormat("tasksPage.managed.loadFailed"),
              ),
            )
            .finally(() => setManagedLoadingMore(false));
        }}
        onTaskChanged={replaceManagedTask}
        tasks={managedTasks}
      />,
    );
  }

  if (loading) {
    return shell(
      <div className="ibf-tasks__empty is-loading">
        <Icon icon="time" size={18} />
        <span>{langFormat("tasksPage.loading")}</span>
      </div>,
    );
  }

  if (rows.length === 0) {
    return shell(
      <div className="ibf-tasks__empty">
        <span className="ibf-tasks__empty-icon">
          <Icon icon="history" size={20} />
        </span>
        <div>
          <strong>{langFormat("tasksPage.empty.title")}</strong>
          <p>{langFormat("tasksPage.empty.body")}</p>
        </div>
        <Button
          intent="primary"
          icon="timeline-events"
          onClick={() => history.push("/data/sequencing")}
        >
          {langFormat("tasksPage.empty.action")}
        </Button>
      </div>,
    );
  }

  return shell(
    <div className="ibf-tasks__body">
      <section className="ibf-tasks__list-pane">
        <div className="ibf-tasks__toolbar">
          <InputGroup
            leftIcon="search"
            placeholder={langFormat("tasksPage.search")}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
          <label className="ibf-tasks__filter">
            <span>{langFormat("tasksPage.filter.label")}</span>
            <select
              value={filter}
              onChange={(event) =>
                setFilter(event.currentTarget.value as VerdictFilter)
              }
            >
              {(
                ["all", "PASS", "WARN", "FAIL", "BLOCKED"] as VerdictFilter[]
              ).map((value) => (
                <option key={value} value={value}>
                  {value === "all"
                    ? langFormat("tasksPage.filter.all")
                    : langFormat(verdictKey(value))}
                </option>
              ))}
            </select>
          </label>
          <label className="ibf-tasks__filter">
            <span>{langFormat("tasksPage.time.label")}</span>
            <select
              value={timeFilter}
              onChange={(event) =>
                setTimeFilter(event.currentTarget.value as TimeFilter)
              }
            >
              {(
                [
                  TASK_TIME_FILTER.ALL,
                  TASK_TIME_FILTER.DAY,
                  TASK_TIME_FILTER.WEEK,
                  TASK_TIME_FILTER.MONTH,
                ] as TimeFilter[]
              ).map((value) => (
                <option key={value} value={value}>
                  {langFormat(`tasksPage.time.${value}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="ibf-tasks__filter">
            <span>{langFormat("tasksPage.method.label")}</span>
            <select
              value={methodFilter}
              onChange={(event) =>
                setMethodFilter(event.currentTarget.value as MethodFilter)
              }
            >
              {(
                [
                  TASK_METHOD_FILTER.ALL,
                  TASK_METHOD_FILTER.SANGER,
                  TASK_METHOD_FILTER.SHORT_READ,
                  TASK_METHOD_FILTER.LONG_READ,
                  TASK_METHOD_FILTER.UNKNOWN,
                ] as MethodFilter[]
              ).map((value) => (
                <option key={value} value={value}>
                  {langFormat(
                    value === TASK_METHOD_FILTER.ALL
                      ? "tasksPage.method.all"
                      : value === TASK_METHOD_FILTER.UNKNOWN
                        ? "tasksPage.method.unknown"
                        : `sequencingResults.method.${value}`,
                  )}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ibf-tasks__summary">
          <span>
            {langFormat("tasksPage.displayCount", {
              total: rows.length,
              visible: filteredRows.length,
            })}
          </span>
          {staleCount > 0 ? (
            <Tag minimal intent="warning" icon="warning-sign">
              {langFormat("tasksPage.staleCount", { count: staleCount })}
            </Tag>
          ) : null}
        </div>

        <div className="ibf-tasks__table" role="table">
          <div className="ibf-tasks__table-head" role="row">
            <span>{langFormat("tasksPage.col.sequence")}</span>
            <span>{langFormat("tasksPage.col.verdict")}</span>
            <span>{langFormat("tasksPage.col.coverage")}</span>
            <span>{langFormat("tasksPage.col.variants")}</span>
            <span>{langFormat("tasksPage.col.when")}</span>
          </div>
          {filteredRows.map((row) => (
            <button
              type="button"
              key={row.sequence.id}
              className={`ibf-tasks__row${selectedId === row.sequence.id ? " is-selected" : ""}`}
              role="row"
              onClick={() => setSelectedId(row.sequence.id)}
            >
              <span className="ibf-tasks__row-name">
                <Tag minimal className="ibf-tasks__type">
                  {langFormat(taskMethodKey(row.status.method))}
                </Tag>
                <strong title={row.sequence.name}>{row.sequence.name}</strong>
                {row.status.stale ? (
                  <small className="ibf-tasks__stale">
                    {langFormat("tasksPage.stale")}
                  </small>
                ) : null}
              </span>
              <span>
                <Tag
                  minimal
                  className={`ibf-tasks__verdict is-${verdictClass(row.status.verdict)}`}
                >
                  {langFormat(verdictKey(row.status.verdict))}
                </Tag>
              </span>
              <span>
                {row.status.coverage != null
                  ? formatPercent(row.status.coverage)
                  : "—"}
              </span>
              <span>
                {row.status.variantCount != null
                  ? formatNumber(row.status.variantCount)
                  : "—"}
              </span>
              <span>{formatWhen(row.status.createdAt)}</span>
            </button>
          ))}
          {filteredRows.length === 0 ? (
            <div className="ibf-tasks__table-empty">
              <Icon icon="search" size={16} />
              <span>{langFormat("tasksPage.noMatch")}</span>
            </div>
          ) : null}
        </div>
      </section>

      <aside className="ibf-tasks__detail">
        {selected ? (
          <>
            <div className="ibf-tasks__detail-head">
              <div>
                <h2 title={selected.sequence.name}>{selected.sequence.name}</h2>
                <span>
                  {langFormat("tasksPage.detail.version", {
                    version: selected.status.sequenceVersion ?? "—",
                    current: selected.status.currentSequenceVersion,
                  })}
                </span>
              </div>
              <Button
                small
                icon="edit"
                onClick={() =>
                  history.push(
                    `/editor/${encodeURIComponent(selected.sequence.id)}`,
                  )
                }
              >
                {langFormat("tasksPage.openEditor")}
              </Button>
            </div>
            {selected.status.stale ? (
              <div className="ibf-tasks__stale-banner">
                <Icon icon="warning-sign" size={14} />
                <span>
                  {langFormat("tasksPage.stale.hint", {
                    version: selected.status.sequenceVersion ?? "—",
                    current: selected.status.currentSequenceVersion,
                  })}
                </span>
              </div>
            ) : null}

            <h3 className="ibf-tasks__history-title">
              {langFormat("tasksPage.history.title")}
            </h3>
            {historyLoading ? (
              <div className="ibf-tasks__detail-loading">
                <Icon icon="time" size={14} />
                <span>{langFormat("tasksPage.loading")}</span>
              </div>
            ) : (
              <ul className="ibf-tasks__history">
                {history_.map((record) => (
                  <li key={record.id} className="ibf-tasks__history-item">
                    <button
                      type="button"
                      className={
                        selectedRecordId === record.id ? "is-selected" : ""
                      }
                      aria-pressed={selectedRecordId === record.id}
                      onClick={() => setSelectedRecordId(record.id)}
                    >
                      <div className="ibf-tasks__history-top">
                        <Tag
                          minimal
                          className={`ibf-tasks__verdict is-${verdictClass(record.verdict)}`}
                        >
                          {langFormat(verdictKey(record.verdict))}
                        </Tag>
                        <span className="ibf-tasks__history-when">
                          {formatWhen(record.createdAt)}
                        </span>
                      </div>
                      <div className="ibf-tasks__history-meta">
                        <span>
                          {langFormat("tasksPage.col.reference")}:{" "}
                          {record.referenceName}
                        </span>
                        <span>v{record.sequenceVersion}</span>
                        <span>
                          {langFormat("tasksPage.detail.reads", {
                            aligned: record.alignedReads,
                            total: record.totalReads,
                          })}
                        </span>
                        <span>
                          {langFormat("tasksPage.col.coverage")}:{" "}
                          {formatPercent(record.coverage)}
                        </span>
                        <span>
                          {langFormat("tasksPage.col.variants")}:{" "}
                          {formatNumber(record.variantCount)}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <VerificationRecordDetail
              error={recordError}
              loading={recordLoading}
              record={recordDetail}
              verdictClassName={verdictClass(recordDetail?.verdict ?? null)}
              verdictLabel={langFormat(
                verdictKey(recordDetail?.verdict ?? null),
              )}
            />
          </>
        ) : (
          <div className="ibf-tasks__detail-placeholder">
            <Icon icon="select" size={18} />
            <span>{langFormat("tasksPage.select.hint")}</span>
          </div>
        )}
      </aside>
    </div>,
  );
};

export default Tasks;
