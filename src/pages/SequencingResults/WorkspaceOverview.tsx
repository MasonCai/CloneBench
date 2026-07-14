import "./workspaceOverview.css";

import { Icon, Tag } from "@blueprintjs/core";

import { formatNumber } from "@/features/sequencing/ui/evidenceDisplay.js";
import type { VerifyResult } from "@/features/sequencing/ui/types";
import { langFormat } from "@/lang";

type RunStatus = "idle" | "running" | "done" | "error";

type WorkspaceFile = {
  bytes?: number;
  name: string;
};

type WorkspaceOverviewProps = {
  hasReference: boolean;
  libraryReference: boolean;
  reads: WorkspaceFile[];
  reference: WorkspaceFile | null;
  result: VerifyResult | null;
  status: RunStatus;
  warningCount: number;
};

type FileState = "aligned" | "difference" | "queued" | "reference" | "review";

const fileTypeKey = (name: string, libraryReference = false): string => {
  if (libraryReference) return "sequencingResults.fileType.library";
  const extension = name.toLowerCase().split(".").pop();
  if (extension === "ab1" || extension === "abif") {
    return "sequencingResults.fileType.sanger";
  }
  if (extension === "gb" || extension === "gbk") {
    return "sequencingResults.fileType.genbank";
  }
  if (extension === "fa" || extension === "fasta") {
    return "sequencingResults.fileType.fasta";
  }
  if (extension === "txt") return "sequencingResults.fileType.text";
  return "sequencingResults.fileType.sequence";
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
  reads,
  reference,
  result,
  status,
  warningCount,
}: WorkspaceOverviewProps) => {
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
    // A multi-record FASTA/GenBank file can expand to several result reads.
    // Do not assign one expanded record's status to the whole source file.
    if (result && reads.length !== result.reads.length) return "review";
    const read = result?.reads[index];
    if (!read) return "queued";
    if (!read.aligned) return "review";
    if (read.variants.length > 0) return "difference";
    return "aligned";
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
          <Tag minimal>
            {langFormat("sequencingResults.batch.fileCount", {
              count: (hasReference ? 1 : 0) + reads.length,
            })}
          </Tag>
        </div>

        <ul className="ibf-seq-overview__files">
          {hasReference ? (
            <li>
              <span className="ibf-seq-overview__file-icon is-reference">
                <Icon
                  icon={libraryReference ? "database" : "document"}
                  size={15}
                />
              </span>
              <div className="ibf-seq-overview__file-name">
                <strong>
                  {reference?.name ??
                    langFormat("sequencingResults.batch.referenceSelected")}
                </strong>
                <span>
                  {langFormat("sequencingResults.fileRole.reference")} ·{" "}
                  {langFormat(
                    fileTypeKey(reference?.name ?? "", libraryReference),
                  )}
                </span>
              </div>
              <span className="ibf-seq-overview__file-size">
                {formatBytes(reference?.bytes)}
              </span>
              <Tag
                minimal
                className="ibf-seq-overview__file-state is-reference"
              >
                {langFormat(stateKey("reference"))}
              </Tag>
            </li>
          ) : (
            <li className="is-placeholder">
              <Icon icon="link" size={14} />
              <span>
                {langFormat("sequencingResults.batch.referenceMissing")}
              </span>
            </li>
          )}

          {reads.length > 0 ? (
            reads.map((read, index) => {
              const fileState = readState(index);
              return (
                <li key={`${read.name}-${index}`}>
                  <span className="ibf-seq-overview__file-icon">
                    <Icon
                      icon={
                        fileTypeKey(read.name) ===
                        "sequencingResults.fileType.sanger"
                          ? "pulse"
                          : "document"
                      }
                      size={15}
                    />
                  </span>
                  <div className="ibf-seq-overview__file-name">
                    <strong>{read.name}</strong>
                    <span>
                      {langFormat("sequencingResults.fileRole.result")} ·{" "}
                      {langFormat(fileTypeKey(read.name))}
                    </span>
                  </div>
                  <span className="ibf-seq-overview__file-size">
                    {formatBytes(read.bytes)}
                  </span>
                  <Tag
                    minimal
                    className={`ibf-seq-overview__file-state is-${fileState}`}
                  >
                    {langFormat(stateKey(fileState))}
                  </Tag>
                </li>
              );
            })
          ) : (
            <li className="is-placeholder">
              <Icon icon="import" size={14} />
              <span>{langFormat("sequencingResults.batch.readsMissing")}</span>
            </li>
          )}
        </ul>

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
