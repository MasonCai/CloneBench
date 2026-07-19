import { Button, Checkbox, Icon, Tag } from "@blueprintjs/core";
import { Fragment, useMemo, useState } from "react";

import { SANGER_TRIM_DEFAULT_MINIMUM_RETAINED_BASES } from "@/features/sequencing/reverifyWithSangerTrims.js";
import {
  analyzeSangerTrim,
  SANGER_TRIM_POLICY_VERSION,
} from "@/features/sequencing/sangerTrimProjection.js";
import {
  displayRangeFromHalfOpen,
  flaggedPositionsInRange,
  parseDisplayTrimRange,
} from "@/features/sequencing/sangerTrimUi.js";
import { formatNumber } from "@/features/sequencing/ui/evidenceDisplay.js";
import type { PerReadResult } from "@/features/sequencing/ui/types";
import { langFormat } from "@/lang";

import type {
  SangerTrimEditorState,
  SangerTrimRange,
  SangerTrimSelection,
} from "./sangerTrimTypes";

type SangerQualityOverviewProps = {
  disabled?: boolean;
  onEditingChange?: (editing: boolean) => void;
  onSelectionChange?: (
    readId: string,
    selection: SangerTrimSelection | null,
  ) => Promise<void>;
  reads: PerReadResult[];
  selections?: SangerTrimSelection[];
};

const statusKey = (status: string): string =>
  status === "ready"
    ? "sequencingResults.sanger.status.ready"
    : status === "review"
      ? "sequencingResults.sanger.status.review"
      : "sequencingResults.sanger.status.unavailable";

const sameRange = (
  left: SangerTrimRange | null,
  right: SangerTrimRange | null,
): boolean =>
  Boolean(
    left && right && left.start === right.start && left.end === right.end,
  );

const SangerQualityOverview = ({
  disabled = false,
  onEditingChange,
  onSelectionChange,
  reads,
  selections = [],
}: SangerQualityOverviewProps) => {
  const analyses = useMemo(
    () =>
      reads.flatMap((read) =>
        read.chromatogramData
          ? [
              {
                id: String(read.id),
                analysis: analyzeSangerTrim(
                  { chromatogramData: read.chromatogramData },
                  {
                    minimumRetainedBases:
                      SANGER_TRIM_DEFAULT_MINIMUM_RETAINED_BASES,
                  },
                ),
              },
            ]
          : [],
      ),
    [reads],
  );
  const [editor, setEditor] = useState<SangerTrimEditorState | null>(null);
  const [applyingReadId, setApplyingReadId] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const selectionsById = useMemo(
    () => new Map(selections.map((selection) => [selection.readId, selection])),
    [selections],
  );

  if (analyses.length === 0) return null;

  const closeEditor = () => {
    setEditor(null);
    setApplyError(null);
    onEditingChange?.(false);
  };

  return (
    <section className="ibf-seq-intel ibf-seq-intel--sanger">
      <div className="ibf-seq-intel__heading">
        <div>
          <Icon icon="pulse" size={14} />
          <strong>{langFormat("sequencingResults.sanger.title")}</strong>
        </div>
        <Tag minimal>
          {langFormat("sequencingResults.sanger.recommendation")}
        </Tag>
      </div>
      <p>{langFormat("sequencingResults.sanger.disclaimer")}</p>
      <div className="ibf-seq-intel__quality-table-wrap">
        <table className="ibf-seq-intel__quality-table">
          <thead>
            <tr>
              <th>{langFormat("sequencingResults.col.read")}</th>
              <th>{langFormat("sequencingResults.sanger.meanQ")}</th>
              <th>{langFormat("sequencingResults.sanger.recommendedRange")}</th>
              <th>{langFormat("sequencingResults.sanger.lowQuality")}</th>
              <th>{langFormat("sequencingResults.sanger.mixedPeaks")}</th>
              <th>{langFormat("sequencingResults.col.status")}</th>
              <th>{langFormat("sequencingResults.col.action")}</th>
            </tr>
          </thead>
          <tbody>
            {analyses.map(({ id, analysis }) => {
              const summary = analysis.qualitySummary;
              const recommendation = analysis.recommendation?.range ?? null;
              const applied = selectionsById.get(id);
              const displayedRange = applied?.range ?? recommendation;
              const displayedCoordinates = displayedRange
                ? displayRangeFromHalfOpen(displayedRange)
                : null;
              const meanQuality =
                applied?.originalMeanQuality ?? summary?.meanQuality ?? null;
              const editing = editor?.readId === id;
              return (
                <Fragment key={id}>
                  <tr>
                    <td>{id}</td>
                    <td>
                      {meanQuality == null
                        ? "—"
                        : formatNumber(Math.round(meanQuality))}
                    </td>
                    <td className="ibf-seq-intel__mono">
                      {displayedCoordinates
                        ? langFormat("sequencingResults.sanger.range", {
                            start: formatNumber(displayedCoordinates.start),
                            end: formatNumber(displayedCoordinates.end),
                          })
                        : langFormat("sequencingResults.sanger.noSafeRange")}
                    </td>
                    <td>{formatNumber(summary?.lowQualityCount ?? 0)}</td>
                    <td>{formatNumber(summary?.mixedPeakCount ?? 0)}</td>
                    <td>
                      <Tag
                        minimal
                        intent={
                          applied
                            ? "primary"
                            : analysis.status === "ready"
                              ? "success"
                              : analysis.status === "review"
                                ? "warning"
                                : "none"
                        }
                      >
                        {applied
                          ? langFormat(
                              "sequencingResults.sanger.status.applied",
                            )
                          : langFormat(statusKey(analysis.status))}
                      </Tag>
                    </td>
                    <td>
                      <Button
                        small
                        disabled={disabled || applyingReadId !== null}
                        onClick={() => {
                          const sourceBaseCount =
                            applied?.sourceBaseCount ?? summary?.baseCount ?? 0;
                          const recommendedRange =
                            applied?.recommendedRange ?? recommendation;
                          const initialRange = applied?.range ??
                            recommendedRange ?? {
                              start: 0,
                              end: sourceBaseCount,
                            };
                          const initialDisplayRange =
                            displayRangeFromHalfOpen(initialRange);
                          setEditor({
                            acknowledge: false,
                            end: String(initialDisplayRange.end),
                            originalMeanQuality:
                              applied?.originalMeanQuality ??
                              summary?.meanQuality ??
                              null,
                            readId: id,
                            recommendedRange,
                            riskIndexes:
                              applied?.riskIndexes ??
                              analysis.flags.map(
                                (flag: { index: number }) => flag.index,
                              ),
                            sourceBaseCount,
                            start: String(initialDisplayRange.start),
                          });
                          setApplyError(null);
                          onEditingChange?.(true);
                        }}
                      >
                        {langFormat(
                          applied
                            ? "sequencingResults.sanger.adjust"
                            : "sequencingResults.sanger.reviewRange",
                        )}
                      </Button>
                    </td>
                  </tr>
                  {editing && editor ? (
                    <tr
                      className="ibf-seq-intel__trim-editor"
                      key={`${id}-edit`}
                    >
                      <td colSpan={7}>
                        {(() => {
                          const parsedRange = parseDisplayTrimRange(
                            editor.start,
                            editor.end,
                            {
                              sourceBaseCount: editor.sourceBaseCount,
                              minimumRetainedBases:
                                SANGER_TRIM_DEFAULT_MINIMUM_RETAINED_BASES,
                            },
                          );
                          const { range, valid } = parsedRange;
                          const riskCount = flaggedPositionsInRange(
                            editor.riskIndexes,
                            range,
                          );
                          const differs = !sameRange(
                            range,
                            editor.recommendedRange,
                          );
                          const needsAcknowledgement =
                            valid &&
                            (riskCount > 0 ||
                              differs ||
                              editor.recommendedRange === null);
                          return (
                            <div className="ibf-seq-intel__trim-editor-body">
                              <div className="ibf-seq-intel__trim-fields">
                                <label>
                                  <span>
                                    {langFormat(
                                      "sequencingResults.sanger.startBase",
                                    )}
                                  </span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={editor.sourceBaseCount}
                                    value={editor.start}
                                    onChange={(event) =>
                                      setEditor({
                                        ...editor,
                                        acknowledge: false,
                                        start: event.currentTarget.value,
                                      })
                                    }
                                  />
                                </label>
                                <label>
                                  <span>
                                    {langFormat(
                                      "sequencingResults.sanger.endBase",
                                    )}
                                  </span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={editor.sourceBaseCount}
                                    value={editor.end}
                                    onChange={(event) =>
                                      setEditor({
                                        ...editor,
                                        acknowledge: false,
                                        end: event.currentTarget.value,
                                      })
                                    }
                                  />
                                </label>
                                <span>
                                  {valid
                                    ? langFormat(
                                        "sequencingResults.sanger.retainedCount",
                                        {
                                          count: parsedRange.retainedBaseCount,
                                        },
                                      )
                                    : langFormat(
                                        "sequencingResults.sanger.invalidRange",
                                        {
                                          count:
                                            SANGER_TRIM_DEFAULT_MINIMUM_RETAINED_BASES,
                                        },
                                      )}
                                </span>
                              </div>
                              <div className="ibf-seq-intel__trim-review">
                                <span>
                                  {langFormat(
                                    "sequencingResults.sanger.riskCount",
                                    { count: riskCount },
                                  )}
                                </span>
                                {needsAcknowledgement ? (
                                  <Checkbox
                                    checked={editor.acknowledge}
                                    onChange={(event) =>
                                      setEditor({
                                        ...editor,
                                        acknowledge:
                                          event.currentTarget.checked,
                                      })
                                    }
                                  >
                                    {langFormat(
                                      "sequencingResults.sanger.acknowledge",
                                    )}
                                  </Checkbox>
                                ) : null}
                                {applyError ? (
                                  <span className="is-error" role="alert">
                                    {applyError}
                                  </span>
                                ) : null}
                              </div>
                              <div className="ibf-seq-intel__trim-actions">
                                {editor.recommendedRange ? (
                                  <Button
                                    small
                                    onClick={() =>
                                      setEditor({
                                        ...editor,
                                        acknowledge: false,
                                        start: String(
                                          displayRangeFromHalfOpen(
                                            editor.recommendedRange!,
                                          ).start,
                                        ),
                                        end: String(
                                          displayRangeFromHalfOpen(
                                            editor.recommendedRange!,
                                          ).end,
                                        ),
                                      })
                                    }
                                  >
                                    {langFormat(
                                      "sequencingResults.sanger.restoreSuggested",
                                    )}
                                  </Button>
                                ) : null}
                                {applied ? (
                                  <Button
                                    small
                                    onClick={async () => {
                                      setApplyingReadId(id);
                                      try {
                                        await onSelectionChange?.(id, null);
                                        closeEditor();
                                      } catch {
                                        setApplyError(
                                          langFormat(
                                            "sequencingResults.sanger.reanalysisError",
                                          ),
                                        );
                                      } finally {
                                        setApplyingReadId(null);
                                      }
                                    }}
                                  >
                                    {langFormat(
                                      "sequencingResults.sanger.restoreOriginal",
                                    )}
                                  </Button>
                                ) : null}
                                <Button small minimal onClick={closeEditor}>
                                  {langFormat(
                                    "sequencingResults.sanger.cancelEdit",
                                  )}
                                </Button>
                                <Button
                                  small
                                  intent="primary"
                                  loading={applyingReadId === id}
                                  disabled={
                                    !valid ||
                                    (needsAcknowledgement &&
                                      !editor.acknowledge) ||
                                    !onSelectionChange
                                  }
                                  onClick={async () => {
                                    setApplyingReadId(id);
                                    setApplyError(null);
                                    try {
                                      await onSelectionChange?.(id, {
                                        readId: id,
                                        range: range!,
                                        selectionSource: sameRange(
                                          range,
                                          editor.recommendedRange,
                                        )
                                          ? "recommended"
                                          : "user",
                                        policyVersion:
                                          SANGER_TRIM_POLICY_VERSION,
                                        recommendedRange:
                                          editor.recommendedRange,
                                        sourceBaseCount: editor.sourceBaseCount,
                                        riskIndexes: editor.riskIndexes,
                                        originalMeanQuality:
                                          editor.originalMeanQuality,
                                      });
                                      closeEditor();
                                    } catch {
                                      setApplyError(
                                        langFormat(
                                          "sequencingResults.sanger.reanalysisError",
                                        ),
                                      );
                                    } finally {
                                      setApplyingReadId(null);
                                    }
                                  }}
                                >
                                  {langFormat(
                                    "sequencingResults.sanger.applyAndRerun",
                                  )}
                                </Button>
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default SangerQualityOverview;
