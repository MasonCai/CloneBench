import { Button, Icon, type IconName, Spinner } from "@blueprintjs/core";
import { useEffect, useState } from "react";

import { chromatogramQc } from "@/features/sequencing/chromatogramQc";
import { parseAndVerify } from "@/features/sequencing/parseSequencingFiles";
import { sequencingToAlignmentTracks } from "@/features/sequencing/sequencingToAlignmentTracks";
import { syntheticChromatogram } from "@/features/sequencing/syntheticChromatogram";
import type {
  PerReadResult,
  PickedFile,
  VerifyResult,
} from "@/features/sequencing/ui/types";
import { langFormat } from "@/lang";
import type {
  VerificationRecord,
  VerificationRecordSummary,
} from "@/services/tauri/libraryClient";

import ToolInputContextHeader, {
  type ToolInputContext,
} from "./ToolInputContextHeader";

// Dock "Verify" tab. The OPEN design in the editor is the reference: we wrap its
// sequence as a FASTA File, run the pure parse -> verify pipeline against the
// picked read files, then hand the verdict to the editor, which renders the read
// tracks (OVE AlignmentView) + verdict in a panel. No biology is computed here —
// it only consumes verifySequencing + the sequencingToAlignmentTracks adapter.

type StoreLike = {
  getState: () => {
    VectorEditor?: Record<
      string,
      {
        sequenceData?: { name?: string; sequence?: string; circular?: boolean };
      }
    >;
  };
};

export type AlignmentRun = ReturnType<typeof sequencingToAlignmentTracks>;
export type VerificationInputFile = {
  bytes: number;
  name: string;
  role: "read";
};

const asFile = (name: string, content: string): PickedFile => ({
  name,
  content: new File([content], name, { type: "text/plain" }),
});

const recordInputFiles = (record: VerificationRecord | null) => {
  if (!record) return [];
  try {
    const parsed = JSON.parse(record.inputFilesJson) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter(
          (file): file is { bytes?: number; name: string; role?: string } =>
            Boolean(
              file &&
                typeof file === "object" &&
                "name" in file &&
                typeof file.name === "string",
            ),
        )
      : [];
  } catch {
    return [];
  }
};

type RunStatus = "idle" | "running" | "done" | "error";
type PerReadChromatogram = NonNullable<PerReadResult["chromatogramData"]>;

// Map verdict (+ blocked) -> display modifier, icon, and the shared verify.*
// label key. blocked comes back as PASS_WITH_WARNINGS but must not read as pass.
export const verdictMeta = (
  verdict: string,
  blocked: boolean,
): { mod: string; icon: IconName; labelKey: string } => {
  if (blocked)
    return { mod: "blocked", icon: "help", labelKey: "verify.verdict.blocked" };
  if (verdict === "PASS")
    return {
      mod: "pass",
      icon: "tick-circle",
      labelKey: "verify.verdict.pass",
    };
  if (verdict === "FAIL")
    return { mod: "fail", icon: "error", labelKey: "verify.verdict.fail" };
  return { mod: "warn", icon: "warning-sign", labelKey: "verify.verdict.warn" };
};

const VerifyTab = ({
  store,
  editorName,
  contextKey,
  currentResult = null,
  referenceContext,
  alignmentId,
  onShowAlignment,
  onClearAlignment,
  canSaveEvidence = false,
  savingEvidence = false,
  savedRecords = [],
  onSaveEvidence,
  currentSequenceVersion,
  onOpenSavedRecord,
}: {
  store: StoreLike;
  editorName: string;
  contextKey: string;
  currentResult?: VerifyResult | null;
  referenceContext?: ToolInputContext;
  alignmentId: string;
  onShowAlignment: (
    run: AlignmentRun,
    result: VerifyResult,
    source: {
      circular: boolean;
      inputFiles: VerificationInputFile[];
      sequence: string;
    },
  ) => void;
  onClearAlignment: () => void;
  canSaveEvidence?: boolean;
  savingEvidence?: boolean;
  savedRecords?: VerificationRecordSummary[];
  onSaveEvidence?: () => void;
  currentSequenceVersion?: number;
  onOpenSavedRecord?: (id: string) => Promise<VerificationRecord>;
}) => {
  const [reads, setReads] = useState<PickedFile[]>([]);
  const [status, setStatus] = useState<RunStatus>("idle");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syntheticDemo, setSyntheticDemo] = useState(false);
  const [selectedRecord, setSelectedRecord] =
    useState<VerificationRecord | null>(null);
  const [loadingRecordId, setLoadingRecordId] = useState<string | null>(null);

  useEffect(() => {
    setStatus("idle");
    setResult(null);
    setError(null);
    setSyntheticDemo(false);
    setSelectedRecord(null);
  }, [contextKey]);

  const designOf = () => {
    const sd = store.getState()?.VectorEditor?.[editorName]?.sequenceData;
    return {
      name: sd?.name?.trim() || "design",
      sequence: sd?.sequence ?? "",
      circular: Boolean(sd?.circular),
    };
  };

  const reset = () => {
    setStatus("idle");
    setResult(null);
    setError(null);
    setSyntheticDemo(false);
    onClearAlignment();
  };
  const pickReads = (list: FileList | null) => {
    const files = list
      ? Array.from(list).map((f) => ({ name: f.name, content: f }))
      : [];
    setReads(files);
    setSyntheticDemo(false);
    reset();
  };

  const runWith = async (
    readFiles: PickedFile[],
    isCircular: boolean,
    demoChromatograms: Record<string, PerReadChromatogram> = {},
  ) => {
    const design = designOf();
    if (!design.sequence) {
      setError(langFormat("verify.run.noDesign"));
      setStatus("error");
      return;
    }
    setStatus("running");
    setError(null);
    try {
      const referenceFile = asFile(
        `${design.name}.fasta`,
        `>${design.name}\n${design.sequence}\n`,
      );
      const parsedResult = (await parseAndVerify(
        { reference: referenceFile, reads: readFiles },
        { circular: isCircular },
      )) as VerifyResult;
      const r = {
        ...parsedResult,
        reads: parsedResult.reads.map((read) => {
          const chromatogramData = demoChromatograms[String(read.id)];
          return chromatogramData
            ? {
                ...read,
                chromatogramData,
                chromatogramQc: chromatogramQc({ chromatogramData }),
              }
            : read;
        }),
      } as VerifyResult;
      setResult(r);
      setStatus("done");
      if (r.importReport.blocked) {
        onClearAlignment();
      } else {
        onShowAlignment(
          sequencingToAlignmentTracks(r, design.sequence, {
            id: alignmentId,
            name: langFormat("verify.panel.title"),
            alignmentType: langFormat("verify.panel.title"),
            referenceName: langFormat("verify.panel.referenceTrack"),
          }),
          r,
          {
            circular: isCircular,
            inputFiles: readFiles.map((file) => ({
              bytes: file.content.size,
              name: file.name,
              role: "read",
            })),
            sequence: design.sequence,
          },
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setResult(null);
      setStatus("error");
      onClearAlignment();
      window.toastr?.error?.(langFormat("verify.error.title"));
    }
  };

  // Two clearly-labeled SYNTHETIC demo reads derived from the open design, so a
  // new user sees the verdict engine work out-of-the-box: one clean read (clean
  // coverage) and one with a single introduced substitution, so a variant is
  // called and rendered on the map with a non-PASS verdict. This is demo
  // scaffolding, not real sequencing data — the filenames say "synthetic".
  const loadExample = () => {
    const design = designOf();
    if (!design.sequence) {
      setError(langFormat("verify.run.noDesign"));
      setStatus("error");
      return;
    }
    const seq = design.sequence;
    const cleanStart = 0;
    const cleanWindow = seq.slice(cleanStart, cleanStart + 600) || seq;
    const clean = asFile(
      "example-synthetic-clean.fasta",
      `>example-synthetic-clean\n${cleanWindow}\n`,
    );

    const varStart = Math.max(0, Math.min(800, seq.length - 400));
    const varBases = (seq.slice(varStart, varStart + 500) || seq).split("");
    const mid = Math.floor(varBases.length / 2);
    const flip: Record<string, string> = { A: "T", T: "A", G: "C", C: "G" };
    if (varBases[mid]) {
      varBases[mid] = flip[varBases[mid].toUpperCase()] ?? "A";
    }
    const variant = asFile(
      "example-synthetic-variant.fasta",
      `>example-synthetic-variant\n${varBases.join("")}\n`,
    );

    const demoReads = [clean, variant];
    const demoChromatograms = {
      "example-synthetic-clean": syntheticChromatogram(cleanWindow),
      "example-synthetic-variant": syntheticChromatogram(varBases.join(""), {
        mixedPeaks: {
          [mid]: { base: seq[varStart + mid] ?? "A", ratio: 0.48 },
        },
      }),
    };
    setReads(demoReads);
    setSyntheticDemo(true);
    void runWith(demoReads, design.circular, demoChromatograms);
  };

  const running = status === "running";
  const displayedResult =
    status === "done" ? result : status === "idle" ? currentResult : null;
  const meta = displayedResult
    ? verdictMeta(displayedResult.verdict, displayedResult.importReport.blocked)
    : null;
  const coverage = displayedResult
    ? Math.round((displayedResult.evidence.coverage ?? 0) * 100)
    : 0;
  const selectedRecordFiles = recordInputFiles(selectedRecord);
  const selectedRecordIsOld = Boolean(
    selectedRecord &&
      currentSequenceVersion !== undefined &&
      selectedRecord.sequenceVersion !== currentSequenceVersion,
  );

  return (
    <div className="ibf-verify-tab">
      <ToolInputContextHeader
        allowedScopes={["whole_sequence"]}
        context={referenceContext}
        onScopeChange={() => undefined}
        scope="whole_sequence"
        scopeLabel={langFormat("verify.referenceContext.label")}
        scopeNames={{
          whole_sequence: langFormat("verify.referenceContext.currentDesign"),
        }}
        showFingerprint
      />
      <p className="ibf-verify-tab__lead">{langFormat("verify.tab.lead")}</p>

      <label className={`ibf-verify-tab__pick${running ? " is-disabled" : ""}`}>
        <input
          type="file"
          multiple
          hidden
          disabled={running}
          onChange={(e) => pickReads(e.currentTarget.files)}
        />
        <Icon icon="upload" size={14} />
        {langFormat("verify.reads.label")}
      </label>
      {reads.length > 0 && (
        <div className="ibf-verify-tab__files">
          {reads.map((f) => f.name).join(", ")}
        </div>
      )}

      <div className="ibf-verify-tab__buttons">
        <Button
          fill
          intent="primary"
          icon="tick-circle"
          loading={running}
          disabled={reads.length === 0}
          onClick={() => {
            const design = designOf();
            void runWith(reads, design.circular);
          }}
        >
          {langFormat("verify.action.run")}
        </Button>
        <Button
          minimal
          small
          icon="lightbulb"
          disabled={running}
          onClick={loadExample}
        >
          {langFormat("verify.action.example")}
        </Button>
      </div>

      {running && (
        <div className="ibf-verify-tab__status">
          <Spinner size={18} />
          <span>{langFormat("verify.status.running")}</span>
        </div>
      )}
      {status === "error" && (
        <div className="ibf-verify-tab__error">{error}</div>
      )}
      {displayedResult && meta && (
        <>
          {syntheticDemo ? (
            <div className="ibf-verify-tab__synthetic-notice">
              <Icon icon="warning-sign" size={13} />
              <span>{langFormat("verify.synthetic.notice")}</span>
            </div>
          ) : null}
          <div className={`ibf-verify-tab__verdict is-${meta.mod}`}>
            <Icon icon={meta.icon} size={18} />
            <div>
              <div className="ibf-verify-tab__verdict-badge">
                {langFormat(meta.labelKey)}
              </div>
              {!displayedResult.importReport.blocked && (
                <div className="ibf-verify-tab__verdict-detail">
                  {langFormat("verify.panel.coverage")} {coverage}% ·{" "}
                  {langFormat("verify.panel.variants")}{" "}
                  {displayedResult.evidence.variantCount}
                </div>
              )}
            </div>
          </div>
          {!displayedResult.importReport.blocked && (
            <div className="ibf-verify-tab__hint">
              {langFormat("verify.tab.openedBelow")}
            </div>
          )}
          <Button
            fill
            icon="floppy-disk"
            loading={savingEvidence}
            disabled={!canSaveEvidence}
            onClick={onSaveEvidence}
          >
            {langFormat("verify.record.save")}
          </Button>
        </>
      )}
      {savedRecords.length > 0 ? (
        <section className="ibf-verify-tab__history">
          <strong>
            {langFormat("verify.record.history", {
              count: savedRecords.length,
            })}
          </strong>
          {savedRecords.slice(0, 4).map((record) => (
            <button
              type="button"
              key={record.id}
              className="ibf-verify-tab__history-row"
              aria-pressed={selectedRecord?.id === record.id}
              disabled={!onOpenSavedRecord || loadingRecordId !== null}
              onClick={() => {
                if (!onOpenSavedRecord) return;
                setLoadingRecordId(record.id);
                void onOpenSavedRecord(record.id)
                  .then(setSelectedRecord)
                  .catch(() => undefined)
                  .finally(() => setLoadingRecordId(null));
              }}
            >
              <span className={`is-${record.verdict.toLowerCase()}`}>
                {loadingRecordId === record.id ? "…" : record.verdict}
              </span>
              <small>
                v{record.sequenceVersion} · {Math.round(record.coverage * 100)}%
                · {record.variantCount} {langFormat("verify.panel.variants")}
              </small>
              <time>{record.createdAt.replace("T", " ").slice(0, 16)}</time>
            </button>
          ))}
        </section>
      ) : null}
      {selectedRecord ? (
        <section className="ibf-verify-tab__record-detail">
          <div>
            <strong>{langFormat("verify.record.detail")}</strong>
            <Button
              minimal
              small
              icon="cross"
              aria-label={langFormat("verify.record.detail.close")}
              onClick={() => setSelectedRecord(null)}
            />
          </div>
          {selectedRecordIsOld ? (
            <p className="is-old">{langFormat("verify.record.oldVersion")}</p>
          ) : (
            <p className="is-current">
              {langFormat("verify.record.activeTracks")}
            </p>
          )}
          <dl>
            <dt>{langFormat("sequencingResults.reference")}</dt>
            <dd>{selectedRecord.referenceName}</dd>
            <dt>{langFormat("sequencingResults.saved.version")}</dt>
            <dd>v{selectedRecord.sequenceVersion}</dd>
            <dt>{langFormat("sequencingResults.col.verdict")}</dt>
            <dd>{selectedRecord.verdict}</dd>
            <dt>{langFormat("sequencingResults.col.coverage")}</dt>
            <dd>{Math.round(selectedRecord.coverage * 100)}%</dd>
            <dt>{langFormat("sequencingResults.col.reads")}</dt>
            <dd>
              {selectedRecord.alignedReads}/{selectedRecord.totalReads}
            </dd>
            <dt>{langFormat("sequencingResults.col.variants")}</dt>
            <dd>{selectedRecord.variantCount}</dd>
            <dt>{langFormat("sidepanel.results.detail.checksum")}</dt>
            <dd>
              <code>{selectedRecord.referenceChecksum.slice(0, 20)}…</code>
            </dd>
          </dl>
          <div className="ibf-verify-tab__record-files">
            <strong>{langFormat("verify.record.inputFiles")}</strong>
            {selectedRecordFiles.length ? (
              selectedRecordFiles.map((file, index) => (
                <span key={`${file.name}-${index}`}>
                  {file.name}
                  {typeof file.bytes === "number" ? ` · ${file.bytes} B` : ""}
                </span>
              ))
            ) : (
              <span>{langFormat("verify.record.noRawFiles")}</span>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
};

export default VerifyTab;
