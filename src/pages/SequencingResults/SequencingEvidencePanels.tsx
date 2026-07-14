import { Button, Tag } from "@blueprintjs/core";

import {
  formatNumber,
  formatPercent,
  formatReadRange,
} from "@/features/sequencing/ui/evidenceDisplay.js";
import type { VerifyResult } from "@/features/sequencing/ui/types";
import { consequenceLabel } from "@/features/sequencing/variantConsequence";
import { langFormat } from "@/lang";
import type { VerificationRecordSummary } from "@/services/tauri/libraryClient";

import {
  readStatusKey,
  savedVerdictKey,
  variantChange,
  verdictKey,
} from "./resultPresentation";

type ConsequenceInfo = {
  region: string;
  consequence: string;
  residue?: number;
  refAa?: string;
  altAa?: string;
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

type SequencingEvidencePanelsProps = {
  consequences: ConsequenceInfo[];
  coverage: string;
  hasEditorReference: boolean;
  onOpenInEditor: (readIndex: number) => void;
  readCount: number;
  recordPreview: RecordPreview | null;
  referenceName: string | null;
  refSource: "file" | "library";
  result: VerifyResult | null;
  savedRecords: VerificationRecordSummary[];
  warnings: ImportWarning[];
};

const SequencingEvidencePanels = ({
  consequences,
  coverage,
  hasEditorReference,
  onOpenInEditor,
  readCount,
  recordPreview,
  referenceName,
  refSource,
  result,
  savedRecords,
  warnings,
}: SequencingEvidencePanelsProps) => (
  <>
    {refSource === "library" && savedRecords.length > 0 ? (
      <section className="ibf-seq-results__panel is-saved-records is-overview">
        <h2>
          {langFormat("sequencingResults.saved.title", {
            count: savedRecords.length,
          })}
        </h2>
        <table className="ibf-seq-results__table">
          <thead>
            <tr>
              <th>{langFormat("sequencingResults.saved.when")}</th>
              <th>{langFormat("sequencingResults.col.verdict")}</th>
              <th>{langFormat("sequencingResults.saved.version")}</th>
              <th>{langFormat("sequencingResults.col.coverage")}</th>
              <th>{langFormat("sequencingResults.col.variants")}</th>
            </tr>
          </thead>
          <tbody>
            {savedRecords.map((record) => (
              <tr key={record.id}>
                <td>{record.createdAt.replace("T", " ").slice(0, 16)}</td>
                <td>
                  <Tag minimal>
                    {langFormat(savedVerdictKey(record.verdict))}
                  </Tag>
                </td>
                <td>v{record.sequenceVersion}</td>
                <td>{formatPercent(record.coverage)}</td>
                <td>{formatNumber(record.variantCount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    ) : null}

    <section
      className="ibf-seq-results__metrics is-overview"
      aria-label={langFormat("sequencingResults.table.title")}
    >
      <div>
        <span>{langFormat("sequencingResults.metric.reference")}</span>
        <strong>{referenceName ?? "-"}</strong>
      </div>
      <div>
        <span>{langFormat("sequencingResults.metric.reads")}</span>
        <strong>{result?.evidence.totalReads ?? readCount}</strong>
      </div>
      <div>
        <span>{langFormat("sequencingResults.metric.aligned")}</span>
        <strong>{result?.evidence.alignedReads ?? "-"}</strong>
      </div>
      <div>
        <span>{langFormat("sequencingResults.metric.coverage")}</span>
        <strong>{coverage}</strong>
      </div>
      <div>
        <span>{langFormat("sequencingResults.metric.variants")}</span>
        <strong>{result?.evidence.variantCount ?? "-"}</strong>
      </div>
      <div>
        <span>{langFormat("sequencingResults.metric.warnings")}</span>
        <strong>{warnings.length}</strong>
      </div>
    </section>

    <section className="ibf-seq-results__grid">
      <div className="ibf-seq-results__panel is-alignment">
        <div className="ibf-seq-results__section-title">
          <h2>{langFormat("sequencingResults.reads.title")}</h2>
        </div>
        {result?.reads.length ? (
          <div className="ibf-seq-results__table-wrap">
            <table className="ibf-seq-results__table">
              <thead>
                <tr>
                  <th>{langFormat("sequencingResults.col.read")}</th>
                  <th>{langFormat("sequencingResults.col.status")}</th>
                  <th>{langFormat("sequencingResults.col.range")}</th>
                  <th>{langFormat("sequencingResults.col.identity")}</th>
                  <th>{langFormat("sequencingResults.col.action")}</th>
                </tr>
              </thead>
              <tbody>
                {result.reads.map((read, index) => (
                  <tr key={String(read.id)}>
                    <td>{String(read.id)}</td>
                    <td>{langFormat(readStatusKey(read))}</td>
                    <td>
                      {formatReadRange(
                        read,
                        result.evidence.referenceLength,
                        result.evidence.circular,
                      )}
                    </td>
                    <td>{formatPercent(read.identity)}</td>
                    <td>
                      {refSource === "library" ? (
                        <Button
                          minimal
                          small
                          icon="comparison"
                          disabled={!read.aligned || !hasEditorReference}
                          onClick={() => onOpenInEditor(index)}
                        >
                          {langFormat("sequencingResults.openInEditor")}
                        </Button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="ibf-seq-results__empty">
            {langFormat("sequencingResults.empty")}
          </p>
        )}
      </div>

      <div className="ibf-seq-results__panel is-variants">
        <div className="ibf-seq-results__section-title">
          <h2>{langFormat("sequencingResults.variants.title")}</h2>
        </div>
        {result?.variants.length ? (
          <div className="ibf-seq-results__table-wrap">
            <table className="ibf-seq-results__table">
              <thead>
                <tr>
                  <th>{langFormat("verify.col.type")}</th>
                  <th>{langFormat("verify.col.position")}</th>
                  <th>{langFormat("verify.col.change")}</th>
                  <th>{langFormat("sequencingResults.col.protein")}</th>
                  <th>{langFormat("verify.variants.colRead")}</th>
                </tr>
              </thead>
              <tbody>
                {result.variants.map((variant, index) => (
                  <tr key={`${variant.type}-${variant.refPos}-${index}`}>
                    <td>{variant.type}</td>
                    <td>{formatNumber((variant.refPos ?? 0) + 1)}</td>
                    <td className="ibf-seq-results__mono">
                      {variantChange(variant)}
                    </td>
                    <td className="ibf-seq-results__mono">
                      {consequenceLabel(consequences[index]) || "—"}
                    </td>
                    <td>{String(variant.readId ?? "-")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="ibf-seq-results__empty">
            {result
              ? langFormat("verify.panel.noVariants.warn")
              : langFormat("sequencingResults.empty")}
          </p>
        )}
      </div>
    </section>

    <section className="ibf-seq-results__panel is-variants">
      <div className="ibf-seq-results__section-title">
        <h2>{langFormat("sequencingResults.warnings.title")}</h2>
      </div>
      {warnings.length ? (
        <ul className="ibf-seq-results__warnings">
          {warnings.map((warning, index) => (
            <li key={`${warning.scope}-${index}`}>
              <strong>{warning.scope}</strong>
              <span>
                {warning.messageKey
                  ? langFormat(warning.messageKey)
                  : warning.message}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ibf-seq-results__empty">
          {langFormat("sequencingResults.warnings.none")}
        </p>
      )}
    </section>

    <section className="ibf-seq-results__panel is-overview">
      <div className="ibf-seq-results__section-title">
        <h2>{langFormat("sequencingResults.record.title")}</h2>
        <Tag
          className={`ibf-seq-results__verdict is-${recordPreview ? "pass" : "idle"}`}
        >
          {langFormat(
            recordPreview
              ? "sequencingResults.record.status.ready"
              : "sequencingResults.record.status.pending",
          )}
        </Tag>
      </div>
      {recordPreview ? (
        <div className="ibf-seq-results__record-grid">
          <div>
            <span>{langFormat("sequencingResults.record.source")}</span>
            <strong>
              {langFormat("sequencingResults.record.source.results")}
            </strong>
          </div>
          <div>
            <span>{langFormat("sequencingResults.col.verdict")}</span>
            <strong>{langFormat(verdictKey(result))}</strong>
          </div>
          <div>
            <span>{langFormat("sequencingResults.record.files")}</span>
            <strong>{recordPreview.inputFiles.length}</strong>
          </div>
          <div>
            <span>{langFormat("sequencingResults.record.evidence")}</span>
            <strong>
              {langFormat("sequencingResults.record.evidenceValue", {
                aligned: recordPreview.evidence.alignedReads,
                total: recordPreview.evidence.totalReads,
                variants: recordPreview.evidence.variantCount,
              })}
            </strong>
          </div>
          <div>
            <span>{langFormat("sequencingResults.record.payload")}</span>
            <strong>
              {langFormat("sequencingResults.record.payload.summary")}
            </strong>
          </div>
          <div>
            <span>{langFormat("sequencingResults.record.rawReads")}</span>
            <strong>
              {langFormat("sequencingResults.record.rawReads.excluded")}
            </strong>
          </div>
        </div>
      ) : (
        <p className="ibf-seq-results__empty">
          {langFormat("sequencingResults.record.empty")}
        </p>
      )}
    </section>
  </>
);

export default SequencingEvidencePanels;
