import { Icon, Tag } from "@blueprintjs/core";
import { useMemo } from "react";

import { analyzeSangerTrim } from "@/features/sequencing/sangerTrimProjection.js";
import { formatNumber } from "@/features/sequencing/ui/evidenceDisplay.js";
import type { PerReadResult } from "@/features/sequencing/ui/types";
import { langFormat } from "@/lang";

type SangerQualityOverviewProps = {
  reads: PerReadResult[];
};

const statusKey = (status: string): string =>
  status === "ready"
    ? "sequencingResults.sanger.status.ready"
    : status === "review"
      ? "sequencingResults.sanger.status.review"
      : "sequencingResults.sanger.status.unavailable";

const SangerQualityOverview = ({ reads }: SangerQualityOverviewProps) => {
  const analyses = useMemo(
    () =>
      reads.flatMap((read) =>
        read.chromatogramData
          ? [
              {
                id: String(read.id),
                analysis: analyzeSangerTrim({
                  chromatogramData: read.chromatogramData,
                }),
              },
            ]
          : [],
      ),
    [reads],
  );

  if (analyses.length === 0) return null;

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
            </tr>
          </thead>
          <tbody>
            {analyses.map(({ id, analysis }) => {
              const summary = analysis.qualitySummary;
              const range = analysis.recommendation?.range;
              return (
                <tr key={id}>
                  <td>{id}</td>
                  <td>
                    {summary?.meanQuality == null
                      ? "—"
                      : formatNumber(Math.round(summary.meanQuality))}
                  </td>
                  <td className="ibf-seq-intel__mono">
                    {range
                      ? langFormat("sequencingResults.sanger.range", {
                          start: formatNumber(range.start + 1),
                          end: formatNumber(range.end),
                        })
                      : langFormat("sequencingResults.sanger.noSafeRange")}
                  </td>
                  <td>{formatNumber(summary?.lowQualityCount ?? 0)}</td>
                  <td>{formatNumber(summary?.mixedPeakCount ?? 0)}</td>
                  <td>
                    <Tag
                      minimal
                      intent={
                        analysis.status === "ready"
                          ? "success"
                          : analysis.status === "review"
                            ? "warning"
                            : "none"
                      }
                    >
                      {langFormat(statusKey(analysis.status))}
                    </Tag>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default SangerQualityOverview;
