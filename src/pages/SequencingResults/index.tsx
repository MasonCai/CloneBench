import "./style.css";
import "./sequencingIntelligence.css";

import { Button, Checkbox, Icon, Tag } from "@blueprintjs/core";
import {
  type ChangeEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import SideRail from "@/components/SideRail";
import exampleSequenceData from "@/exampleData/exampleSequenceData";
import {
  prepareConsensusPromotion,
  selectConsensusPromotionCandidate,
} from "@/features/sequencing/consensusPromotion.js";
import {
  singleReadResultForEditor,
  stageSequencingEditorHandoff,
} from "@/features/sequencing/editorHandoff.js";
import {
  classifySequencingFiles,
  parseAndVerify,
  parseReadsAndVerify,
  parseSequencingFiles,
  referenceFromLibrary,
} from "@/features/sequencing/parseSequencingFiles";
import {
  createSequencingRunGuard,
  referenceStateForImportedSet,
} from "@/features/sequencing/resultsWorkspaceGuard.js";
import {
  reverifyWithSangerTrims,
  SANGER_TRIM_DEFAULT_MINIMUM_RETAINED_BASES,
} from "@/features/sequencing/reverifyWithSangerTrims.js";
import {
  buildSampleAnalysisPlan,
  SAMPLE_ANALYSIS_MODE,
} from "@/features/sequencing/sampleAnalysisPlan.js";
import {
  clearSequencingDraftSession,
  readSequencingDraftSession,
  stageSequencingDraftSession,
} from "@/features/sequencing/sequencingDraftSession.js";
import {
  ANALYSIS_AVAILABILITY,
  selectSequencingAnalysisProfile,
  SEQUENCING_METHOD,
  suggestSequencingModality,
} from "@/features/sequencing/sequencingModality.js";
import {
  collectImportWarnings,
  describeVariantPositions,
  formatNumber,
  formatPercent,
  formatReadRange,
} from "@/features/sequencing/ui/evidenceDisplay.js";
import type {
  PerReadResult,
  PickedFile,
  Variant,
  VerifyResult,
} from "@/features/sequencing/ui/types";
import {
  annotateVariantConsequences,
  cdsFeaturesFromSequenceData,
  consequenceLabel,
} from "@/features/sequencing/variantConsequence";
import {
  buildVerificationEvidence,
  createVerificationRecordInput,
  normalizeInputFileMetadata,
  normalizeVerificationVerdict,
} from "@/features/sequencing/verificationRecord.js";
import { sequenceChecksum } from "@/features/tools/resultArtifactContext.js";
import { langFormat } from "@/lang";
import {
  type CreateSequenceInput,
  isTauri,
  libraryClient,
  type SequenceRecord,
  type SequenceSummary,
  type VerificationRecordSummary,
} from "@/services/tauri/libraryClient";

import ConsensusPromotionCard from "./ConsensusPromotionCard";
import SangerQualityOverview from "./SangerQualityOverview";
import type { SangerTrimSelection } from "./sangerTrimTypes";
import type { GroupingReview } from "./SequencingSuggestions";
import SequencingSuggestions from "./SequencingSuggestions";
import WorkspaceOverview from "./WorkspaceOverview";

export type SequencingSurface = "data" | "task";
export type SequencingDraft = {
  circular: boolean;
  groupingReview: GroupingReview | null;
  libraryRefId: string;
  manualMethod: SequencingMethod | "";
  reads: PickedFile[];
  refSource: ReferenceSource;
  reference: PickedFile | null;
  syntheticDemo: boolean;
};
type SequencingLocationState = { sequencingDraft?: SequencingDraft };
type SequencingResultsProps = {
  history: {
    push: (path: string, state?: SequencingLocationState) => void;
  };
  location?: { state?: SequencingLocationState };
  surface?: SequencingSurface;
};
type RunStatus = "idle" | "running" | "done" | "error";
type ReferenceSource = "file" | "library";
type SequencingMethod = "sanger" | "short_read" | "long_read";
type TaskView = "setup" | "results";
type DataView = "files" | "samples";
type ResultView = "overview" | "alignment" | "quality" | "variants";
type ResultViewIcon = "dashboard" | "comparison" | "pulse" | "changes";
type ConsequenceInfo = {
  region: string;
  consequence: string;
  residue?: number;
  refAa?: string;
  altAa?: string;
};
type SampleRun = {
  consequences: ConsequenceInfo[];
  readIndexes: number[];
  result: VerifyResult;
  sampleId: string;
  sampleName: string | null;
  warningCodes: string[];
};
type SampleRunPlan = Omit<SampleRun, "consequences" | "result">;
type ConsensusPromotionPreparation =
  | { ok: true; input: CreateSequenceInput; renamed: boolean }
  | { ok: false; reason: string };
const preparePromotion = prepareConsensusPromotion as unknown as (input: {
  circular: boolean;
  existingNames: string[];
  source: PickedFile;
}) => Promise<ConsensusPromotionPreparation>;
const asPickedFile = (file: File): PickedFile => ({
  name: file.name,
  content: file,
});

const verdictKey = (result: VerifyResult | null): string => {
  if (!result) return "sequencingResults.status.idle";
  if (result.importReport.blocked) return "verify.verdict.blocked";
  if (result.verdict === "PASS") return "verify.verdict.pass";
  if (result.verdict === "FAIL") return "verify.verdict.fail";
  return "verify.verdict.warn";
};

const workspaceStatusKey = (
  status: RunStatus,
  result: VerifyResult | null,
): string => {
  if (status === "running") return "sequencingResults.status.running";
  if (status === "error") return "sequencingResults.status.error";
  return verdictKey(result);
};

const verdictClass = (result: VerifyResult | null): string => {
  if (!result) return "idle";
  if (result.importReport.blocked) return "blocked";
  if (result.verdict === "PASS") return "pass";
  if (result.verdict === "FAIL") return "fail";
  return "warn";
};

const savedVerdictKey = (verdict: string): string => {
  if (verdict === "PASS") return "verify.verdict.pass";
  if (verdict === "FAIL") return "verify.verdict.fail";
  if (verdict === "BLOCKED") return "verify.verdict.blocked";
  return "verify.verdict.warn";
};

const variantChange = (variant: Variant): string => {
  if (variant.type === "insertion") return `+${variant.bases ?? ""}`;
  if (variant.type === "deletion") return `-${variant.bases ?? ""}`;
  return `${variant.ref ?? "?"}->${variant.read ?? "?"}`;
};

const readStatusKey = (read: PerReadResult): string => {
  if (!read.aligned) return "verify.panel.read.offtarget";
  return read.variants.length > 0
    ? "verify.panel.read.variant"
    : "verify.panel.read.clean";
};

const consequencesForResult = (
  record: SequenceRecord,
  result: VerifyResult,
): ConsequenceInfo[] => {
  try {
    const cdsList = cdsFeaturesFromSequenceData(record.sequenceDataJson);
    return annotateVariantConsequences(
      record.sequence,
      cdsList,
      result.variants,
      { circular: result.evidence.circular },
    ).map((variant) => variant.consequence as ConsequenceInfo);
  } catch {
    return [];
  }
};

const fileMetadata = (
  referenceName: string | null,
  referenceBytes: number,
  reads: PickedFile[],
) => {
  const referenceFile = referenceName
    ? [{ role: "reference", name: referenceName, bytes: referenceBytes }]
    : [];
  const readFiles = reads.map((read) => ({
    role: "read",
    name: read.name,
    bytes: read.content.size,
  }));

  return normalizeInputFileMetadata([...referenceFile, ...readFiles]);
};

const FilePickRow = ({
  label,
  meta,
  children,
}: {
  label: string;
  meta: string;
  children: ReactNode;
}) => (
  <div className="ibf-seq-results__pick-row">
    <div>
      <span>{label}</span>
      <small>{meta}</small>
    </div>
    {children}
  </div>
);

const SetupStep = ({
  className = "",
  children,
  hint,
  index,
  title,
}: {
  className?: string;
  children: ReactNode;
  hint: string;
  index: string;
  title: string;
}) => (
  <section
    className={`ibf-seq-results__setup-step${className ? ` ${className}` : ""}`}
  >
    <div className="ibf-seq-results__step-title">
      <span>{index}</span>
      <div>
        <strong>{title}</strong>
        <small>{hint}</small>
      </div>
    </div>
    {children}
  </section>
);

const SequencingResults = ({
  history,
  location,
  surface = "data",
}: SequencingResultsProps) => {
  const initialDraft =
    location?.state?.sequencingDraft ??
    (readSequencingDraftSession() as SequencingDraft | null);
  const [taskView, setTaskView] = useState<TaskView>("setup");
  const [dataView, setDataView] = useState<DataView>("files");
  const [resultView, setResultView] = useState<ResultView>("overview");
  const [reference, setReference] = useState<PickedFile | null>(
    initialDraft?.reference ?? null,
  );
  const [reads, setReads] = useState<PickedFile[]>(initialDraft?.reads ?? []);
  const [circular, setCircular] = useState(initialDraft?.circular ?? true);
  const [manualMethod, setManualMethod] = useState<SequencingMethod | "">(
    initialDraft?.manualMethod ?? "",
  );
  const [status, setStatus] = useState<RunStatus>("idle");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syntheticDemo, setSyntheticDemo] = useState(
    initialDraft?.syntheticDemo ?? false,
  );
  const referenceInput = useRef<HTMLInputElement | null>(null);
  const readsInput = useRef<HTMLInputElement | null>(null);
  const setInput = useRef<HTMLInputElement | null>(null);
  const runGuard = useRef(createSequencingRunGuard()).current;

  const desktopRuntime = isTauri();
  const [refSource, setRefSource] = useState<ReferenceSource>(
    initialDraft?.refSource ?? "file",
  );
  const [libraryRefId, setLibraryRefId] = useState(
    initialDraft?.libraryRefId ?? "",
  );
  const [libRefs, setLibRefs] = useState<SequenceSummary[]>([]);
  // Set after a successful library-reference run so the saved record can be
  // bound to the exact sequence + version that was verified.
  const [refContext, setRefContext] = useState<{
    circular: boolean;
    sequence: string;
    sequenceId: string;
    version: number;
    checksum: string;
  } | null>(null);
  const [savedRecords, setSavedRecords] = useState<VerificationRecordSummary[]>(
    [],
  );
  const [saving, setSaving] = useState(false);
  // Protein consequences aligned to result.variants (library reference only).
  const [consequences, setConsequences] = useState<ConsequenceInfo[]>([]);
  const [trimSelections, setTrimSelections] = useState<SangerTrimSelection[]>(
    [],
  );
  const [trimEditing, setTrimEditing] = useState(false);
  const [groupingReview, setGroupingReview] = useState<GroupingReview | null>(
    initialDraft?.groupingReview ?? null,
  );
  const [sampleRuns, setSampleRuns] = useState<SampleRun[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState("");
  const [promotingConsensus, setPromotingConsensus] = useState(false);
  const [promotionError, setPromotionError] = useState<string | null>(null);
  const groupingFingerprint = useRef(
    initialDraft?.groupingReview
      ? JSON.stringify(initialDraft.groupingReview)
      : "",
  );

  const loadSavedRecords = useCallback(
    async (sequenceId: string) => {
      if (!desktopRuntime || !sequenceId) {
        setSavedRecords([]);
        return;
      }
      try {
        setSavedRecords(
          await libraryClient.listVerificationRecords(sequenceId),
        );
      } catch {
        setSavedRecords([]);
      }
    },
    [desktopRuntime],
  );

  useEffect(() => {
    void loadSavedRecords(libraryRefId);
  }, [libraryRefId, loadSavedRecords]);

  // Pair against the local library: load the user's sequences as candidate
  // references (desktop only — the browser preview has no native library).
  useEffect(() => {
    if (!desktopRuntime) return undefined;
    let cancelled = false;
    void (async () => {
      try {
        const list = await libraryClient.list({ limit: 500, sort: "name" });
        if (!cancelled) setLibRefs(list);
      } catch {
        if (!cancelled) setLibRefs([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [desktopRuntime]);

  const warnings = useMemo(
    () => collectImportWarnings(result?.importReport),
    [result],
  );
  const referenceName =
    refSource === "file"
      ? (reference?.name ?? null)
      : (libRefs.find((r) => r.id === libraryRefId)?.name ?? null);
  const selectedLibraryRef = useMemo(
    () => libRefs.find((record) => record.id === libraryRefId) ?? null,
    [libRefs, libraryRefId],
  );
  const activeSampleRun = useMemo(
    () =>
      sampleRuns.find((sample) => sample.sampleId === selectedSampleId) ?? null,
    [sampleRuns, selectedSampleId],
  );
  const activeReads = useMemo(
    () =>
      activeSampleRun
        ? activeSampleRun.readIndexes.flatMap((index) =>
            reads[index] ? [reads[index]] : [],
          )
        : reads,
    [activeSampleRun, reads],
  );
  const recordPreview = useMemo(() => {
    if (!result) return null;
    return {
      sourceSurface: "results_workspace",
      verdict: normalizeVerificationVerdict(result),
      evidence: buildVerificationEvidence(result),
      inputFiles: fileMetadata(
        referenceName,
        refSource === "file" ? (reference?.content.size ?? 0) : 0,
        activeReads,
      ),
    };
  }, [activeReads, reference, referenceName, refSource, result]);
  const hasReference =
    refSource === "file" ? Boolean(reference) : Boolean(libraryRefId);
  const consensusPromotionCandidate = useMemo(
    () =>
      selectConsensusPromotionCandidate(reads, {
        hasReference,
      }) as PickedFile | null,
    [hasReference, reads],
  );
  const modality = useMemo(
    () =>
      suggestSequencingModality([
        ...(hasReference
          ? [
              {
                name: referenceName ?? "library-reference.gb",
                role: "reference",
              },
            ]
          : []),
        ...reads.map((read) => ({ name: read.name, role: "read" })),
      ]),
    [hasReference, reads, referenceName],
  );
  const selectedMethod =
    manualMethod || modality.suggestedMethod || SEQUENCING_METHOD.UNKNOWN;
  const analysisProfile = useMemo(
    () =>
      selectSequencingAnalysisProfile({
        hasReference,
        method: selectedMethod,
        modality,
      }),
    [hasReference, modality, selectedMethod],
  );
  const analysisReady =
    analysisProfile.availability === ANALYSIS_AVAILABILITY.READY;
  const analysisPlanned =
    analysisProfile.availability === ANALYSIS_AVAILABILITY.PLANNED;
  const samplePlan = useMemo(
    () => buildSampleAnalysisPlan(groupingReview, reads),
    [groupingReview, reads],
  );
  const groupingReady = samplePlan.mode !== SAMPLE_ANALYSIS_MODE.BLOCKED;
  const groupingInitialized = reads.length === 0 || groupingReview !== null;
  const canRun =
    hasReference &&
    reads.length > 0 &&
    analysisReady &&
    groupingInitialized &&
    groupingReady &&
    status !== "running";
  const sequencingDraft = useMemo<SequencingDraft>(
    () => ({
      circular,
      groupingReview,
      libraryRefId,
      manualMethod,
      reads,
      refSource,
      reference,
      syntheticDemo,
    }),
    [
      circular,
      groupingReview,
      libraryRefId,
      manualMethod,
      reads,
      refSource,
      reference,
      syntheticDemo,
    ],
  );
  useEffect(() => {
    stageSequencingDraftSession(sequencingDraft);
  }, [sequencingDraft]);
  const running = status === "running";
  const resetAnalysis = useCallback(() => {
    // Invalidate any parser/alignment promise that still belongs to the old
    // inputs. UI disabling is useful feedback, but this token is the actual
    // guard against stale async results being written into a new batch.
    runGuard.invalidate();
    setResult(null);
    setRefContext(null);
    setConsequences([]);
    setError(null);
    setStatus("idle");
    setSyntheticDemo(false);
    setTrimSelections([]);
    setTrimEditing(false);
    setSampleRuns([]);
    setSelectedSampleId("");
    setPromotionError(null);
  }, [runGuard]);

  const handleGroupingReviewChange = useCallback(
    (next: GroupingReview) => {
      const fingerprint = JSON.stringify(next);
      if (
        groupingFingerprint.current &&
        groupingFingerprint.current !== fingerprint
      ) {
        resetAnalysis();
      }
      groupingFingerprint.current = fingerprint;
      setGroupingReview(next);
    },
    [resetAnalysis],
  );

  const chooseReference = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    setReference(file ? asPickedFile(file) : null);
    resetAnalysis();
    event.currentTarget.value = "";
  };

  const chooseReads = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? []).map(asPickedFile);
    setReads(files);
    setGroupingReview(null);
    groupingFingerprint.current = "";
    setDataView("files");
    resetAnalysis();
    event.currentTarget.value = "";
  };

  // Import a whole set of files at once and auto-split into reference + reads by
  // extension (the first GenBank is the reference). Generic — no .zip unpacking
  // and no vendor-format assumptions.
  const chooseSet = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? []).map(asPickedFile);
    const classified = classifySequencingFiles(files);
    const { reference: ref, reads: rd } = classified;
    // "Import file set" starts a new batch. If the set has no GenBank
    // reference, never retain a reference from the previous batch: users can
    // intentionally keep one by using the separate "result files" picker.
    const referenceState = referenceStateForImportedSet(classified);
    setRefSource("file");
    setLibraryRefId(referenceState.libraryRefId);
    setReference(referenceState.reference);
    if (ref) {
      setCircular(true);
    }
    setReads(rd);
    setGroupingReview(null);
    groupingFingerprint.current = "";
    setManualMethod("");
    setDataView("files");
    resetAnalysis();
    event.currentTarget.value = "";
  };

  const clear = () => {
    clearSequencingDraftSession();
    setReference(null);
    setReads([]);
    setGroupingReview(null);
    groupingFingerprint.current = "";
    setManualMethod("");
    resetAnalysis();
    setTaskView("setup");
    setDataView("files");
    setResultView("overview");
  };

  const removeWorkspaceFiles = ({
    readIndexes,
    reference: removeReference,
  }: {
    readIndexes: number[];
    reference: boolean;
  }) => {
    if (!removeReference && readIndexes.length === 0) return;
    if (removeReference) {
      setReference(null);
      setLibraryRefId("");
    }
    if (readIndexes.length > 0) {
      const indexes = new Set(readIndexes);
      setReads((current) =>
        current.filter((_read, index) => !indexes.has(index)),
      );
      setGroupingReview(null);
      groupingFingerprint.current = "";
    }
    resetAnalysis();
  };

  const promoteConsensus = async () => {
    if (!desktopRuntime || !consensusPromotionCandidate) return;
    setPromotingConsensus(true);
    setPromotionError(null);
    try {
      const prepared = await preparePromotion({
        circular,
        existingNames: libRefs.map((record) => record.name),
        source: consensusPromotionCandidate,
      });
      if (!prepared.ok) {
        setPromotionError(
          langFormat(`sequencingResults.promotion.error.${prepared.reason}`),
        );
        return;
      }

      const created = await libraryClient.create(prepared.input);
      const summary: SequenceSummary = {
        id: created.id,
        name: created.name,
        circular: created.circular,
        length: created.sequence.length,
        folderId: created.folderId,
        tags: created.tags,
        formatOrigin: created.formatOrigin,
        updatedAt: created.updatedAt,
        lastOpenedAt: created.lastOpenedAt,
      };
      resetAnalysis();
      setLibRefs((current) =>
        [...current.filter((record) => record.id !== summary.id), summary].sort(
          (left, right) => left.name.localeCompare(right.name),
        ),
      );
      setRefSource("library");
      setLibraryRefId(created.id);
      setReference(null);
      setReads([]);
      setGroupingReview(null);
      groupingFingerprint.current = "";
      setCircular(created.circular);
      window.toastr?.success?.(
        langFormat("sequencingResults.promotion.success", {
          name: created.name,
        }),
      );
    } catch (promotionFailure) {
      setPromotionError(
        promotionFailure instanceof Error
          ? promotionFailure.message
          : String(promotionFailure),
      );
    } finally {
      setPromotingConsensus(false);
    }
  };

  // One-click demo: verify the bundled example plasmid against two SYNTHETIC
  // reads (one clean, one carrying a single introduced substitution) so a
  // first-time visitor sees the verdict engine run end-to-end without hunting
  // for files. The filenames say "synthetic" — this is demo scaffolding, not
  // real sequencing data. Runs the same pure pipeline as a real file import.
  const loadExample = () => {
    const example = exampleSequenceData as {
      sequence?: string;
      name?: string;
      circular?: boolean;
    };
    const seq = example.sequence ?? "";
    if (!seq) return;
    const name = example.name || "example";
    const isCircular = Boolean(example.circular);
    const fasta = (fileName: string, content: string) =>
      asPickedFile(new File([content], fileName, { type: "text/plain" }));
    const refFile = fasta(`${name}.fasta`, `>${name}\n${seq}\n`);
    const cleanStart = Math.min(100, Math.max(0, seq.length - 1));
    const cleanWindow = seq.slice(cleanStart, cleanStart + 600) || seq;
    const clean = fasta(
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
    const variant = fasta(
      "example-synthetic-variant.fasta",
      `>example-synthetic-variant\n${varBases.join("")}\n`,
    );
    const demoReads = [clean, variant];
    resetAnalysis();
    setRefSource("file");
    setSyntheticDemo(true);
    setReference(refFile);
    setReads(demoReads);
    setGroupingReview(null);
    groupingFingerprint.current = "";
    setManualMethod("");
    setCircular(isCircular);
    setLibraryRefId("");
    setTaskView("setup");
  };

  const run = async () => {
    const missingReference = refSource === "file" ? !reference : !libraryRefId;
    if (missingReference || reads.length === 0) {
      setError(langFormat("sequencingResults.error.needFiles"));
      setStatus("error");
      return;
    }
    if (samplePlan.mode === SAMPLE_ANALYSIS_MODE.BLOCKED) {
      history.push("/data/sequencing", { sequencingDraft });
      return;
    }
    const generation = runGuard.begin();
    setStatus("running");
    setSampleRuns([]);
    setSelectedSampleId("");
    setSyntheticDemo(false);
    setError(null);
    setTrimSelections([]);
    setTrimEditing(false);
    try {
      let nextRefContext: typeof refContext = null;
      let libraryRecord: SequenceRecord | null = null;
      let libraryReference: ReturnType<typeof referenceFromLibrary> | null =
        null;
      if (refSource === "library") {
        libraryRecord = await libraryClient.get(libraryRefId);
        libraryReference = referenceFromLibrary({
          name: libraryRecord.name,
          sequence: libraryRecord.sequence,
          circular: libraryRecord.circular,
        });
        nextRefContext = {
          circular,
          sequence: libraryRecord.sequence,
          sequenceId: libraryRecord.id,
          version: libraryRecord.version,
          checksum: sequenceChecksum(libraryRecord.sequence),
        };
      }

      const nextSampleRuns = await Promise.all(
        (samplePlan.plans as SampleRunPlan[]).map(async (plan) => {
          const sampleReads = plan.readIndexes.flatMap((index) =>
            reads[index] ? [reads[index]] : [],
          );
          const next = (
            libraryReference
              ? await parseReadsAndVerify(libraryReference, sampleReads, {
                  circular,
                })
              : await parseAndVerify(
                  { reference, reads: sampleReads },
                  { circular },
                )
          ) as VerifyResult;
          return {
            consequences: libraryRecord
              ? consequencesForResult(libraryRecord, next)
              : [],
            readIndexes: plan.readIndexes,
            result: next,
            sampleId: plan.sampleId,
            sampleName: plan.sampleName,
            warningCodes: plan.warningCodes,
          } as SampleRun;
        }),
      );
      if (!runGuard.isCurrent(generation)) return;
      const first = nextSampleRuns[0];
      if (!first) throw new Error("No sample analysis plan was produced");
      setRefContext(nextRefContext);
      setSampleRuns(nextSampleRuns);
      setSelectedSampleId(first.sampleId);
      setConsequences(first.consequences);
      setResult(first.result);
      setStatus("done");
      setResultView("overview");
      setTaskView("results");
    } catch (e) {
      if (!runGuard.isCurrent(generation)) return;
      setResult(null);
      setError(e instanceof Error ? e.message : String(e));
      setStatus("error");
      window.toastr?.error?.(langFormat("sequencingResults.error.run"));
    }
  };

  const reanalyzeWithSangerTrim = async (
    readId: string,
    selection: SangerTrimSelection | null,
  ) => {
    if (!result) return;
    const nextSelections = trimSelections.filter(
      (item) => item.readId !== readId,
    );
    if (selection) nextSelections.push(selection);

    const generation = runGuard.begin();
    setStatus("running");
    setError(null);
    try {
      const parsed = await parseSequencingFiles({
        reference: refSource === "file" ? reference : null,
        reads: activeReads,
      });
      let referenceFile = parsed.referenceFile;
      let libraryRecord: SequenceRecord | null = null;
      if (refSource === "library") {
        if (!refContext) {
          throw new Error("Sanger trim requires a current library reference");
        }
        libraryRecord = await libraryClient.get(refContext.sequenceId);
        if (
          libraryRecord.version !== refContext.version ||
          sequenceChecksum(libraryRecord.sequence) !== refContext.checksum
        ) {
          throw new Error("The library reference changed; run analysis again");
        }
        referenceFile = referenceFromLibrary({
          name: libraryRecord.name,
          sequence: libraryRecord.sequence,
          circular: refContext.circular,
        });
      }
      if (!referenceFile) {
        throw new Error("Sanger trim requires a reference sequence");
      }

      const outcome = reverifyWithSangerTrims(
        referenceFile,
        parsed.readFiles,
        nextSelections,
        {
          minimumRetainedBases: SANGER_TRIM_DEFAULT_MINIMUM_RETAINED_BASES,
          verifyOptions: { circular },
        },
      );
      const next = {
        ...outcome.verification,
        ...(outcome.trimAudits.length > 0
          ? { analysisParameters: { sangerTrims: outcome.trimAudits } }
          : {}),
      } as VerifyResult;
      if (!runGuard.isCurrent(generation)) return;
      setResult(next);
      if (activeSampleRun) {
        setSampleRuns((current) =>
          current.map((sample) =>
            sample.sampleId === activeSampleRun.sampleId
              ? {
                  ...sample,
                  consequences: libraryRecord
                    ? consequencesForResult(libraryRecord, next)
                    : [],
                  result: next,
                }
              : sample,
          ),
        );
      }
      setTrimSelections(nextSelections);
      setTrimEditing(false);
      setConsequences(
        libraryRecord ? consequencesForResult(libraryRecord, next) : [],
      );
      setStatus("done");
    } catch (cause) {
      if (!runGuard.isCurrent(generation)) return;
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(message);
      setStatus("done");
      window.toastr?.error?.(
        langFormat("sequencingResults.sanger.reanalysisError"),
      );
      throw cause;
    }
  };

  // Evidence can be saved only when verified against a LIBRARY reference (the
  // record must attach to a real sequence id + version). File references have no
  // library row to bind to.
  const canSave = Boolean(
    result &&
      desktopRuntime &&
      refSource === "library" &&
      refContext &&
      status === "done" &&
      !trimEditing &&
      !saving,
  );

  const saveEvidence = async () => {
    if (!result || !refContext) return;
    setSaving(true);
    try {
      await libraryClient.createVerificationRecord(
        createVerificationRecordInput({
          sequenceId: refContext.sequenceId,
          sequenceVersion: refContext.version,
          sourceSurface: "results_workspace",
          referenceName: referenceName ?? "reference",
          referenceChecksum: refContext.checksum,
          result,
          inputFiles: recordPreview?.inputFiles ?? [],
        }),
      );
      window.toastr?.success?.(langFormat("sequencingResults.save.done"));
      await loadSavedRecords(refContext.sequenceId);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      window.toastr?.error?.(langFormat("sequencingResults.save.error"));
    } finally {
      setSaving(false);
    }
  };

  const canOpenInEditor = Boolean(
    result &&
      refContext &&
      status === "done" &&
      !trimEditing &&
      !result.importReport.blocked &&
      result.reads.length === 1 &&
      result.reads[0]?.aligned,
  );

  const openInEditor = (readIndex: number) => {
    if (!result || !refContext || result.importReport.blocked) return;
    try {
      const editorResult = singleReadResultForEditor(result, readIndex);
      const sourceFile =
        activeReads.length === 1
          ? activeReads[0]
          : activeReads.length === result.reads.length
            ? activeReads[readIndex]
            : null;
      const token = stageSequencingEditorHandoff({
        inputFiles: [
          sourceFile
            ? {
                bytes: sourceFile.content.size,
                name: sourceFile.name,
                role: "read",
              }
            : {
                bytes: 0,
                name: String(editorResult.reads[0].id),
                role: "read",
              },
        ],
        referenceChecksum: refContext.checksum,
        referenceCircular: refContext.circular,
        referenceSequence: refContext.sequence,
        result: editorResult,
        sequenceId: refContext.sequenceId,
        sequenceVersion: refContext.version,
      });
      history.push(
        `/editor/${encodeURIComponent(refContext.sequenceId)}?panel=verify&sequencingHandoff=${encodeURIComponent(token)}`,
      );
    } catch {
      window.toastr?.error?.(langFormat("sequencingResults.openInEditorError"));
    }
  };

  const coverage = result ? formatPercent(result.evidence.coverage) : "-";
  const readCountText = langFormat("sequencingResults.readCount", {
    total: reads.length,
  });
  const referenceMeta =
    refSource === "file"
      ? (reference?.name ?? langFormat("sequencingResults.file.none"))
      : !desktopRuntime
        ? langFormat("sequencingResults.library.previewHint")
        : selectedLibraryRef
          ? `${selectedLibraryRef.name} · ${formatNumber(selectedLibraryRef.length)} bp`
          : langFormat("sequencingResults.file.none");
  const readsMeta = reads.length
    ? readCountText
    : langFormat("sequencingResults.file.none");
  const workspaceReadFiles = useMemo(
    () =>
      reads.map((read) => ({
        bytes: read.content.size,
        name: read.name,
      })),
    [reads],
  );
  const selectSampleRun = (sample: SampleRun) => {
    setSelectedSampleId(sample.sampleId);
    setResult(sample.result);
    setConsequences(sample.consequences);
    setTrimSelections([]);
    setTrimEditing(false);
    setError(null);
  };
  return (
    <div className="ibf-shell">
      <SideRail
        active={surface === "data" ? "sequencing" : "tasks"}
        history={history}
      />
      <div
        className={`ibf-shell__main ibf-seq-results is-${surface}-surface`}
        data-data-view={dataView}
        data-result-view={resultView}
      >
        <header className="ibf-seq-results__header">
          <div className="ibf-seq-results__identity">
            <h1>
              {langFormat(
                surface === "data"
                  ? "sequencingResults.dataPage.title"
                  : "sequencingResults.taskPage.title",
              )}
            </h1>
            <p>
              {langFormat(
                surface === "data"
                  ? "sequencingResults.dataPage.subtitle"
                  : "sequencingResults.taskPage.subtitle",
              )}
            </p>
          </div>
          <div className="ibf-seq-results__header-state" aria-live="polite">
            <Tag minimal icon="offline">
              {langFormat("sequencingResults.localOnly")}
            </Tag>
            {status === "running" || status === "error" ? (
              <Tag
                minimal
                className={`ibf-seq-results__verdict is-${verdictClass(result)} is-status-${status}`}
              >
                {langFormat(workspaceStatusKey(status, result))}
              </Tag>
            ) : null}
          </div>
          <div className="ibf-seq-results__actions">
            {surface === "data" ? (
              <>
                <Button
                  icon="lightbulb"
                  minimal
                  disabled={running}
                  onClick={loadExample}
                >
                  {langFormat("sequencingResults.loadExample")}
                </Button>
                <Button
                  icon="refresh"
                  minimal
                  disabled={running}
                  onClick={clear}
                >
                  {langFormat("sequencingResults.clear")}
                </Button>
                <Button
                  icon="import"
                  disabled={running}
                  onClick={() => setInput.current?.click()}
                >
                  {langFormat("sequencingResults.importSet.action")}
                </Button>
                <Button
                  intent="primary"
                  icon="arrow-right"
                  disabled={!canRun}
                  onClick={() =>
                    history.push("/tasks/new/sequencing", {
                      sequencingDraft,
                    })
                  }
                >
                  {langFormat("sequencingResults.action.createTask")}
                </Button>
              </>
            ) : null}
            {surface === "task" && taskView === "setup" ? (
              <>
                <Button
                  icon="folder-open"
                  minimal
                  disabled={running}
                  onClick={() =>
                    history.push("/data/sequencing", { sequencingDraft })
                  }
                >
                  {langFormat("sequencingResults.action.reviewData")}
                </Button>
                <Button
                  intent="primary"
                  icon={running ? "time" : "play"}
                  disabled={!canRun}
                  loading={running}
                  onClick={run}
                >
                  {langFormat("sequencingResults.run")}
                </Button>
              </>
            ) : null}
            {surface === "task" && taskView === "results" && result ? (
              <Button
                icon="settings"
                minimal
                disabled={running}
                onClick={() => setTaskView("setup")}
              >
                {langFormat("sequencingResults.action.reanalyze")}
              </Button>
            ) : null}
            {surface === "task" &&
            taskView === "results" &&
            result &&
            refSource === "library" &&
            result.reads.length === 1 ? (
              <Button
                icon="comparison"
                disabled={!canOpenInEditor}
                onClick={() => openInEditor(0)}
              >
                {langFormat("sequencingResults.openInEditor")}
              </Button>
            ) : null}
            {surface === "task" &&
            taskView === "results" &&
            result &&
            refSource === "library" ? (
              <Button
                icon="floppy-disk"
                disabled={!canSave}
                loading={saving}
                onClick={() => void saveEvidence()}
              >
                {langFormat("sequencingResults.save")}
              </Button>
            ) : null}
          </div>
        </header>

        <div
          className={`ibf-seq-results__body${surface === "task" ? " is-task-surface" : ""}`}
        >
          {surface === "data" ? (
            <aside className="ibf-seq-results__intake">
              <input
                ref={referenceInput}
                type="file"
                className="ibf-seq-results__file-input"
                accept=".gb,.gbk,.fasta,.fa,.txt"
                disabled={running}
                onChange={chooseReference}
              />
              <input
                ref={readsInput}
                type="file"
                className="ibf-seq-results__file-input"
                accept=".gb,.gbk,.fasta,.fa,.ab1,.abif,.fastq,.fq,.gz,.txt"
                disabled={running}
                multiple
                onChange={chooseReads}
              />
              <input
                ref={setInput}
                type="file"
                className="ibf-seq-results__file-input"
                accept=".gb,.gbk,.fasta,.fa,.ab1,.abif,.fastq,.fq,.gz,.txt"
                disabled={running}
                multiple
                onChange={chooseSet}
              />

              <section className="ibf-seq-results__quick-import">
                <span className="ibf-seq-results__quick-icon">
                  <Icon icon="folder-open" size={18} />
                </span>
                <div>
                  <strong>{langFormat("sequencingResults.importSet")}</strong>
                  <span>{langFormat("sequencingResults.importSet.hint")}</span>
                </div>
                <Button
                  small
                  intent="primary"
                  icon="import"
                  disabled={running}
                  onClick={() => setInput.current?.click()}
                >
                  {langFormat("sequencingResults.importSet.action")}
                </Button>
              </section>

              <SetupStep
                className="is-reference"
                index="1"
                title={langFormat("sequencingResults.step.reference")}
                hint={langFormat("sequencingResults.step.referenceHint")}
              >
                <div className="ibf-seq-results__source-toggle">
                  <Button
                    small
                    active={refSource === "file"}
                    icon="document-open"
                    disabled={running}
                    onClick={() => {
                      setRefSource("file");
                      resetAnalysis();
                    }}
                  >
                    {langFormat("sequencingResults.refSource.file")}
                  </Button>
                  <Button
                    small
                    active={refSource === "library"}
                    icon="database"
                    disabled={running}
                    onClick={() => {
                      setRefSource("library");
                      resetAnalysis();
                    }}
                  >
                    {langFormat("sequencingResults.refSource.library")}
                  </Button>
                </div>

                {refSource === "file" ? (
                  <FilePickRow
                    label={langFormat("sequencingResults.reference")}
                    meta={referenceMeta}
                  >
                    <Button
                      icon="document-open"
                      small
                      disabled={running}
                      onClick={() => referenceInput.current?.click()}
                    >
                      {langFormat("sequencingResults.chooseReference")}
                    </Button>
                  </FilePickRow>
                ) : (
                  <div className="ibf-seq-results__library-picker">
                    <label>
                      <span>{langFormat("sequencingResults.reference")}</span>
                      <select
                        className="ibf-seq-results__lib-select"
                        value={libraryRefId}
                        disabled={!desktopRuntime || running}
                        aria-label={langFormat(
                          "sequencingResults.refSource.library",
                        )}
                        onChange={(event) => {
                          setLibraryRefId(event.currentTarget.value);
                          resetAnalysis();
                        }}
                      >
                        <option value="">
                          {langFormat("sequencingResults.library.placeholder")}
                        </option>
                        {libRefs.map((record) => (
                          <option key={record.id} value={record.id}>
                            {record.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <small>{referenceMeta}</small>
                  </div>
                )}
              </SetupStep>

              <SetupStep
                className="is-reads"
                index="2"
                title={langFormat("sequencingResults.step.reads")}
                hint={langFormat("sequencingResults.step.readsHint")}
              >
                <FilePickRow
                  label={langFormat("sequencingResults.reads")}
                  meta={readsMeta}
                >
                  <Button
                    icon="import"
                    small
                    disabled={running}
                    onClick={() => readsInput.current?.click()}
                  >
                    {langFormat("sequencingResults.chooseReads")}
                  </Button>
                </FilePickRow>
              </SetupStep>

              <SetupStep
                className="is-settings"
                index="3"
                title={langFormat("sequencingResults.step.settings")}
                hint={langFormat("sequencingResults.step.settingsHint")}
              >
                <label className="ibf-seq-results__method-picker">
                  <span>{langFormat("sequencingResults.method.label")}</span>
                  <select
                    value={manualMethod}
                    disabled={running || reads.length === 0}
                    onChange={(event) => {
                      setManualMethod(
                        event.currentTarget.value as SequencingMethod | "",
                      );
                      resetAnalysis();
                    }}
                  >
                    <option value="">
                      {langFormat("sequencingResults.method.auto", {
                        method: langFormat(
                          `sequencingResults.method.${modality.suggestedMethod}`,
                        ),
                      })}
                    </option>
                    <option value={SEQUENCING_METHOD.SANGER}>
                      {langFormat("sequencingResults.method.sanger")}
                    </option>
                    <option value={SEQUENCING_METHOD.SHORT_READ}>
                      {langFormat("sequencingResults.method.short_read")}
                    </option>
                    <option value={SEQUENCING_METHOD.LONG_READ}>
                      {langFormat("sequencingResults.method.long_read")}
                    </option>
                  </select>
                  <small>
                    {langFormat("sequencingResults.method.observation", {
                      kind: langFormat(
                        `sequencingResults.observation.${modality.observationKind}`,
                      ),
                    })}
                  </small>
                </label>
                <Checkbox
                  checked={circular}
                  disabled={running}
                  onChange={(event) => {
                    setCircular(event.currentTarget.checked);
                    resetAnalysis();
                  }}
                >
                  {langFormat("verify.circular.label")}
                </Checkbox>
                <div className="ibf-seq-results__source-note">
                  <Icon icon="offline" size={14} />
                  <span>{langFormat("sequencingResults.localOnly")}</span>
                </div>
              </SetupStep>
            </aside>
          ) : null}

          <main
            className={`ibf-seq-results__main${result ? " has-result" : ""}`}
          >
            {surface === "data" ? (
              <>
                <section className="ibf-seq-results__mode-heading is-data-heading">
                  <div>
                    <h2>{langFormat("sequencingResults.data.title")}</h2>
                    <p>{langFormat("sequencingResults.data.subtitle")}</p>
                  </div>
                  <Tag minimal>
                    {langFormat("sequencingResults.data.session")}
                  </Tag>
                </section>

                <div
                  className="ibf-seq-results__data-tabs"
                  role="tablist"
                  aria-label={langFormat("sequencingResults.dataTabs.label")}
                >
                  {(["files", "samples"] as DataView[]).map((view) => (
                    <Button
                      key={view}
                      minimal
                      small
                      active={dataView === view}
                      aria-selected={dataView === view}
                      disabled={view === "samples" && reads.length === 0}
                      role="tab"
                      icon={view === "files" ? "document" : "people"}
                      onClick={() => setDataView(view)}
                    >
                      {langFormat(`sequencingResults.dataTabs.${view}`)}
                    </Button>
                  ))}
                </div>
              </>
            ) : null}

            {surface === "task" && taskView === "setup" ? (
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
                    <Tag
                      minimal
                      intent={reads.length > 0 ? "success" : "warning"}
                    >
                      {langFormat(
                        reads.length > 0
                          ? "sequencingResults.readiness.ready"
                          : "sequencingResults.readiness.missing",
                      )}
                    </Tag>
                  </div>
                  <div>
                    <span>
                      {langFormat("sequencingResults.analysis.topology")}
                    </span>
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
                      canRun
                        ? "tick-circle"
                        : analysisPlanned
                          ? "time"
                          : "warning-sign"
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
            ) : null}

            {surface === "data" ? (
              <>
                {consensusPromotionCandidate ? (
                  <ConsensusPromotionCard
                    circular={circular}
                    desktopRuntime={desktopRuntime}
                    error={promotionError}
                    fileName={consensusPromotionCandidate.name}
                    onPromote={() => void promoteConsensus()}
                    promoting={promotingConsensus}
                  />
                ) : null}
                <WorkspaceOverview
                  hasReference={hasReference}
                  libraryReference={refSource === "library"}
                  reads={workspaceReadFiles}
                  reference={
                    hasReference
                      ? {
                          bytes:
                            refSource === "file"
                              ? (reference?.content.size ?? 0)
                              : undefined,
                          name:
                            referenceName ??
                            langFormat(
                              "sequencingResults.batch.referenceSelected",
                            ),
                        }
                      : null
                  }
                  result={result}
                  status={status}
                  warningCount={warnings.length}
                  onRemoveFiles={removeWorkspaceFiles}
                />
                <SequencingSuggestions
                  onReviewChange={handleGroupingReviewChange}
                  reads={workspaceReadFiles}
                />
              </>
            ) : null}

            {surface === "task" && taskView === "results" ? (
              <>
                {sampleRuns.length > 1 ? (
                  <section className="ibf-seq-results__sample-matrix">
                    <div className="ibf-seq-results__section-title">
                      <div>
                        <h2>
                          {langFormat("sequencingResults.samples.matrixTitle")}
                        </h2>
                        <p>
                          {langFormat(
                            "sequencingResults.samples.matrixSubtitle",
                          )}
                        </p>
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
                            sample.sampleId === selectedSampleId
                              ? "is-active"
                              : ""
                          }
                          onClick={() => selectSampleRun(sample)}
                        >
                          <span>
                            <strong>
                              {sample.sampleName ||
                                langFormat("sequencingResults.samples.unnamed")}
                            </strong>
                            <small>
                              {langFormat(
                                "sequencingResults.samples.readCount",
                                {
                                  count: sample.readIndexes.length,
                                },
                              )}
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
                    aria-label={langFormat(
                      "sequencingResults.resultTabs.label",
                    )}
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
                        onClick={() => setResultView(view)}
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
                    <span>
                      {langFormat("sequencingResults.nextStep.running")}
                    </span>
                  </div>
                ) : result ? (
                  <div
                    className={`ibf-seq-results__headline is-${verdictClass(result)}`}
                  >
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
                                positions: describeVariantPositions(
                                  result.variants,
                                  {
                                    referenceLength:
                                      result.evidence.referenceLength,
                                    circular: result.evidence.circular,
                                  },
                                ),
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
                      <strong>
                        {langFormat("sequencingResults.emptyState.title")}
                      </strong>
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
                      onClick={loadExample}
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
                      onEditingChange={setTrimEditing}
                      onSelectionChange={reanalyzeWithSangerTrim}
                      reads={result.reads}
                      selections={trimSelections}
                    />
                  </div>
                ) : null}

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
                          <th>
                            {langFormat("sequencingResults.saved.version")}
                          </th>
                          <th>
                            {langFormat("sequencingResults.col.coverage")}
                          </th>
                          <th>
                            {langFormat("sequencingResults.col.variants")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {savedRecords.map((rec) => (
                          <tr key={rec.id}>
                            <td>
                              {rec.createdAt.replace("T", " ").slice(0, 16)}
                            </td>
                            <td>
                              <Tag minimal>
                                {langFormat(savedVerdictKey(rec.verdict))}
                              </Tag>
                            </td>
                            <td>v{rec.sequenceVersion}</td>
                            <td>{formatPercent(rec.coverage)}</td>
                            <td>{formatNumber(rec.variantCount)}</td>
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
                    <span>
                      {langFormat("sequencingResults.metric.reference")}
                    </span>
                    <strong>{referenceName ?? "-"}</strong>
                  </div>
                  <div>
                    <span>{langFormat("sequencingResults.metric.reads")}</span>
                    <strong>
                      {result?.evidence.totalReads ?? reads.length}
                    </strong>
                  </div>
                  <div>
                    <span>
                      {langFormat("sequencingResults.metric.aligned")}
                    </span>
                    <strong>{result?.evidence.alignedReads ?? "-"}</strong>
                  </div>
                  <div>
                    <span>
                      {langFormat("sequencingResults.metric.coverage")}
                    </span>
                    <strong>{coverage}</strong>
                  </div>
                  <div>
                    <span>
                      {langFormat("sequencingResults.metric.variants")}
                    </span>
                    <strong>{result?.evidence.variantCount ?? "-"}</strong>
                  </div>
                  <div>
                    <span>
                      {langFormat("sequencingResults.metric.warnings")}
                    </span>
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
                              <th>
                                {langFormat("sequencingResults.col.read")}
                              </th>
                              <th>
                                {langFormat("sequencingResults.col.status")}
                              </th>
                              <th>
                                {langFormat("sequencingResults.col.range")}
                              </th>
                              <th>
                                {langFormat("sequencingResults.col.identity")}
                              </th>
                              <th>
                                {langFormat("sequencingResults.col.action")}
                              </th>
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
                                      disabled={!read.aligned || !refContext}
                                      onClick={() => openInEditor(index)}
                                    >
                                      {langFormat(
                                        "sequencingResults.openInEditor",
                                      )}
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
                              <th>
                                {langFormat("sequencingResults.col.protein")}
                              </th>
                              <th>{langFormat("verify.variants.colRead")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {result.variants.map((variant, index) => (
                              <tr
                                key={`${variant.type}-${variant.refPos}-${index}`}
                              >
                                <td>{variant.type}</td>
                                <td>
                                  {formatNumber((variant.refPos ?? 0) + 1)}
                                </td>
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
                        <span>
                          {langFormat("sequencingResults.record.source")}
                        </span>
                        <strong>
                          {langFormat(
                            "sequencingResults.record.source.results",
                          )}
                        </strong>
                      </div>
                      <div>
                        <span>
                          {langFormat("sequencingResults.col.verdict")}
                        </span>
                        <strong>{langFormat(verdictKey(result))}</strong>
                      </div>
                      <div>
                        <span>
                          {langFormat("sequencingResults.record.files")}
                        </span>
                        <strong>{recordPreview.inputFiles.length}</strong>
                      </div>
                      <div>
                        <span>
                          {langFormat("sequencingResults.record.evidence")}
                        </span>
                        <strong>
                          {langFormat(
                            "sequencingResults.record.evidenceValue",
                            {
                              aligned: recordPreview.evidence.alignedReads,
                              total: recordPreview.evidence.totalReads,
                              variants: recordPreview.evidence.variantCount,
                            },
                          )}
                        </strong>
                      </div>
                      <div>
                        <span>
                          {langFormat("sequencingResults.record.payload")}
                        </span>
                        <strong>
                          {langFormat(
                            "sequencingResults.record.payload.summary",
                          )}
                        </strong>
                      </div>
                      <div>
                        <span>
                          {langFormat("sequencingResults.record.rawReads")}
                        </span>
                        <strong>
                          {langFormat(
                            "sequencingResults.record.rawReads.excluded",
                          )}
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
            ) : null}
          </main>
        </div>
      </div>
    </div>
  );
};

export default SequencingResults;
