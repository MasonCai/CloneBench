import "./style.css";
import "./sequencingIntelligence.css";

import { Button, Tag } from "@blueprintjs/core";
import {
  type ChangeEvent,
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
import { buildPersistedSampleGroupingReview } from "@/features/sequencing/persistedSampleGrouping.js";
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
  formatNumber,
  formatPercent,
} from "@/features/sequencing/ui/evidenceDisplay.js";
import type { PickedFile, VerifyResult } from "@/features/sequencing/ui/types";
import {
  annotateVariantConsequences,
  cdsFeaturesFromSequenceData,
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
  type DataAssetRecord,
  type DataBatchSummary,
  dataDriveClient,
} from "@/services/tauri/dataDriveClient";
import {
  type CreateSequenceInput,
  isTauri,
  libraryClient,
  type SequenceRecord,
  type SequenceSummary,
  type VerificationRecordSummary,
} from "@/services/tauri/libraryClient";

import ConsensusPromotionCard from "./ConsensusPromotionCard";
import { verdictClass, verdictKey } from "./resultPresentation";
import type { SangerTrimSelection } from "./sangerTrimTypes";
import SequencingDataIntake from "./SequencingDataIntake";
import type { GroupingReview } from "./SequencingSuggestions";
import SequencingSuggestions from "./SequencingSuggestions";
import SequencingTaskResults, {
  type ConsequenceInfo,
  type ResultView,
  type SampleRun,
} from "./SequencingTaskResults";
import SequencingTaskSetup from "./SequencingTaskSetup";
import { orderFrozenAssetInputs } from "./taskRerunContract.js";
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
  location?: { search?: string; state?: SequencingLocationState };
  surface?: SequencingSurface;
};
type RunStatus = "idle" | "running" | "done" | "error";
type ReferenceSource = "file" | "library";
type SequencingMethod = "sanger" | "short_read" | "long_read";
type TaskView = "setup" | "results";
type DataView = "files" | "samples";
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

const workspaceStatusKey = (
  status: RunStatus,
  result: VerifyResult | null,
): string => {
  if (status === "running") return "sequencingResults.status.running";
  if (status === "error") return "sequencingResults.status.error";
  return verdictKey(result);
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
  const [managedBatch, setManagedBatch] = useState<DataBatchSummary | null>(
    null,
  );
  const [managedAssets, setManagedAssets] = useState<DataAssetRecord[]>([]);
  const [managedAnalysisAssetIds, setManagedAnalysisAssetIds] = useState<
    string[]
  >([]);
  // Parallel to `reads`: unlike managedAnalysisAssetIds this intentionally
  // excludes the optional reference asset, so a sample run can freeze the
  // exact managed source files that produced its durable artifact.
  const [managedReadAssetIds, setManagedReadAssetIds] = useState<string[]>([]);
  const [managedLoading, setManagedLoading] = useState(false);
  const [managedTaskId, setManagedTaskId] = useState<string | null>(null);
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
  useEffect(
    () => () => {
      runGuard.invalidate();
    },
    [runGuard],
  );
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

  const managedBatchId = useMemo(
    () =>
      surface === "task"
        ? new URLSearchParams(location?.search ?? "").get("batchId")
        : null,
    [location?.search, surface],
  );
  const rerunTaskId = useMemo(
    () =>
      surface === "task"
        ? new URLSearchParams(location?.search ?? "").get("rerunTaskId")
        : null,
    [location?.search, surface],
  );

  useEffect(() => {
    if (!desktopRuntime || !managedBatchId || surface !== "task")
      return undefined;
    let cancelled = false;
    setManagedLoading(true);
    setError(null);
    void (async () => {
      try {
        const [batchRows, assetRows, sampleRows, rerunDetail] =
          await Promise.all([
            dataDriveClient.listBatches({ query: managedBatchId, limit: 200 }),
            dataDriveClient.listAssets(managedBatchId),
            dataDriveClient.listSamples(managedBatchId),
            rerunTaskId
              ? dataDriveClient.getTask(rerunTaskId)
              : Promise.resolve(null),
          ]);
        const batch = batchRows.find((row) => row.id === managedBatchId);
        if (!batch) throw new Error(langFormat("dataDrive.task.batchMissing"));
        if (rerunDetail && rerunDetail.sourceBatchId !== managedBatchId) {
          throw new Error(
            langFormat("sequencingResults.error.rerunUnavailable"),
          );
        }
        const assetById = new Map(assetRows.map((asset) => [asset.id, asset]));
        const frozenAssetInputs =
          rerunDetail?.inputs.filter((input) => input.sourceKind === "asset") ??
          [];
        let orderedFrozenInputs: ReturnType<typeof orderFrozenAssetInputs> = [];
        try {
          orderedFrozenInputs = rerunDetail
            ? orderFrozenAssetInputs(frozenAssetInputs)
            : [];
        } catch {
          throw new Error(
            langFormat("sequencingResults.error.rerunUnavailable"),
          );
        }
        const frozenAssets = orderedFrozenInputs.map(({ input, readIndex }) => {
          const asset = assetById.get(input.sourceId);
          if (!asset || asset.checksum !== input.checksum) {
            throw new Error(
              langFormat("sequencingResults.error.rerunUnavailable"),
            );
          }
          return { asset, input, readIndex };
        });
        const sequenceReferenceInput = rerunDetail?.inputs.find(
          (input) =>
            input.sourceKind === "sequence" && input.role === "reference",
        );
        if (sequenceReferenceInput) {
          const record = await libraryClient.get(
            sequenceReferenceInput.sourceId,
          );
          if (
            record.version !== sequenceReferenceInput.sourceVersion ||
            record.checksum !== sequenceReferenceInput.checksum
          ) {
            throw new Error(
              langFormat("sequencingResults.error.rerunUnavailable"),
            );
          }
        }
        const referenceAsset = rerunDetail
          ? frozenAssets.find(({ input }) => input.role === "reference")?.asset
          : assetRows.find((asset) => asset.kind === "reference");
        const analysisAssets = rerunDetail
          ? frozenAssets
              .filter(({ input }) => input.role === "read")
              .sort(
                (left, right) => (left.readIndex ?? 0) - (right.readIndex ?? 0),
              )
              .map(({ asset }) => asset)
          : assetRows.filter(
              (asset) =>
                asset.kind !== "attachment" &&
                asset.kind !== "reference" &&
                (batch.method === "sanger" || asset.kind === "consensus"),
            );
        const plannedRawAssets =
          !rerunDetail && analysisAssets.length === 0
            ? assetRows.filter((asset) => asset.kind === "raw_read")
            : [];
        const analysisInputAssets = [...analysisAssets, ...plannedRawAssets];
        const load = async (asset: DataAssetRecord): Promise<PickedFile> => {
          const content = await dataDriveClient.readAsset(asset.id);
          return asPickedFile(
            new File([Uint8Array.from(content.bytes)], asset.originalName),
          );
        };
        const [nextReference, loadedReads] = await Promise.all([
          referenceAsset ? load(referenceAsset) : Promise.resolve(null),
          Promise.all(analysisAssets.map(load)),
        ]);
        const nextReads = [
          ...loadedReads,
          ...plannedRawAssets.map((asset) =>
            asPickedFile(new File([], asset.originalName)),
          ),
        ];
        if (cancelled) return;
        let rerunParams: Record<string, unknown> = {};
        if (rerunDetail) {
          try {
            const parsed = JSON.parse(rerunDetail.task.paramsJson) as unknown;
            if (
              parsed &&
              typeof parsed === "object" &&
              !Array.isArray(parsed)
            ) {
              rerunParams = parsed as Record<string, unknown>;
            }
          } catch {
            throw new Error(
              langFormat("sequencingResults.error.rerunUnavailable"),
            );
          }
        }
        const frozenGrouping =
          rerunParams.grouping &&
          typeof rerunParams.grouping === "object" &&
          !Array.isArray(rerunParams.grouping)
            ? (rerunParams.grouping as GroupingReview)
            : null;
        resetAnalysis();
        setManagedBatch(batch);
        setManagedAssets(
          rerunDetail ? frozenAssets.map(({ asset }) => asset) : assetRows,
        );
        setManagedAnalysisAssetIds([
          ...(referenceAsset ? [referenceAsset.id] : []),
          ...analysisAssets.map((asset) => asset.id),
          ...plannedRawAssets.map((asset) => asset.id),
        ]);
        setManagedReadAssetIds([
          ...analysisAssets.map((asset) => asset.id),
          ...plannedRawAssets.map((asset) => asset.id),
        ]);
        setManagedTaskId(rerunDetail?.task.id ?? null);
        setReference(nextReference);
        setRefSource(
          sequenceReferenceInput
            ? "library"
            : nextReference
              ? "file"
              : "library",
        );
        setLibraryRefId(sequenceReferenceInput?.sourceId ?? "");
        setReads(nextReads);
        const method = rerunDetail?.task.method ?? batch.method;
        setManualMethod(method === "unknown" ? "" : method);
        if (typeof rerunParams.circular === "boolean") {
          setCircular(rerunParams.circular);
        }
        const persistedGrouping =
          frozenGrouping ??
          (buildPersistedSampleGroupingReview(
            sampleRows,
            analysisInputAssets,
          ) as GroupingReview | null);
        setGroupingReview(persistedGrouping);
        groupingFingerprint.current = persistedGrouping
          ? JSON.stringify(persistedGrouping)
          : "";
      } catch (cause) {
        if (!cancelled) {
          setManagedBatch(null);
          setManagedAssets([]);
          setManagedAnalysisAssetIds([]);
          setManagedReadAssetIds([]);
          setManagedTaskId(null);
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      } finally {
        if (!cancelled) setManagedLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [desktopRuntime, managedBatchId, rerunTaskId, resetAnalysis, surface]);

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
    let durableTaskId: string | null = null;
    const cancelDurableTask = async () => {
      if (!durableTaskId) return;
      await dataDriveClient.cancelTask(durableTaskId).catch(() => undefined);
    };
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

      if (managedBatch && managedAssets.length > 0) {
        const analysisAssetIds = new Set(managedAnalysisAssetIds);
        let readIndex = 0;
        const assetInputs = managedAssets
          .filter((asset) => analysisAssetIds.has(asset.id))
          .map((asset, inputIndex) => ({
            checksum: asset.checksum,
            role: asset.kind === "reference" ? "reference" : "read",
            snapshotJson: JSON.stringify({
              byteSize: asset.byteSize,
              format: asset.format,
              inputIndex,
              kind: asset.kind,
              name: asset.originalName,
              readIndex: asset.kind === "reference" ? null : readIndex++,
            }),
            sourceId: asset.id,
            sourceKind: "asset" as const,
            sourceVersion: null,
          }));
        const referenceInput = libraryRecord
          ? [
              {
                checksum: libraryRecord.checksum,
                role: "reference",
                snapshotJson: JSON.stringify({
                  circular: libraryRecord.circular,
                  name: libraryRecord.name,
                }),
                sourceId: libraryRecord.id,
                sourceKind: "sequence" as const,
                sourceVersion: libraryRecord.version,
              },
            ]
          : [];
        const task = await dataDriveClient.createTask({
          boundSequenceId: libraryRecord?.id ?? null,
          inputs: [...referenceInput, ...assetInputs],
          method: selectedMethod,
          paramsJson: JSON.stringify({
            batchId: managedBatch.id,
            circular,
            grouping: groupingReview,
          }),
          rerunOf: managedTaskId,
          taskType: "sequencing_verify",
        });
        durableTaskId = task.id;
        setManagedTaskId(task.id);
        await dataDriveClient.updateTaskStatus(task.id, "running");
      }

      const nextSampleRuns = await Promise.all(
        (samplePlan.plans as SampleRunPlan[]).map(async (plan) => {
          const sampleReads = plan.readIndexes.flatMap((index) =>
            reads[index] ? [reads[index]] : [],
          );
          const verification = (
            libraryReference
              ? await parseReadsAndVerify(libraryReference, sampleReads, {
                  circular,
                })
              : await parseAndVerify(
                  { reference, reads: sampleReads },
                  { circular },
                )
          ) as VerifyResult;
          const next = {
            ...verification,
            analysisParameters: {
              ...verification.analysisParameters,
              method: selectedMethod,
            },
          } as VerifyResult;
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
      if (!runGuard.isCurrent(generation)) {
        await cancelDurableTask();
        return;
      }
      const first = nextSampleRuns[0];
      if (!first) throw new Error("No sample analysis plan was produced");
      setRefContext(nextRefContext);
      setSampleRuns(nextSampleRuns);
      setSelectedSampleId(first.sampleId);
      setConsequences(first.consequences);
      setResult(first.result);
      if (durableTaskId) {
        const completedTaskId = durableTaskId;
        await Promise.all(
          nextSampleRuns.map((sample) =>
            dataDriveClient.createArtifact({
              taskId: completedTaskId,
              sampleId: managedBatch ? sample.sampleId : null,
              kind: "sequencing_verification",
              summaryJson: JSON.stringify({
                sampleKey: sample.sampleId,
                sampleName: sample.sampleName,
                selectedAssetIds: sample.readIndexes.flatMap((index) =>
                  managedReadAssetIds[index]
                    ? [managedReadAssetIds[index]]
                    : [],
                ),
                verdict: normalizeVerificationVerdict(sample.result),
                warningCodes: sample.warningCodes,
                consequences: sample.consequences,
              }),
              evidenceJson: JSON.stringify(
                buildVerificationEvidence(sample.result),
              ),
            }),
          ),
        );
        await dataDriveClient.updateTaskStatus(completedTaskId, "done");
      }
      setStatus("done");
      setResultView("overview");
      setTaskView("results");
    } catch (e) {
      if (!runGuard.isCurrent(generation)) {
        await cancelDurableTask();
        return;
      }
      if (durableTaskId) {
        await dataDriveClient
          .updateTaskStatus(durableTaskId, "failed", "analysis_failed")
          .catch(() => undefined);
      }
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
        analysisParameters: {
          method: selectedMethod,
          ...(outcome.trimAudits.length > 0
            ? { sangerTrims: outcome.trimAudits }
            : {}),
        },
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
        source: managedTaskId
          ? {
              artifactId: null,
              fileName: sourceFile?.name ?? String(editorResult.reads[0].id),
              returnPath: `/tasks?taskId=${encodeURIComponent(managedTaskId)}`,
              sampleId: activeSampleRun?.sampleId ?? null,
              sampleName: activeSampleRun?.sampleName ?? null,
              taskId: managedTaskId,
            }
          : null,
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
            <SequencingDataIntake
              circular={circular}
              desktopRuntime={desktopRuntime}
              libraryRefId={libraryRefId}
              libraryReferences={libRefs}
              manualMethod={manualMethod}
              modality={modality}
              onChooseReads={chooseReads}
              onChooseReference={chooseReference}
              onChooseSet={chooseSet}
              onCircularChange={(next) => {
                setCircular(next);
                resetAnalysis();
              }}
              onLibraryRefChange={(id) => {
                setLibraryRefId(id);
                resetAnalysis();
              }}
              onManualMethodChange={(method) => {
                setManualMethod(method);
                resetAnalysis();
              }}
              onRefSourceChange={(source) => {
                setRefSource(source);
                resetAnalysis();
              }}
              readsCount={reads.length}
              readsInput={readsInput}
              readsMeta={readsMeta}
              referenceInput={referenceInput}
              referenceMeta={referenceMeta}
              refSource={refSource}
              running={running}
              setInput={setInput}
            />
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
              <SequencingTaskSetup
                analysisPlanned={analysisPlanned}
                canRun={canRun}
                circular={circular}
                error={
                  managedLoading ? langFormat("dataDrive.task.loading") : error
                }
                groupingReady={groupingReady}
                hasReference={hasReference}
                libraryReferences={libRefs}
                managedBatchName={managedBatch?.name ?? null}
                methodValue={manualMethod}
                selectedLibraryRefId={libraryRefId}
                onCircularChange={(value) => {
                  setCircular(value);
                  resetAnalysis();
                }}
                onLibraryReferenceChange={(id) => {
                  setRefSource("library");
                  setReference(null);
                  setLibraryRefId(id);
                  resetAnalysis();
                }}
                onMethodChange={(value) => {
                  setManualMethod(value);
                  resetAnalysis();
                }}
                readsCount={reads.length}
                readsMeta={readsMeta}
                referenceName={referenceName}
              />
            ) : null}

            {surface === "task" &&
            taskView === "setup" &&
            managedBatch &&
            reads.length > 0 ? (
              <SequencingSuggestions
                onReviewChange={handleGroupingReviewChange}
                reads={workspaceReadFiles}
              />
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
              <SequencingTaskResults
                consequences={consequences}
                coverage={coverage}
                error={error}
                hasEditorReference={Boolean(refContext)}
                onEditingChange={setTrimEditing}
                onLoadExample={loadExample}
                onOpenInEditor={openInEditor}
                onResultViewChange={setResultView}
                onSampleSelect={selectSampleRun}
                onTrimSelectionChange={reanalyzeWithSangerTrim}
                readCount={reads.length}
                recordPreview={recordPreview}
                referenceName={referenceName}
                refSource={refSource}
                result={result}
                resultView={resultView}
                running={running}
                sampleRuns={sampleRuns}
                savedRecords={savedRecords}
                selectedSampleId={selectedSampleId}
                syntheticDemo={syntheticDemo}
                trimSelections={trimSelections}
                warnings={warnings}
              />
            ) : null}
          </main>
        </div>
      </div>
    </div>
  );
};

export default SequencingResults;
