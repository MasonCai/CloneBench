import { Checkbox, Icon, Tag } from "@blueprintjs/core";

import { langFormat } from "@/lang";
import type { SequenceSummary } from "@/services/tauri/libraryClient";

type SequencingTaskSetupProps = {
  analysisPlanned: boolean;
  canRun: boolean;
  circular: boolean;
  error: string | null;
  groupingReady: boolean;
  hasReference: boolean;
  readsCount: number;
  readsMeta: string;
  referenceName: string | null;
  managedBatchName?: string | null;
  libraryReferences?: SequenceSummary[];
  methodValue?: string;
  selectedLibraryRefId?: string;
  onCircularChange?: (value: boolean) => void;
  onLibraryReferenceChange?: (id: string) => void;
  onMethodChange?: (value: "" | "sanger" | "short_read" | "long_read") => void;
};

const SequencingTaskSetup = ({
  analysisPlanned,
  canRun,
  circular,
  error,
  groupingReady,
  hasReference,
  readsCount,
  readsMeta,
  referenceName,
  managedBatchName,
  libraryReferences = [],
  methodValue = "",
  selectedLibraryRefId = "",
  onCircularChange,
  onLibraryReferenceChange,
  onMethodChange,
}: SequencingTaskSetupProps) => (
  <section className="ibf-seq-results__analysis-summary">
    <div className="ibf-seq-results__mode-heading">
      <div>
        <h2>{langFormat("sequencingResults.analysis.title")}</h2>
        <p>{langFormat("sequencingResults.analysis.subtitle")}</p>
      </div>
      <Tag minimal icon="offline">
        {langFormat("sequencingResults.localOnly")}
      </Tag>
    </div>
    {managedBatchName ? (
      <section className="ibf-seq-results__managed-binding">
        <div className="ibf-seq-results__managed-source">
          <span>{langFormat("dataDrive.task.sourceBatch")}</span>
          <strong>{managedBatchName}</strong>
          <Tag minimal>{langFormat("dataDrive.storage.managed")}</Tag>
        </div>
        <label>
          <span>{langFormat("dataDrive.task.reference")}</span>
          <select
            value={selectedLibraryRefId}
            onChange={(event) =>
              onLibraryReferenceChange?.(event.currentTarget.value)
            }
          >
            <option value="">
              {langFormat("dataDrive.task.referencePlaceholder")}
            </option>
            {libraryReferences.map((record) => (
              <option key={record.id} value={record.id}>
                {record.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{langFormat("dataDrive.task.method")}</span>
          <select
            value={methodValue}
            onChange={(event) =>
              onMethodChange?.(
                event.currentTarget.value as
                  | ""
                  | "sanger"
                  | "short_read"
                  | "long_read",
              )
            }
          >
            <option value="">{langFormat("dataDrive.method.unknown")}</option>
            {(["sanger", "short_read", "long_read"] as const).map((value) => (
              <option key={value} value={value}>
                {langFormat(`sequencingResults.method.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <Checkbox
          checked={circular}
          onChange={(event) => onCircularChange?.(event.currentTarget.checked)}
        >
          {langFormat("verify.circular.label")}
        </Checkbox>
      </section>
    ) : null}
    <div className="ibf-seq-results__analysis-context">
      <div>
        <span>{langFormat("sequencingResults.reference")}</span>
        <strong>{referenceName ?? "—"}</strong>
        <Tag minimal intent={hasReference ? "success" : "warning"}>
          {langFormat(
            hasReference
              ? "sequencingResults.readiness.ready"
              : "sequencingResults.readiness.missing",
          )}
        </Tag>
      </div>
      <div>
        <span>{langFormat("sequencingResults.reads")}</span>
        <strong>{readsMeta}</strong>
        <Tag minimal intent={readsCount > 0 ? "success" : "warning"}>
          {langFormat(
            readsCount > 0
              ? "sequencingResults.readiness.ready"
              : "sequencingResults.readiness.missing",
          )}
        </Tag>
      </div>
      <div>
        <span>{langFormat("sequencingResults.analysis.topology")}</span>
        <strong>
          {langFormat(
            circular
              ? "sequencingResults.analysis.circular"
              : "sequencingResults.analysis.linear",
          )}
        </strong>
        <Tag minimal>
          {langFormat("sequencingResults.analysis.localEngine")}
        </Tag>
      </div>
    </div>
    <div
      className={`ibf-seq-results__analysis-readiness${canRun ? " is-ready" : ""}`}
    >
      <Icon
        icon={
          canRun ? "tick-circle" : analysisPlanned ? "time" : "warning-sign"
        }
      />
      <div>
        <strong>
          {langFormat(
            canRun
              ? "sequencingResults.analysis.readyTitle"
              : analysisPlanned
                ? "sequencingResults.analysis.plannedTitle"
                : !groupingReady
                  ? "sequencingResults.samples.reviewTitle"
                  : "sequencingResults.analysis.blockedTitle",
          )}
        </strong>
        <span>
          {langFormat(
            canRun
              ? "sequencingResults.analysis.readyBody"
              : analysisPlanned
                ? "sequencingResults.analysis.plannedBody"
                : !groupingReady
                  ? "sequencingResults.samples.reviewRequired"
                  : "sequencingResults.analysis.blockedBody",
          )}
        </span>
      </div>
    </div>
    {error ? (
      <div className="ibf-seq-results__error" role="alert">
        {error}
      </div>
    ) : null}
  </section>
);

export default SequencingTaskSetup;
