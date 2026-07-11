import "./FormatToolsDialog.css";

import { Dialog } from "@blueprintjs/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import {
  combineFasta,
  parseFasta,
  reverseComplementFasta,
  splitFastaByRecord,
  writeFasta,
} from "@/features/formats/fastaTools.js";
import { formatFidelityAudit } from "@/features/formats/formatFidelityAudit.js";
import {
  classifyImportMessage,
  hasLossyImportMessages,
  shouldWarnBeforeFastaExport,
} from "@/features/formats/formatWarnings.js";
import { genbankRoundTripAudit } from "@/features/formats/genbankRoundTripAudit.js";
import {
  exportSequenceRecord,
  listSequenceFormatProfiles,
  parseSequenceInput,
} from "@/features/formats/sequenceFormatIo.js";
import { langFormat } from "@/lang";

import { toolLabel } from "./toolLabel";

// Tools > Convert surface. It is a thin UI over deterministic format engines;
// parsing, export lossiness, warning classification, and round-trip checks stay
// in src/features/formats.

const DialogBox = Dialog as unknown as (props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon: string;
  className: string;
  children: ReactNode;
}) => JSX.Element;

const FORMAT_TOOLS = [
  {
    id: "convert.parse-fasta",
    label: "Clean / validate FASTA",
    mode: "parse",
  },
  { id: "convert.write-fasta", label: "FASTA formatter", mode: "write" },
  { id: "convert.split-fasta", label: "Split FASTA", mode: "split" },
  { id: "convert.combine-fasta", label: "Combine FASTA", mode: "combine" },
  {
    id: "convert.reverse-complement-fasta",
    label: "Reverse-complement FASTA",
    mode: "reverse",
  },
  {
    id: "convert.format-warnings",
    label: "Format safety warnings",
    mode: "warnings",
    internal: true,
  },
  {
    id: "convert.sequence-format-io",
    label: "GenBank and FASTA conversion",
    mode: "io",
  },
  {
    id: "convert.format-fidelity-audit",
    label: "Format fidelity audit",
    mode: "audit",
    internal: true,
  },
  {
    id: "convert.genbank-roundtrip-audit",
    label: "GenBank round-trip audit",
    mode: "genbank",
    internal: true,
  },
] as const;

type FormatTool = (typeof FORMAT_TOOLS)[number];
type FormatToolId = FormatTool["id"];
type FormatMode = FormatTool["mode"];

const isVisibleFormatTool = (tool: FormatTool) =>
  !("internal" in tool && tool.internal);
const DEFAULT_FORMAT_TOOL = FORMAT_TOOLS[0]!;
const VISIBLE_FORMAT_TOOLS = FORMAT_TOOLS.filter(isVisibleFormatTool);

export const FORMAT_TOOL_IDS = new Set<string>(
  VISIBLE_FORMAT_TOOLS.map((tool) => tool.id),
);

type UiRecord = {
  description?: string;
  id?: unknown;
  length?: number;
  name?: unknown;
  sequence?: string;
};
type UiFile = {
  fileName: string;
  record: UiRecord;
  text: string;
};
type SummaryRow = { label: string; value: ReactNode };
type SeverityRow = { message: string; severity: string };
type ProfileRow = {
  exportStatus: string;
  id: string;
  label: string;
  notes: string[];
  parseStatus: string;
  roundTrip: string;
};
type AuditCheck = {
  id: string;
  passed: boolean;
  severity: string;
};
type FormatResult = {
  checks?: AuditCheck[];
  files?: UiFile[];
  ok?: boolean;
  pending?: boolean;
  profileRows?: ProfileRow[];
  reason?: string;
  records?: UiRecord[];
  severityRows?: SeverityRow[];
  summaryRows?: SummaryRow[];
  text?: string;
  warnings?: string[];
};
type SequenceIoParseResult = {
  format?: string | null;
  lossy?: boolean;
  ok: boolean;
  reason?: string;
  records: UiRecord[];
  warnings: string[];
};
type SequenceIoExportResult = {
  format?: string | null;
  lossy?: boolean;
  ok: boolean;
  reason?: string;
  text?: string;
  warnings?: string[];
};
type FormatAuditResult = {
  checks?: AuditCheck[];
  exportedText?: string;
  lossy?: boolean;
  ok: boolean;
  passed?: boolean;
  reason?: string;
  summary?: { failedCheckCount?: number; warningCount?: number };
  supported?: boolean;
  warnings?: string[];
};
type FormatControlOptions = {
  fileName?: string;
  format?: string;
  includeExportedText?: boolean;
  lineWidth?: number;
  sequenceKind?: string;
};

const runParseSequenceInput = parseSequenceInput as unknown as (
  input: string,
  opts?: FormatControlOptions,
) => Promise<SequenceIoParseResult>;
const runExportSequenceRecord = exportSequenceRecord as unknown as (
  record: UiRecord,
  opts?: FormatControlOptions,
) => SequenceIoExportResult;
const runFormatFidelityAudit = formatFidelityAudit as unknown as (
  input: string,
  opts?: FormatControlOptions,
) => Promise<FormatAuditResult>;
const runGenbankRoundTripAudit = genbankRoundTripAudit as unknown as (
  input: string,
) => Promise<FormatAuditResult & { summary?: Record<string, unknown> }>;

const DEFAULT_FASTA = [
  ">insert_1 example",
  "ATGACCATGATTACGCCAAGCTTGATATCGAATTC",
  ">insert_2",
  "GGTCTCAGGTACCGGATCC",
].join("\n");
const DEFAULT_MESSAGES = [
  "Imported 1 sequence",
  "Sequence construct_v2: Invalid character(s) detected and removed: x",
  "Error: parser recovered after truncating a malformed qualifier",
].join("\n");
const DEFAULT_GENBANK = [
  "LOCUS       synthetic             60 bp    DNA     circular SYN 01-JAN-2026",
  "FEATURES             Location/Qualifiers",
  "     misc_feature    5..20",
  '                     /label="demo_feature"',
  "     primer_bind     complement(30..44)",
  '                     /label="demo_primer"',
  "ORIGIN",
  "        1 atgaccatga ttacgccaag cttgatatcg aattcggtct caggtaccgg atcc",
  "//",
].join("\n");
const RICH_EXPORT_RECORD = {
  name: "annotated_local",
  sequence: "ATGCATGCATGC",
  circular: true,
  features: [{ name: "tag", type: "misc_feature", start: 1, end: 5 }],
  primers: [{ name: "p1", type: "primer_bind", start: 2, end: 6 }],
};
const FORMAT_OPTIONS = [
  "auto",
  "fasta",
  "genbank",
  "plasmidsaurus-gbk",
  "ape",
  "teselagen-json",
  "embl",
  "dna-binary",
];
const EXPORT_FORMAT_OPTIONS = ["fasta", "genbank", "teselagen-json", "embl"];

// User-facing display names for the internal format ids above. Keeps the raw
// kebab ids (e.g. "teselagen-json") out of the UI.
const FORMAT_LABELS: Record<string, string> = {
  auto: "Auto-detect",
  fasta: "FASTA",
  genbank: "GenBank",
  "plasmidsaurus-gbk": "Plasmidsaurus .gbk",
  ape: "ApE GenBank",
  "teselagen-json": "JSON (structured)",
  embl: "EMBL",
  "dna-binary": ".dna",
};
const formatLabel = (format: string) => FORMAT_LABELS[format] ?? format;

const lineCount = (value: string) =>
  value.trim() ? value.split(/\r?\n/).length : 0;

const splitLines = (value: string) =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

const yesNo = (value: boolean) =>
  langFormat(value ? "formatTools.yes" : "formatTools.no");

const defaultTextForMode = (mode: FormatMode) =>
  mode === "warnings"
    ? DEFAULT_MESSAGES
    : mode === "genbank"
      ? DEFAULT_GENBANK
      : DEFAULT_FASTA;

const recordId = (record: UiRecord, index: number) =>
  String(record.id ?? record.name ?? `record_${index + 1}`);

const recordLength = (record: UiRecord) =>
  typeof record.length === "number"
    ? record.length
    : String(record.sequence ?? "").length;

const getResultText = (result: FormatResult) => {
  if (result.text) return result.text;
  if (result.files?.length) {
    return result.files
      .map((file) => `# ${file.fileName}\n${file.text.trim()}`)
      .join("\n\n");
  }
  return "";
};

const resultFromWrite = (
  text: string,
  opts: { alphabet: string; lineWidth: number },
): FormatResult => {
  const parsed = parseFasta(text, opts);
  if (!parsed.ok) return parsed as FormatResult;
  const written = writeFasta(parsed.records, opts);
  return {
    ...(written as FormatResult),
    records: parsed.records,
    warnings: [...parsed.warnings, ...(written.warnings ?? [])],
  };
};

const resultFromWarnings = (text: string, sequenceKind: string) => {
  const messages = splitLines(text);
  const severityRows = messages.map((message) => ({
    message,
    severity: classifyImportMessage(message, /error/i.test(message)),
  }));
  const lossy = hasLossyImportMessages(messages);
  const richFastaWarning = shouldWarnBeforeFastaExport(RICH_EXPORT_RECORD, {
    sequenceKind,
  });
  return {
    ok: true,
    severityRows,
    summaryRows: [
      {
        label: langFormat("formatTools.summary.messages"),
        value: messages.length,
      },
      {
        label: langFormat("formatTools.summary.lossyImport"),
        value: yesNo(lossy),
      },
      {
        label: langFormat("formatTools.summary.richFastaWarning"),
        value: yesNo(richFastaWarning),
      },
    ],
    warnings: severityRows
      .filter((row) => row.severity !== "info")
      .map((row) => row.message),
  } satisfies FormatResult;
};

const profileRows = (): ProfileRow[] =>
  listSequenceFormatProfiles() as ProfileRow[];

const FormatResultView = ({ result }: { result: FormatResult }) => {
  const output = getResultText(result);
  const records = result.records ?? [];
  if (result.pending) {
    return (
      <div className="ibf-format__result ibf-format__result--invalid">
        {langFormat("formatTools.pending")}
      </div>
    );
  }
  if (!result.ok) {
    return (
      <div className="ibf-format__result ibf-format__result--invalid">
        {result.reason ?? langFormat("formatTools.invalid")}
      </div>
    );
  }
  return (
    <div className="ibf-format__result">
      {result.summaryRows?.length ? (
        <div className="ibf-format__table-wrap">
          <table className="ibf-format__table">
            <thead>
              <tr>
                <th>{langFormat("formatTools.col.item")}</th>
                <th>{langFormat("formatTools.col.value")}</th>
              </tr>
            </thead>
            <tbody>
              {result.summaryRows.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td>{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {result.profileRows?.length ? (
        <div className="ibf-format__table-wrap">
          <table className="ibf-format__table">
            <thead>
              <tr>
                <th>{langFormat("formatTools.col.format")}</th>
                <th>{langFormat("formatTools.col.parse")}</th>
                <th>{langFormat("formatTools.col.export")}</th>
                <th>{langFormat("formatTools.col.roundTrip")}</th>
                <th>{langFormat("formatTools.col.note")}</th>
              </tr>
            </thead>
            <tbody>
              {result.profileRows.map((profile) => (
                <tr key={profile.id}>
                  <td>{profile.label}</td>
                  <td>{profile.parseStatus}</td>
                  <td>{profile.exportStatus}</td>
                  <td>{profile.roundTrip}</td>
                  <td>{profile.notes.join(" ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {result.severityRows?.length ? (
        <div className="ibf-format__table-wrap">
          <table className="ibf-format__table">
            <thead>
              <tr>
                <th>{langFormat("formatTools.col.severity")}</th>
                <th>{langFormat("formatTools.col.message")}</th>
              </tr>
            </thead>
            <tbody>
              {result.severityRows.map((row, index) => (
                <tr key={`${row.severity}:${index}`}>
                  <td>{row.severity}</td>
                  <td>{row.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {records.length ? (
        <div className="ibf-format__table-wrap">
          <table className="ibf-format__table">
            <thead>
              <tr>
                <th>{langFormat("formatTools.col.record")}</th>
                <th>{langFormat("formatTools.col.length")}</th>
                <th>{langFormat("formatTools.col.note")}</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record, index) => (
                <tr key={`${recordId(record, index)}:${index}`}>
                  <td>{recordId(record, index)}</td>
                  <td>{recordLength(record)}</td>
                  <td>{record.description ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {result.checks?.length ? (
        <div className="ibf-format__table-wrap">
          <table className="ibf-format__table">
            <thead>
              <tr>
                <th>{langFormat("formatTools.col.check")}</th>
                <th>{langFormat("formatTools.col.status")}</th>
                <th>{langFormat("formatTools.col.severity")}</th>
              </tr>
            </thead>
            <tbody>
              {result.checks.map((check) => (
                <tr key={check.id}>
                  <td>{check.id}</td>
                  <td>
                    {check.passed
                      ? langFormat("formatTools.passed")
                      : langFormat("formatTools.failed")}
                  </td>
                  <td>{check.severity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {result.files?.length ? (
        <div className="ibf-format__files">
          {result.files.map((file) => (
            <div className="ibf-format__file" key={file.fileName}>
              <strong>{file.fileName}</strong>
              <span>
                {recordId(file.record, 0)} · {recordLength(file.record)} bp
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {output ? (
        <label className="ibf-format__field">
          <span className="ibf-format__field-head">
            <span>{langFormat("formatTools.output")}</span>
            <span className="ibf-format__field-meta">
              {langFormat("formatTools.outputMeta", {
                chars: String(output.length),
                lines: String(lineCount(output)),
              })}
            </span>
          </span>
          <textarea readOnly value={output} />
        </label>
      ) : null}
      {result.warnings?.length ? (
        <div className="ibf-format__warnings">
          <strong>{langFormat("formatTools.warnings")}</strong>
          <ul>
            {result.warnings.map((warning, index) => (
              <li key={`${warning}:${index}`}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="ibf-format__ok">
          {langFormat("formatTools.noWarnings")}
        </div>
      )}
    </div>
  );
};

const FormatToolsDialog = ({
  isOpen,
  onClose,
  initialTool,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialTool?: string | null;
}) => {
  const [activeId, setActiveId] = useState<FormatToolId>("convert.parse-fasta");
  const [text, setText] = useState(DEFAULT_FASTA);
  const [alphabet, setAlphabet] = useState("dna");
  const [lineWidth, setLineWidth] = useState("80");
  const [fileName, setFileName] = useState("records.fa");
  const [inputFormat, setInputFormat] = useState("auto");
  const [exportFormat, setExportFormat] = useState("fasta");
  const [sequenceKind, setSequenceKind] = useState("dna");
  const [ioResult, setIoResult] = useState<FormatResult>({ ok: true });
  const [auditResult, setAuditResult] = useState<FormatResult>({ ok: true });

  const activateTool = (tool: FormatTool) => {
    setActiveId(tool.id);
    setText(defaultTextForMode(tool.mode));
  };

  useEffect(() => {
    if (
      isOpen &&
      initialTool &&
      VISIBLE_FORMAT_TOOLS.some((tool) => tool.id === initialTool)
    ) {
      const tool = VISIBLE_FORMAT_TOOLS.find(
        (entry) => entry.id === initialTool,
      );
      if (tool) activateTool(tool);
    }
  }, [isOpen, initialTool]);

  const active =
    VISIBLE_FORMAT_TOOLS.find((tool) => tool.id === activeId) ??
    DEFAULT_FORMAT_TOOL;
  const lineWidthNumber = Number(lineWidth);
  const opts = {
    alphabet,
    lineWidth: Number.isFinite(lineWidthNumber) ? lineWidthNumber : 80,
  };
  const syncResult = useMemo<FormatResult>(() => {
    switch (active.mode) {
      case "combine":
        return combineFasta([text], opts) as FormatResult;
      case "reverse":
        return reverseComplementFasta(text, opts) as FormatResult;
      case "split":
        return splitFastaByRecord(text, opts) as FormatResult;
      case "write":
        return resultFromWrite(text, opts);
      case "warnings":
        return resultFromWarnings(text, sequenceKind);
      case "parse":
      default:
        return parseFasta(text, opts) as FormatResult;
    }
  }, [active.mode, alphabet, lineWidth, sequenceKind, text]);

  useEffect(() => {
    if (active.mode !== "io") return;
    let cancelled = false;
    setIoResult({ ok: true, pending: true });
    void (async () => {
      try {
        const parsed = await runParseSequenceInput(text, {
          fileName,
          format: inputFormat === "auto" ? undefined : inputFormat,
        });
        if (cancelled) return;
        if (!parsed.ok) {
          setIoResult(parsed as FormatResult);
          return;
        }
        const [record] = parsed.records;
        if (!record) {
          setIoResult({
            ok: false,
            reason: langFormat("formatTools.noParsedRecords"),
          });
          return;
        }
        const exported = runExportSequenceRecord(record, {
          format: exportFormat,
          lineWidth: opts.lineWidth,
          sequenceKind,
        });
        setIoResult({
          ok: exported.ok,
          reason: exported.reason,
          records: parsed.records,
          text: exported.text,
          warnings: [...parsed.warnings, ...(exported.warnings ?? [])],
          profileRows: profileRows(),
          summaryRows: [
            {
              label: langFormat("formatTools.summary.importFormat"),
              value: parsed.format,
            },
            {
              label: langFormat("formatTools.summary.parsedRecords"),
              value: parsed.records.length,
            },
            {
              label: langFormat("formatTools.summary.exportFormat"),
              value: exported.format,
            },
            {
              label: langFormat("formatTools.summary.lossyImport"),
              value: yesNo(Boolean(parsed.lossy || exported.lossy)),
            },
          ],
        });
      } catch (error) {
        if (!cancelled) {
          setIoResult({
            ok: false,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active.mode, exportFormat, fileName, inputFormat, sequenceKind, text]);

  useEffect(() => {
    if (active.mode !== "audit" && active.mode !== "genbank") return;
    let cancelled = false;
    setAuditResult({ ok: true, pending: true });
    void (async () => {
      try {
        const audit =
          active.mode === "genbank"
            ? await runGenbankRoundTripAudit(text)
            : await runFormatFidelityAudit(text, {
                fileName,
                format: inputFormat === "auto" ? undefined : inputFormat,
                includeExportedText: true,
              });
        if (cancelled) return;
        const genbankSummary = audit.summary as
          | {
              circular?: boolean | null;
              featureCount?: number;
              name?: string | null;
              primerCount?: number;
              sequenceLength?: number;
            }
          | undefined;
        setAuditResult({
          ok: audit.ok,
          reason: audit.reason,
          text: audit.exportedText,
          warnings: audit.warnings,
          checks: audit.checks,
          summaryRows:
            active.mode === "genbank"
              ? [
                  {
                    label: langFormat("formatTools.summary.name"),
                    value: genbankSummary?.name ?? "-",
                  },
                  {
                    label: langFormat("formatTools.summary.length"),
                    value: genbankSummary?.sequenceLength ?? 0,
                  },
                  {
                    label: langFormat("formatTools.summary.circular"),
                    value: yesNo(Boolean(genbankSummary?.circular)),
                  },
                  {
                    label: langFormat("formatTools.summary.featureCount"),
                    value: genbankSummary?.featureCount ?? 0,
                  },
                  {
                    label: langFormat("formatTools.summary.primerCount"),
                    value: genbankSummary?.primerCount ?? 0,
                  },
                  {
                    label: langFormat("formatTools.summary.auditPassed"),
                    value: yesNo(Boolean(audit.passed)),
                  },
                  {
                    label: langFormat("formatTools.summary.failedChecks"),
                    value: audit.summary?.failedCheckCount ?? 0,
                  },
                ]
              : [
                  {
                    label: langFormat("formatTools.summary.supported"),
                    value: yesNo(Boolean(audit.supported)),
                  },
                  {
                    label: langFormat("formatTools.summary.auditPassed"),
                    value: yesNo(Boolean(audit.passed)),
                  },
                  {
                    label: langFormat("formatTools.summary.auditLossy"),
                    value: yesNo(Boolean(audit.lossy)),
                  },
                  {
                    label: langFormat("formatTools.summary.failedChecks"),
                    value: audit.summary?.failedCheckCount ?? 0,
                  },
                  {
                    label: langFormat("formatTools.summary.warningCount"),
                    value: audit.summary?.warningCount ?? 0,
                  },
                ],
        });
      } catch (error) {
        if (!cancelled) {
          setAuditResult({
            ok: false,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active.mode, fileName, inputFormat, text]);

  const result =
    active.mode === "io"
      ? ioResult
      : active.mode === "audit" || active.mode === "genbank"
        ? auditResult
        : syncResult;
  const showAlphabet = ["parse", "write", "split", "combine"].includes(
    active.mode,
  );
  const showLineWidth = ["write", "split", "combine", "reverse", "io"].includes(
    active.mode,
  );
  const showFormatControls = active.mode === "io" || active.mode === "audit";
  const inputLabel =
    active.mode === "warnings"
      ? langFormat("formatTools.inputMessages")
      : active.mode === "io" || active.mode === "audit"
        ? langFormat("formatTools.inputSequence")
        : active.mode === "genbank"
          ? langFormat("formatTools.inputGenbank")
          : langFormat("formatTools.inputFasta");

  return (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("formatTools.title")}
      icon="exchange"
      className="ibf-format"
    >
      <div className="ibf-format__body">
        <nav
          className="ibf-format__nav"
          aria-label={langFormat("formatTools.title")}
        >
          {VISIBLE_FORMAT_TOOLS.map((tool) => (
            <button
              type="button"
              key={tool.id}
              className={`ibf-format__nav-item${tool.id === active.id ? " is-active" : ""}`}
              onClick={() => activateTool(tool)}
            >
              {toolLabel({ id: tool.id, label: tool.label })}
            </button>
          ))}
        </nav>
        <div className="ibf-format__panel">
          <div className="ibf-format__controls">
            {showAlphabet ? (
              <label>
                <span>{langFormat("formatTools.alphabet")}</span>
                <select
                  value={alphabet}
                  onChange={(e) => setAlphabet(e.currentTarget.value)}
                >
                  <option value="dna">DNA</option>
                  <option value="protein">Protein</option>
                  <option value="raw">Raw</option>
                </select>
              </label>
            ) : null}
            {showLineWidth ? (
              <label>
                <span>{langFormat("formatTools.lineWidth")}</span>
                <input
                  type="number"
                  value={lineWidth}
                  onChange={(e) => setLineWidth(e.currentTarget.value)}
                />
              </label>
            ) : null}
            {active.mode === "warnings" || active.mode === "io" ? (
              <label>
                <span>{langFormat("formatTools.sequenceKind")}</span>
                <select
                  value={sequenceKind}
                  onChange={(e) => setSequenceKind(e.currentTarget.value)}
                >
                  <option value="dna">DNA</option>
                  <option value="protein">Protein</option>
                </select>
              </label>
            ) : null}
            {showFormatControls ? (
              <>
                <label>
                  <span>{langFormat("formatTools.fileName")}</span>
                  <input
                    value={fileName}
                    onChange={(e) => setFileName(e.currentTarget.value)}
                  />
                </label>
                <label>
                  <span>{langFormat("formatTools.inputFormat")}</span>
                  <select
                    value={inputFormat}
                    onChange={(e) => setInputFormat(e.currentTarget.value)}
                  >
                    {FORMAT_OPTIONS.map((format) => (
                      <option key={format} value={format}>
                        {formatLabel(format)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : null}
            {active.mode === "io" ? (
              <label>
                <span>{langFormat("formatTools.exportFormat")}</span>
                <select
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.currentTarget.value)}
                >
                  {EXPORT_FORMAT_OPTIONS.map((format) => (
                    <option key={format} value={format}>
                      {formatLabel(format)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          <label className="ibf-format__field">
            <span className="ibf-format__field-head">
              <span>{inputLabel}</span>
              <span className="ibf-format__field-meta">
                {langFormat("formatTools.inputMeta", {
                  chars: String(text.length),
                  lines: String(lineCount(text)),
                })}
              </span>
            </span>
            <textarea
              value={text}
              onChange={(e) => setText(e.currentTarget.value)}
            />
          </label>
          <FormatResultView result={result} />
        </div>
      </div>
    </DialogBox>
  );
};

export default FormatToolsDialog;
