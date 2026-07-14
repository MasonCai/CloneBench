import { Button, Icon, Tag } from "@blueprintjs/core";

import { describeVariantPositions } from "@/features/sequencing/ui/evidenceDisplay.js";
import type { VerifyResult } from "@/features/sequencing/ui/types";
import { langFormat } from "@/lang";
import type { VerificationRecordSummary } from "@/services/tauri/libraryClient";

import { verdictClass, verdictKey } from "./resultPresentation";
import SangerQualityOverview from "./SangerQualityOverview";
import type { SangerTrimSelection } from "./sangerTrimTypes";
import SequencingEvidencePanels from "./SequencingEvidencePanels";

export type ResultView = "overview" | "alignment" | "quality" | "variants";
type ResultViewIcon = "dashboard" | "comparison" | "pulse" | "changes";

export type ConsequenceInfo = {
  region: string;
  consequence: string;
  residue?: number;
  refAa?: string;
  altAa?: string;
};

export type SampleRun = {
  consequences: ConsequenceInfo[];
  readIndexes: number[];
  result: VerifyResult;
  sampleId: string;
  sampleName: string | null;
  warningCodes: string[];
};

type ImportWarning = {
  message: string;
  messageKey?: string;
  scope: string;
};

type RecordPreview = {
  evidence: {
    alignedReads: number;
    totalReads: number;
    variantCount: number;
  };
  inputFiles: unknown[];
};

type SequencingTaskResultsProps = {
  consequences: ConsequenceInfo[];
  coverage: string;
  error: string | null;
  hasEditorReference: boolean;
  onEditingChange: (editing: boolean) => void;
  onLoadExample: () => void;
  onOpenInEditor: (readIndex: number) => void;
  onResultViewChange: (view: ResultView) => void;
  onSampleSelect: (sample: SampleRun) => void;
  onTrimSelectionChange: (
    readId: string,
    selection: SangerTrimSelection | null,
  ) => Promise<void>;
  readCount: number;
  recordPreview: RecordPreview | null;
  referenceName: string | null;
  refSource: "file" | "library";
  result: VerifyResult | null;
  resultView: ResultView;
  running: boolean;
  sampleRuns: SampleRun[];
  savedRecords: VerificationRecordSummary[];
  selectedSampleId: string;
  syntheticDemo: boolean;
  trimSelections: SangerTrimSelection[];
  warnings: ImportWarning[];
};

const SequencingTaskResults = ({
  consequences,
  coverage,
  error,
  hasEditorReference,
  onEditingChange,
  onLoadExample,
  onOpenInEditor,
  onResultViewChange,
  onSampleSelect,
  onTrimSelectionChange,
  readCount,
  recordPreview,
  referenceName,
  refSource,
  result,
  resultView,
  running,
  sampleRuns,
  savedRecords,
  selectedSampleId,
  syntheticDemo,
  trimSelections,
  warnings,
}: SequencingTaskResultsProps) => (
  <>
    {sampleRuns.length > 1 ? (
      <section className="ibf-seq-results__sample-matrix">
        <div className="ibf-seq-results__section-title">
          <div>
            <h2>{langFormat("sequencingResults.samples.matrixTitle")}</h2>
            <p>{langFormat("sequencingResults.samples.matrixSubtitle")}</p>
          </div>
          <Tag minimal>
            {langFormat("sequencingResults.samples.count", {
              count: sampleRuns.length,
            })}
          </Tag>
        </div>
        <div className="ibf-seq-results__sample-list">
          {sampleRuns.map((sample) => (
            <button
              key={sample.sampleId}
              type="button"
              className={
                sample.sampleId === selectedSampleId ? "is-active" : ""
              }
              onClick={() => onSampleSelect(sample)}
            >
              <span>
                <strong>
                  {sample.sampleName ||
                    langFormat("sequencingResults.samples.unnamed")}
                </strong>
                <small>
                  {langFormat("sequencingResults.samples.readCount", {
                    count: sample.readIndexes.length,
                  })}
                </small>
              </span>
              <Tag
                minimal
                className={`ibf-seq-results__verdict is-${verdictClass(sample.result)}`}
              >
                {langFormat(verdictKey(sample.result))}
              </Tag>
            </button>
          ))}
        </div>
      </section>
    ) : null}

    {result ? (
      <div
        className="ibf-seq-results__result-tabs"
        role="tablist"
        aria-label={langFormat("sequencingResults.resultTabs.label")}
      >
        {(
          [
            ["overview", "dashboard"],
            ["alignment", "comparison"],
            ["quality", "pulse"],
            ["variants", "changes"],
          ] as Array<[ResultView, ResultViewIcon]>
        ).map(([view, icon]) => (
          <Button
            key={view}
            minimal
            small
            active={resultView === view}
            aria-selected={resultView === view}
            role="tab"
            icon={icon}
            onClick={() => onResultViewChange(view)}
          >
            {langFormat(`sequencingResults.resultTabs.${view}`)}
          </Button>
        ))}
      </div>
    ) : null}
    {syntheticDemo ? (
      <div className="ibf-seq-results__synthetic-notice">
        <Icon icon="warning-sign" size={14} />
        <span>{langFormat("verify.synthetic.notice")}</span>
      </div>
    ) : null}
    {running ? (
      <div className="ibf-seq-results__headline is-idle">
        <Icon icon="time" />
        <span>{langFormat("sequencingResults.nextStep.running")}</span>
      </div>
    ) : result ? (
      <div className={`ibf-seq-results__headline is-${verdictClass(result)}`}>
        <Icon
          icon={
            result.importReport.blocked
              ? "help"
              : result.verdict === "PASS"
                ? "tick-circle"
                : result.verdict === "FAIL"
                  ? "error"
                  : "warning-sign"
          }
        />
        <span>
          {result.importReport.blocked
            ? langFormat("sequencingResults.headline.blocked")
            : result.verdict === "PASS"
              ? langFormat("sequencingResults.headline.pass")
              : result.verdict === "FAIL"
                ? langFormat("sequencingResults.headline.fail", {
                    count: result.evidence.variantCount,
                    positions: describeVariantPositions(result.variants, {
                      referenceLength: result.evidence.referenceLength,
                      circular: result.evidence.circular,
                    }),
                  })
                : langFormat("sequencingResults.headline.warn")}
        </span>
      </div>
    ) : (
      <div className="ibf-seq-results__empty-state">
        <span className="ibf-seq-results__empty-icon">
          <Icon icon="timeline-events" size={20} />
        </span>
        <div>
          <strong>{langFormat("sequencingResults.emptyState.title")}</strong>
          <p>{langFormat("sequencingResults.emptyState.body")}</p>
          {error ? (
            <div className="ibf-seq-results__error" role="alert">
              {error}
            </div>
          ) : null}
        </div>
        <Button
          intent="primary"
          icon="lightbulb"
          disabled={running}
          onClick={onLoadExample}
        >
          {langFormat("sequencingResults.loadExample")}
        </Button>
      </div>
    )}

    {error && result ? (
      <div className="ibf-seq-results__error" role="alert">
        {error}
      </div>
    ) : null}

    {result ? (
      <div className="ibf-seq-results__result-section is-quality">
        <SangerQualityOverview
          disabled={running}
          onEditingChange={onEditingChange}
          onSelectionChange={onTrimSelectionChange}
          reads={result.reads}
          selections={trimSelections}
        />
      </div>
    ) : null}

    <SequencingEvidencePanels
      consequences={consequences}
      coverage={coverage}
      hasEditorReference={hasEditorReference}
      onOpenInEditor={onOpenInEditor}
      readCount={readCount}
      recordPreview={recordPreview}
      referenceName={referenceName}
      refSource={refSource}
      result={result}
      savedRecords={savedRecords}
      warnings={warnings}
    />
  </>
);

export default SequencingTaskResults;
