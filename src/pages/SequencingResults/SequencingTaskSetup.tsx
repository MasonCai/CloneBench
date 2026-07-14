import { Icon, Tag } from "@blueprintjs/core";

import { langFormat } from "@/lang";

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
