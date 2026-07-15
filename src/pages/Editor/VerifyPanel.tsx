import "./VerifyPanel.css";

import { Button, Icon } from "@blueprintjs/core";
import {
  type ComponentType,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  collectImportWarnings,
  formatNumber,
  formatPercent,
  formatReadRange,
  makeCoverageBins,
  noVariantMessageKey,
  variantPositionPercent,
} from "@/features/sequencing/ui/evidenceDisplay.js";
import type {
  PerReadResult,
  Variant,
  VerifyResult,
} from "@/features/sequencing/ui/types";
import { langFormat } from "@/lang";
import { AlignmentView } from "@/view";

import type { ArtifactContextStatus } from "./SidePanel";
import { verdictMeta } from "./VerifyTab";

// Full-width editor panel that hosts the sequencing read tracks. AlignmentView
// is OVE's connected multi-track viewer; it reads the run from the Redux store
// (dispatched by the editor via addAlignment) keyed by `id`. We only feed it a
// width — no OVE core change.
const AlignmentTrackView = AlignmentView as unknown as ComponentType<{
  id: string;
  dimensions: { width: number };
}>;

const changeText = (v: Variant): string => {
  if (v.type === "insertion") return `+${v.bases ?? ""}`;
  if (v.type === "deletion") return `−${v.bases ?? ""}`;
  return `${v.ref ?? "?"}→${v.read ?? "?"}`;
};

const readStatus = (read: PerReadResult): string => {
  if (!read.aligned) return langFormat("verify.panel.read.offtarget");
  if (read.variants.length > 0) return langFormat("verify.panel.read.variant");
  return langFormat("verify.panel.read.clean");
};

const chromatogramStatus = (read: PerReadResult): string | null => {
  const status = read.chromatogramQc?.status;
  return status ? langFormat(`verify.panel.chromatogram.${status}`) : null;
};

const verdictDetail = (result: VerifyResult): string => {
  if (result.importReport.blocked)
    return langFormat("verify.verdict.blocked.detail");
  if (result.verdict === "PASS")
    return langFormat("verify.verdict.pass.detail");
  if (result.verdict === "FAIL")
    return langFormat("verify.verdict.fail.detail", {
      count: result.evidence.variantCount,
    });
  return langFormat("verify.verdict.warn.detail");
};

// AlignmentView needs an explicit pixel width; track the container's width.
const useContainerWidth = () => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: HTMLDivElement | null) => {
    setElement(node);
  }, []);
  useEffect(() => {
    if (!element) {
      setWidth(0);
      return;
    }
    const update = () => setWidth(element.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(element);
    return () => ro.disconnect();
  }, [element]);
  return { ref, width };
};

type SourceTask = {
  fileName: string | null;
  returnPath: string;
  sampleName: string | null;
  taskId: string | null;
};

const VerifyPanel = ({
  alignmentId,
  contextStatus,
  height,
  onHeightChange,
  onReturnToSource,
  result,
  sourceTask,
  onClose,
}: {
  alignmentId: string;
  contextStatus: ArtifactContextStatus;
  height: number;
  onHeightChange: (height: number) => void;
  onReturnToSource: (path: string) => void;
  result: VerifyResult;
  sourceTask: SourceTask | null;
  onClose: () => void;
}) => {
  const { ref, width } = useContainerWidth();
  const warningsRef = useRef<HTMLDivElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [acknowledgedWarningSignature, setAcknowledgedWarningSignature] =
    useState("");
  const meta = verdictMeta(result.verdict, result.importReport.blocked);
  const contextIsCurrent = contextStatus === "current";
  const barMod = contextIsCurrent ? meta.mod : "stale";
  const ev = result.evidence;
  const coverage = Math.round((ev.coverage ?? 0) * 100);
  const variants = (result.variants ?? []) as Variant[];
  const coverageBins = makeCoverageBins(result);
  const unalignedCount = ev.unalignedReads.length;
  const importWarnings = collectImportWarnings(result.importReport);
  const warningSignature = useMemo(
    () =>
      importWarnings
        .map(
          (warning) =>
            `${warning.severity}:${warning.scope}:${warning.messageKey ?? warning.message}`,
        )
        .join("|"),
    [importWarnings],
  );
  const unreadWarningCount =
    warningSignature && warningSignature !== acknowledgedWarningSignature
      ? importWarnings.length
      : 0;
  const chromatogramCount = result.reads.filter(
    (read) => read.chromatogramData?.baseTraces?.length,
  ).length;

  const beginHeightResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = height;
    const onMove = (moveEvent: PointerEvent) => {
      onHeightChange(startHeight + startY - moveEvent.clientY);
    };
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.document.body.classList.remove("ibf-is-resizing-verify");
    };
    window.document.body.classList.add("ibf-is-resizing-verify");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd, { once: true });
  };
  const reviewWarnings = () => {
    setCollapsed(false);
    setAcknowledgedWarningSignature(warningSignature);
    window.requestAnimationFrame(() =>
      warningsRef.current?.scrollIntoView({ block: "nearest" }),
    );
  };

  return (
    <section
      className={`ibf-verify-panel${collapsed ? " is-collapsed" : ""}`}
      style={
        {
          "--ibf-verify-height": `${height}px`,
        } as CSSProperties
      }
    >
      {collapsed ? null : (
        <div
          className="ibf-verify-panel__resize-handle"
          role="separator"
          aria-label={langFormat("verify.panel.resize")}
          aria-orientation="horizontal"
          aria-valuemin={220}
          aria-valuemax={640}
          aria-valuenow={height}
          tabIndex={0}
          onPointerDown={beginHeightResize}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp") {
              event.preventDefault();
              onHeightChange(height + 20);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              onHeightChange(height - 20);
            } else if (event.key === "Home") {
              event.preventDefault();
              onHeightChange(220);
            } else if (event.key === "End") {
              event.preventDefault();
              onHeightChange(640);
            }
          }}
        />
      )}
      <header className={`ibf-verify-panel__bar is-${barMod}`}>
        <Icon icon={contextIsCurrent ? meta.icon : "warning-sign"} size={18} />
        <div className="ibf-verify-panel__bar-text">
          <span className="ibf-verify-panel__bar-badge">
            {langFormat(
              contextIsCurrent
                ? meta.labelKey
                : `editor.context.status.${contextStatus}`,
            )}
          </span>
          <span className="ibf-verify-panel__bar-detail">
            {contextIsCurrent
              ? verdictDetail(result)
              : langFormat("editor.context.resultBlocked")}
          </span>
          <span className="ibf-verify-panel__bar-detail">
            {langFormat("verify.panel.coverage")} {coverage}% ·{" "}
            {langFormat("verify.panel.variants")} {ev.variantCount} ·{" "}
            {langFormat("verify.panel.reads")} {ev.alignedReads}/{ev.totalReads}
            {unreadWarningCount > 0
              ? ` · ${langFormat("verify.panel.unreadWarnings", {
                  count: unreadWarningCount,
                })}`
              : ""}
          </span>
          {sourceTask ? (
            <span className="ibf-verify-panel__bar-source">
              {langFormat("verify.panel.sourceTask")}
              {sourceTask.taskId ? ` ${sourceTask.taskId.slice(0, 8)}` : ""}
              {" · "}
              {langFormat("verify.panel.sourceTaskMeta", {
                file: sourceTask.fileName ?? "—",
                sample: sourceTask.sampleName ?? "—",
              })}
            </span>
          ) : null}
        </div>
        <span className="ibf-verify-panel__spacer" />
        {sourceTask ? (
          <Button
            minimal
            small
            icon="arrow-left"
            onClick={() => onReturnToSource(sourceTask.returnPath)}
            aria-label={langFormat("verify.panel.backToTask")}
            title={langFormat("verify.panel.backToTask")}
          >
            {langFormat("verify.panel.backToTask")}
          </Button>
        ) : null}
        {unreadWarningCount > 0 ? (
          <Button
            minimal
            small
            icon="warning-sign"
            onClick={reviewWarnings}
            aria-label={langFormat("verify.panel.reviewWarnings", {
              count: unreadWarningCount,
            })}
            title={langFormat("verify.panel.reviewWarnings", {
              count: unreadWarningCount,
            })}
          />
        ) : null}
        <Button
          minimal
          small
          icon={collapsed ? "chevron-up" : "chevron-down"}
          onClick={() => setCollapsed((value) => !value)}
          aria-expanded={!collapsed}
          aria-label={langFormat(
            collapsed ? "verify.panel.expand" : "verify.panel.collapse",
          )}
          title={langFormat(
            collapsed ? "verify.panel.expand" : "verify.panel.collapse",
          )}
        />
        <Button
          minimal
          small
          icon="cross"
          onClick={onClose}
          aria-label={langFormat("verify.panel.close")}
          title={langFormat("verify.panel.close")}
        />
      </header>

      {collapsed ? null : (
        <>
          <div className="ibf-verify-panel__section-label ibf-verify-panel__track-label">
            {langFormat("verify.panel.alignmentEvidence")}
            {chromatogramCount > 0 ? (
              <span>
                {langFormat("verify.panel.chromatogram.count", {
                  count: chromatogramCount,
                })}
              </span>
            ) : null}
          </div>
          <div
            className={`ibf-verify-panel__tracks${
              chromatogramCount > 0 ? " has-chromatogram" : ""
            }`}
            ref={ref}
          >
            {!contextIsCurrent ? (
              <div className="ibf-verify-panel__context-blocked">
                <Icon icon="warning-sign" size={14} />
                <span>{langFormat("editor.context.resultBlocked")}</span>
              </div>
            ) : width > 0 ? (
              <AlignmentTrackView id={alignmentId} dimensions={{ width }} />
            ) : null}
          </div>

          <div className="ibf-verify-panel__summary">
            <div className="ibf-verify-panel__metric">
              <span>{langFormat("verify.panel.coverage")}</span>
              <strong>{formatPercent(ev.coverage)}</strong>
              <small>
                {formatNumber(Math.round(ev.coverage * ev.referenceLength))}/
                {formatNumber(ev.referenceLength)} bp
              </small>
            </div>
            <div className="ibf-verify-panel__metric">
              <span>{langFormat("verify.panel.reads")}</span>
              <strong>
                {ev.alignedReads}/{ev.totalReads}
              </strong>
              <small>{langFormat("verify.panel.aligned")}</small>
            </div>
            <div className="ibf-verify-panel__metric">
              <span>{langFormat("verify.panel.variants")}</span>
              <strong>{ev.variantCount}</strong>
              <small>
                {ev.variantsByType.snv} {langFormat("verify.panel.snvShort")} ·{" "}
                {ev.variantsByType.insertion}{" "}
                {langFormat("verify.panel.insShort")} ·{" "}
                {ev.variantsByType.deletion}{" "}
                {langFormat("verify.panel.delShort")}
              </small>
            </div>
            <div className="ibf-verify-panel__metric">
              <span>{langFormat("verify.panel.unaligned")}</span>
              <strong>{unalignedCount}</strong>
              <small>{langFormat("verify.panel.localOnly")}</small>
            </div>
          </div>

          <div className="ibf-verify-panel__minimap-wrap">
            <div className="ibf-verify-panel__section-label">
              {langFormat("verify.panel.evidenceMap")}
            </div>
            <div
              className="ibf-verify-panel__minimap"
              aria-label={langFormat("verify.panel.evidenceMap")}
            >
              {coverageBins.map((covered, index) => (
                <span
                  key={index}
                  className={covered ? "is-covered" : "is-gap"}
                />
              ))}
              {variants.map((variant, index) => (
                <i
                  key={index}
                  className={`ibf-verify-panel__variant-dot is-${
                    variant.type ?? "snv"
                  }`}
                  style={{
                    left: variantPositionPercent(
                      variant,
                      ev.referenceLength,
                      ev.circular,
                    ),
                  }}
                  title={`${variant.type} ${formatNumber((variant.refPos ?? 0) + 1)}`}
                />
              ))}
            </div>
          </div>

          {importWarnings.length > 0 ? (
            <div className="ibf-verify-panel__warnings" ref={warningsRef}>
              <div className="ibf-verify-panel__section-label">
                {langFormat("verify.warnings.title")}
              </div>
              {importWarnings.map((warning, index) => (
                <div
                  className={`ibf-verify-panel__warning is-${warning.severity}`}
                  key={`${warning.scope}-${index}`}
                >
                  <Icon
                    icon={
                      warning.severity === "error" ? "error" : "warning-sign"
                    }
                    size={12}
                  />
                  <span className="ibf-verify-panel__warning-scope">
                    {warning.scope}
                  </span>
                  <span>
                    {warning.messageKey
                      ? langFormat(warning.messageKey)
                      : warning.message}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="ibf-verify-panel__reads">
            <div className="ibf-verify-panel__section-label">
              {langFormat("verify.panel.readEvidence")}
            </div>
            <div className="ibf-verify-panel__read-list">
              {result.reads.map((read) => (
                <div
                  className={`ibf-verify-panel__read is-${
                    !read.aligned
                      ? "offtarget"
                      : read.variants.length > 0
                        ? "variant"
                        : "clean"
                  }`}
                  key={String(read.id)}
                >
                  <span className="ibf-verify-panel__read-name">
                    {String(read.id)}
                  </span>
                  <span>{readStatus(read)}</span>
                  {chromatogramStatus(read) ? (
                    <span
                      className={`ibf-verify-panel__chrom-qc is-${read.chromatogramQc?.status}`}
                    >
                      {chromatogramStatus(read)}
                    </span>
                  ) : null}
                  <span className="ibf-verify-panel__mono">
                    {formatReadRange(read, ev.referenceLength, ev.circular)}
                  </span>
                  <span className="ibf-verify-panel__mono">
                    {formatPercent(read.identity)}
                  </span>
                  {read.chromatogramQc?.summary?.meanQuality !== null &&
                  read.chromatogramQc?.summary?.meanQuality !== undefined ? (
                    <span className="ibf-verify-panel__chrom-detail">
                      {langFormat("verify.panel.chromatogram.meanQ", {
                        value: Math.round(
                          read.chromatogramQc.summary.meanQuality,
                        ),
                      })}
                      {read.chromatogramQc.summary.lowQualityCount > 0
                        ? ` · ${langFormat(
                            "verify.panel.chromatogram.lowQuality",
                            {
                              count:
                                read.chromatogramQc.summary.lowQualityCount,
                            },
                          )}`
                        : ""}
                      {read.chromatogramQc.summary.mixedPeakCount > 0
                        ? ` · ${langFormat("verify.panel.chromatogram.mixed", {
                            count: read.chromatogramQc.summary.mixedPeakCount,
                          })}`
                        : ""}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {variants.length > 0 ? (
            <div className="ibf-verify-panel__variants">
              <div className="ibf-verify-panel__section-label">
                {langFormat("verify.variants.title")}
              </div>
              <table className="ibf-verify-panel__table">
                <thead>
                  <tr>
                    <th>{langFormat("verify.col.type")}</th>
                    <th>{langFormat("verify.col.position")}</th>
                    <th>{langFormat("verify.col.change")}</th>
                    <th>{langFormat("verify.variants.colRead")}</th>
                  </tr>
                </thead>
                <tbody>
                  {variants.map((v, i) => (
                    <tr key={`${v.type}-${v.refPos}-${i}`}>
                      <td>
                        <span
                          className={`ibf-verify-panel__vtag is-${v.type ?? "snv"}`}
                        >
                          {v.type}
                        </span>
                      </td>
                      <td className="ibf-verify-panel__mono">
                        {(v.refPos ?? 0) + 1}
                      </td>
                      <td className="ibf-verify-panel__mono">
                        {changeText(v)}
                      </td>
                      <td className="ibf-verify-panel__mono">
                        {String(v.readId ?? "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ibf-verify-panel__clean">
              <Icon icon="tick-circle" size={14} />
              {langFormat(noVariantMessageKey(result))}
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default VerifyPanel;
