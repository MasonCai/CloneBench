import { Icon, Tag } from "@blueprintjs/core";

import {
  formatNumber,
  formatPercent,
} from "@/features/sequencing/ui/evidenceDisplay.js";
import { langFormat } from "@/lang";
import type { VerificationRecord } from "@/services/tauri/libraryClient";

type JsonObject = Record<string, unknown>;

type VerificationRecordDetailProps = {
  error: string | null;
  loading: boolean;
  record: VerificationRecord | null;
  verdictClassName: string;
  verdictLabel: string;
};

const parseObject = (value: string): JsonObject => {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as JsonObject)
      : {};
  } catch {
    return {};
  }
};

const objectArray = (value: unknown): JsonObject[] =>
  Array.isArray(value)
    ? value.filter((item): item is JsonObject =>
        Boolean(item && typeof item === "object" && !Array.isArray(item)),
      )
    : [];

const stringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

const formatBytes = (value: unknown): string => {
  const bytes = typeof value === "number" && value >= 0 ? value : null;
  if (bytes === null) return "—";
  if (bytes < 1024) return `${formatNumber(bytes)} B`;
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(bytes / 1024)} KB`;
};

const variantChange = (variant: JsonObject): string => {
  if (variant.type === "insertion") return `+${String(variant.bases ?? "")}`;
  if (variant.type === "deletion") return `-${String(variant.bases ?? "")}`;
  return `${String(variant.ref ?? "?")}→${String(variant.read ?? "?")}`;
};

const readRange = (read: JsonObject): string => {
  if (read.aligned !== true) return "—";
  const start = typeof read.refStart === "number" ? read.refStart + 1 : null;
  const end = typeof read.refEnd === "number" ? read.refEnd : null;
  if (start === null || end === null) return "—";
  return read.crossesOrigin === true ? `${start} ↻ ${end}` : `${start}–${end}`;
};

const collectWarnings = (report: JsonObject): string[] => {
  const inspections = [report.reference, ...objectArray(report.reads)].filter(
    (value): value is JsonObject =>
      Boolean(value && typeof value === "object" && !Array.isArray(value)),
  );
  return [
    ...new Set(
      inspections.flatMap((inspection) => [
        ...stringArray(inspection.blockingErrors),
        ...stringArray(inspection.formatWarnings),
      ]),
    ),
  ];
};

const methodLabelKey = (value: unknown): string =>
  ["sanger", "short_read", "long_read"].includes(String(value))
    ? `sequencingResults.method.${String(value)}`
    : "tasksPage.method.unknown";

const VerificationRecordDetail = ({
  error,
  loading,
  record,
  verdictClassName,
  verdictLabel,
}: VerificationRecordDetailProps) => {
  if (loading) {
    return (
      <div className="ibf-tasks__record-state">
        <Icon icon="time" size={14} />
        <span>{langFormat("tasksPage.record.loading")}</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="ibf-tasks__record-state is-error" role="alert">
        <Icon icon="warning-sign" size={14} />
        <span>{error}</span>
      </div>
    );
  }
  if (!record) return null;

  const evidence = parseObject(record.evidenceJson);
  const analysisParameters =
    evidence.analysisParameters &&
    typeof evidence.analysisParameters === "object" &&
    !Array.isArray(evidence.analysisParameters)
      ? (evidence.analysisParameters as JsonObject)
      : {};
  const files = (() => {
    try {
      return objectArray(JSON.parse(record.inputFilesJson) as unknown);
    } catch {
      return [];
    }
  })();
  const reads = objectArray(evidence.reads);
  const variants = objectArray(evidence.variants);
  const warnings = collectWarnings(parseObject(record.importReportJson));

  return (
    <section className="ibf-tasks__record-detail">
      <div className="ibf-tasks__record-head">
        <div>
          <h3>{langFormat("tasksPage.record.title")}</h3>
          <span>
            {record.createdAt.replace("T", " ").slice(0, 16)} · v
            {record.sequenceVersion}
          </span>
        </div>
        <Tag minimal className={`ibf-tasks__verdict is-${verdictClassName}`}>
          {verdictLabel}
        </Tag>
      </div>

      <div className="ibf-tasks__record-metrics">
        <div>
          <span>{langFormat("tasksPage.col.coverage")}</span>
          <strong>{formatPercent(record.coverage)}</strong>
        </div>
        <div>
          <span>{langFormat("tasksPage.record.reads")}</span>
          <strong>
            {record.alignedReads}/{record.totalReads}
          </strong>
        </div>
        <div>
          <span>{langFormat("tasksPage.col.variants")}</span>
          <strong>{formatNumber(record.variantCount)}</strong>
        </div>
        <div>
          <span>{langFormat("tasksPage.record.topology")}</span>
          <strong>
            {langFormat(
              record.referenceCircular
                ? "sequencingResults.analysis.circular"
                : "sequencingResults.analysis.linear",
            )}
          </strong>
        </div>
      </div>

      <dl className="ibf-tasks__record-provenance">
        <div>
          <dt>{langFormat("tasksPage.col.reference")}</dt>
          <dd>{record.referenceName}</dd>
        </div>
        <div>
          <dt>{langFormat("tasksPage.record.engine")}</dt>
          <dd>
            {String(evidence.engine ?? "—")} ·{" "}
            {String(evidence.engineVersion ?? "—")}
          </dd>
        </div>
        <div>
          <dt>{langFormat("tasksPage.record.method")}</dt>
          <dd>{langFormat(methodLabelKey(analysisParameters.method))}</dd>
        </div>
        <div>
          <dt>{langFormat("tasksPage.record.source")}</dt>
          <dd>
            {langFormat(
              record.sourceSurface === "editor"
                ? "tasksPage.record.source.editor"
                : "tasksPage.record.source.workspace",
            )}
          </dd>
        </div>
      </dl>

      <h4>{langFormat("tasksPage.record.files")}</h4>
      {files.length > 0 ? (
        <div className="ibf-tasks__record-table">
          {files.map((file, index) => (
            <div key={`${String(file.name)}-${index}`}>
              <span title={String(file.name ?? "")}>
                {String(file.name ?? "—")}
              </span>
              <small>{String(file.role ?? "input")}</small>
              <small>{formatBytes(file.bytes)}</small>
            </div>
          ))}
        </div>
      ) : (
        <p className="ibf-tasks__record-empty">
          {langFormat("tasksPage.record.none")}
        </p>
      )}

      <h4>{langFormat("tasksPage.record.readEvidence")}</h4>
      {reads.length > 0 ? (
        <div className="ibf-tasks__record-table is-reads">
          {reads.map((read, index) => (
            <div key={`${String(read.id)}-${index}`}>
              <span title={String(read.id ?? "")}>
                {String(read.id ?? "—")}
              </span>
              <small>
                {langFormat(
                  read.aligned === true
                    ? "tasksPage.record.aligned"
                    : "tasksPage.record.unaligned",
                )}
              </small>
              <small>{readRange(read)}</small>
              <small>
                {typeof read.identity === "number"
                  ? formatPercent(read.identity)
                  : "—"}
              </small>
            </div>
          ))}
        </div>
      ) : (
        <p className="ibf-tasks__record-empty">
          {langFormat("tasksPage.record.none")}
        </p>
      )}

      {variants.length > 0 ? (
        <>
          <h4>{langFormat("tasksPage.record.variantEvidence")}</h4>
          <div className="ibf-tasks__record-table is-variants">
            {variants.map((variant, index) => (
              <div
                key={`${String(variant.type)}-${String(variant.refPos)}-${index}`}
              >
                <span>{String(variant.type ?? "—")}</span>
                <small>
                  {typeof variant.refPos === "number"
                    ? formatNumber(variant.refPos + 1)
                    : "—"}
                </small>
                <small>{variantChange(variant)}</small>
                <small>{String(variant.readId ?? "—")}</small>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {warnings.length > 0 ? (
        <>
          <h4>{langFormat("tasksPage.record.warnings")}</h4>
          <ul className="ibf-tasks__record-warnings">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </>
      ) : null}

      <div className="ibf-tasks__record-privacy">
        <Icon icon="shield" size={13} />
        <span>{langFormat("tasksPage.record.privacy")}</span>
      </div>
    </section>
  );
};

export default VerificationRecordDetail;
