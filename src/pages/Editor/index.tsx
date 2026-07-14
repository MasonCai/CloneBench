import "./style.css";

import {
  Button,
  ButtonGroup,
  Dialog,
  type DialogProps,
  Popover,
  Position,
} from "@blueprintjs/core";
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import AboutDialog from "@/components/AboutDialog";
import SideRail from "@/components/SideRail";
import exampleSequenceData from "@/exampleData/exampleSequenceData";
import {
  normalizeSeq,
  reverseComplement,
} from "@/features/analysis/codonTable.js";
import AnalysisDialog from "@/features/analysis/ui/AnalysisDialog";
import { getCommonFeatureAutoAnnotateList } from "@/features/annotation/commonFeatures";
import {
  readEditorLayoutPreferences,
  updateEditorLayoutPreference,
  writeEditorLayoutPreferences,
} from "@/features/editor/editorLayoutPreferences.js";
import {
  createOpenDocumentTabs,
  inferDocumentRole,
} from "@/features/editor/openDocumentTabs.js";
import CLONEBENCH_OVE_RESTRICTION_ENZYMES from "@/features/enzymes/oveRestrictionEnzymes.js";
import {
  DEFAULT_CIRCULAR_MAP_SIZE,
  DEFAULT_LINEAR_MAP_WIDTH,
  normalizeExportDpi,
} from "@/features/export/mapExportCore";
import {
  exportCircularMap,
  exportLinearMap,
} from "@/features/export/mapExportRuntime";
import {
  consumeSequencingEditorHandoff,
  peekSequencingEditorHandoff,
} from "@/features/sequencing/editorHandoff.js";
import { sequencingToAlignmentTracks } from "@/features/sequencing/sequencingToAlignmentTracks.js";
import { sequencingToMapTracks } from "@/features/sequencing/sequencingToMapTracks.js";
import type { VerifyResult } from "@/features/sequencing/ui/types";
import {
  coveredRangesFromVerificationEvidence,
  createVerificationRecordInput,
} from "@/features/sequencing/verificationRecord.js";
import { createDocumentResultWorkspaceCache } from "@/features/tools/documentResultWorkspaceCache.js";
import {
  EDITOR_TOOL_IDS,
  getEditorToolTarget,
  toolsRouteForEditor,
} from "@/features/tools/editorToolIntegration.js";
import {
  assessArtifactContext,
  createDocumentContext,
  rebindDocumentContext,
} from "@/features/tools/resultArtifactContext.js";
import {
  findTool as findToolJs,
  listToolSections as listToolSectionsJs,
} from "@/features/tools/toolCatalog.js";
import {
  extractFeatureSequence,
  extractSelectionSequence,
  resolveSelectedFeature,
} from "@/features/tools/toolInputScope.js";
import { createToolResultRerunRequest } from "@/features/tools/toolResultRerun.js";
import {
  createToolResultTrack,
  junctionResultTracks,
  toOveSelectionLayer,
  upsertToolResultTrack,
} from "@/features/tools/toolResultTracks.js";
import { createToolRunProvenance } from "@/features/tools/toolRunProvenance.js";
import { langFormat } from "@/lang";
import {
  type CreateVerificationRecordInput,
  isTauri,
  libraryClient,
  type SequenceRecord,
  type VerificationRecord,
  type VerificationRecordSummary,
} from "@/services/tauri/libraryClient";
import store from "@/store";
import {
  actions as oveActions,
  addAlignment,
  CircularViewUnconnected,
  Editor,
  LinearViewUnconnected,
  updateEditor,
} from "@/view";
import { autoAnnotateFeatures } from "@/view/AutoAnnotate";
import { visibilityDefaultValues } from "@/view/redux/annotationVisibility";

import { demoSequenceDataForId } from "../Library/demoLibrary";
import AnalysisToolsDialog from "./AnalysisToolsDialog";
import CalculatorsDialog from "./CalculatorsDialog";
import CloneToolsDialog, {
  type CloneProductMapInput,
} from "./CloneToolsDialog";
import CompareToolsDialog from "./CompareToolsDialog";
import DigestDialog from "./DigestDialog";
import EnzymeToolsDialog from "./EnzymeToolsDialog";
import FormatToolsDialog from "./FormatToolsDialog";
import PrimerToolsDialog, {
  type MapPrimerInput,
  type ToolRangeResultMeta,
} from "./PrimerToolsDialog";
import SidePanel, {
  type ArtifactContextStatus,
  type DocumentContext,
  type EditorSelectionLayerOptions,
  type SidePanelTab,
  type ToolResultTrack,
} from "./SidePanel";
import { toolLabel } from "./toolLabel";
import ToolsLauncher, { type ToolEntry } from "./ToolsLauncher";
import VerifyPanel from "./VerifyPanel";
import { type AlignmentRun, type VerificationInputFile } from "./VerifyTab";

// Catalog grouped by section, ready tools only — the source for the menu-bar
// Tools menu (built in menuFilter) and the launcher.
const listToolSections = listToolSectionsJs as (opts?: {
  includePlanned?: boolean;
}) => { id: string; label: string; tools: ToolEntry[] }[];
const findTool = findToolJs as (id: string) => ToolEntry | null;

const EDITOR_NAME = "mainEditor";
// Redux key for this editor's sequencing-verification alignment run.
const VERIFY_ALIGNMENT_ID = "mainEditor-verify";
const AUTOSAVE_DELAY_MS = 1500;
const SPECIAL_IDS = new Set(["new", "example", "import"]);
const EDITOR_DRAFT_PREFIX = "clonebench:editor-draft:";
// Catalog tools that already have a concrete editor surface. The mapping lives
// in src/features/tools/editorToolIntegration.js so Tools page, menu, and URL
// deep links share the same OVE/editor contract.
const EDITOR_LAUNCHABLE_TOOL_IDS = new Set<string>(EDITOR_TOOL_IDS);

type EditorPageProps = {
  history: { push: (path: string) => void; replace: (path: string) => void };
  location?: { search?: string };
  match?: { params?: { id?: string } };
};

type OveSequenceData = {
  name?: string;
  sequence?: string;
  circular?: boolean;
  [key: string]: unknown;
};

type VersionHistoryRow = {
  versionId: number;
  dateChanged: string;
  editedBy: string;
  revisionType: string;
  sortDate?: string;
};

type SaveMode = "save" | "save_as" | "autosave";
type MapExportFormat = "svg" | "png" | "pdf";
type MapExportView = "circular" | "linear";
type AutoAnnotateProps = { annotationType?: string };
type SaveFn = (
  seq: OveSequenceData,
  onSuccess?: () => void,
  mode?: SaveMode,
) => Promise<boolean>;
type MapExportRequest = {
  annotationLabelVisibility?: Record<string, unknown>;
  annotationVisibility?: Record<string, unknown>;
  dpi: number;
  format: MapExportFormat;
  rotationRadians?: number;
  sequenceData: OveSequenceData;
  view: MapExportView;
};
type PersistJob = {
  autosaveGeneration?: number;
  mode: SaveMode;
  onSuccess?: () => void;
  routeGeneration: number;
  seq: OveSequenceData;
};
type SaveConflictState = { message: string; seq: OveSequenceData } | null;
type ConflictAction = "reload" | "save_as" | null;
type EditorLayoutMode = "balanced" | "map" | "sequence" | "analysis" | "verify";
type EditorLayoutWorkflow = "editor" | "tool" | "verify";
type DocumentRole = "vector" | "insert" | "product" | "reference";
type DocumentVerification = "pass" | "warn" | "fail" | null;
type OpenDocumentTab = {
  dirty: boolean;
  id: string;
  name: string;
  path: string;
  readOnly: boolean;
  role: DocumentRole;
  stale: boolean;
  verification: DocumentVerification;
};
type ConstructionSourceSummary = {
  documentName?: string;
  documentVersion?: number | null;
  end?: number;
  role?: string;
  sourceKind?: string;
  start?: number;
};
type ConstructionSummary = {
  assumptions: string[];
  enzymes: string[];
  method: string;
  primers: Array<{ name?: string }>;
  sources: ConstructionSourceSummary[];
  steps: Array<Record<string, unknown>>;
};
type EditorSummary = {
  circular: boolean;
  construction: ConstructionSummary | null;
  length: number;
  name: string;
};
type VerifyArtifact = {
  context: DocumentContext;
  inputFiles: VerificationInputFile[];
  result: VerifyResult;
  run: AlignmentRun;
  sequenceVersion: number | null;
};
type DocumentResultWorkspace = {
  toolResultTracks: ToolResultTrack[];
  verifyArtifact: VerifyArtifact | null;
};
type EditorStateSlice = {
  VectorEditor?: Record<
    string,
    {
      annotationLabelVisibility?: Record<string, unknown>;
      annotationVisibility?: Record<string, unknown>;
      sequenceData?: OveSequenceData;
    }
  >;
};

// Session-only and intentionally module-scoped: it survives Editor unmounts
// while navigating through Library/Tools, but clears on app reload. T9-D owns
// durable verification records; this cache must never become hidden storage.
const documentResultWorkspaceCache = createDocumentResultWorkspaceCache({
  maxEntries: 8,
});
// Session-only metadata. Sequence content continues to live in the local
// library or an explicit session draft; tabs never create a second data store.
const openDocumentTabWorkspace = createOpenDocumentTabs({ maxEntries: 12 });
const isResultWorkspaceCacheable = (documentId: string) =>
  documentId !== "new" && documentId !== "import";
const buildVerificationRecordInput =
  createVerificationRecordInput as unknown as (options: {
    inputFiles: VerificationInputFile[];
    referenceChecksum: string;
    referenceName: string;
    result: VerifyResult;
    sequenceId: string;
    sequenceVersion: number;
    sourceSurface: "editor";
  }) => CreateVerificationRecordInput;

const toolResultFocusOptions = (
  track: ToolResultTrack,
): EditorSelectionLayerOptions => ({
  className: "clonebench-tool-result-focus-selection",
  color: track.color,
  customTitle: track.label,
  hideCarets: true,
  style: {
    background:
      track.kind === "coverage"
        ? "rgba(5, 150, 105, 0.18)"
        : "rgba(79, 70, 229, 0.22)",
    fill:
      track.kind === "coverage"
        ? "rgba(5, 150, 105, 0.24)"
        : "rgba(79, 70, 229, 0.3)",
    opacity: track.kind === "coverage" ? 0.22 : 0.34,
  },
});

const emptySequence = () => ({
  sequence: "",
  name: langFormat("editor.untitled"),
  circular: false,
});

const modIndex = (value: number, length: number) =>
  ((value % length) + length) % length;

// Find where a primer's forward-strand footprint sits on the live sequence and
// return 0-based inclusive OVE coordinates. Used only when the primer tool's
// template diverges from the live sequence; picks the occurrence nearest the
// engine hint (handles tandem repeats) and wraps the origin for circular DNA.
const locateFootprint = (
  seq: string,
  footprint: string,
  hint: number,
  circular: boolean,
): { start: number; end: number } | null => {
  const n = seq.length;
  if (!footprint || footprint.length > n) return null;
  const hay = circular ? seq + seq : seq;
  // Scan every occurrence in the (possibly doubled) haystack and keep the one
  // nearest the engine hint, so tandem repeats resolve to the intended site.
  let best = -1;
  let i = hay.indexOf(footprint);
  while (i !== -1 && i < n) {
    if (best === -1 || Math.abs(i - hint) < Math.abs(best - hint)) best = i;
    i = hay.indexOf(footprint, i + 1);
  }
  if (best === -1) return null;
  const end = circular
    ? modIndex(best + footprint.length - 1, n)
    : best + footprint.length - 1;
  return { start: best, end };
};

const errText = (e: unknown): string =>
  typeof e === "object" && e !== null && "message" in e
    ? String((e as { message: unknown }).message)
    : String(e);

const sequenceContentFingerprint = (sequenceData: OveSequenceData): string => {
  const persisted = { ...sequenceData };
  delete persisted.stateTrackingId;
  return JSON.stringify(persisted);
};

const parseStoredSequenceData = (rec: SequenceRecord): OveSequenceData => {
  const parsed = JSON.parse(rec.sequenceDataJson) as unknown;
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("sequenceDataJson must be an object");
  }
  return parsed as OveSequenceData;
};

const formatDate = (value: string) =>
  Number.isNaN(Date.parse(value)) ? value : new Date(value).toLocaleString();

const formatCompactNumber = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);

const DialogWithChildren = Dialog as unknown as (
  props: DialogProps & { children?: ReactNode },
) => JSX.Element;

const SIDE_PANEL_TABS = new Set<SidePanelTab>([
  "analysis",
  "orfs",
  "enzymes",
  "features",
  "primers",
  "verify",
]);

const sidePanelTabFromSearch = (
  search: string | undefined,
): SidePanelTab | null => {
  if (!search) return null;
  const panel = new URLSearchParams(search).get("panel");
  return SIDE_PANEL_TABS.has(panel as SidePanelTab)
    ? (panel as SidePanelTab)
    : null;
};

const toolIdFromSearch = (search: string | undefined): string | null => {
  if (!search) return null;
  return new URLSearchParams(search).get("tool");
};

const draftTokenFromSearch = (search: string | undefined): string | null => {
  if (!search) return null;
  const token = new URLSearchParams(search).get("draft");
  return token && /^[a-z0-9-]+$/i.test(token) ? token : null;
};

const sequencingHandoffTokenFromSearch = (
  search: string | undefined,
): string | null => {
  if (!search) return null;
  const token = new URLSearchParams(search).get("sequencingHandoff");
  return token && /^[a-z0-9-]+$/i.test(token) ? token : null;
};

const verificationVerdictLabel = (verdict: string): string => {
  if (verdict === "PASS") return langFormat("verify.verdict.pass");
  if (verdict === "FAIL") return langFormat("verify.verdict.fail");
  if (verdict === "BLOCKED") return langFormat("verify.verdict.blocked");
  return langFormat("verify.verdict.warn");
};

type EditorDraftPayload = {
  role?: DocumentRole;
  sequenceData: OveSequenceData;
  toolResultTracks: ToolResultTrack[];
};

const readEditorDraft = (token: string | null): EditorDraftPayload | null => {
  if (!token || typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${EDITOR_DRAFT_PREFIX}${token}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null) return null;
    if (
      "sequenceData" in parsed &&
      typeof parsed.sequenceData === "object" &&
      parsed.sequenceData !== null
    ) {
      return {
        role:
          (parsed as { role?: unknown }).role === "product"
            ? "product"
            : undefined,
        sequenceData: parsed.sequenceData as OveSequenceData,
        toolResultTracks: Array.isArray(
          (parsed as { toolResultTracks?: unknown }).toolResultTracks,
        )
          ? ((parsed as { toolResultTracks?: ToolResultTrack[] })
              .toolResultTracks ?? [])
          : [],
      };
    }
    // Read legacy drafts written before result tracks were introduced.
    return { sequenceData: parsed as OveSequenceData, toolResultTracks: [] };
  } catch {
    return null;
  }
};

const writeEditorDraft = (
  sequenceData: OveSequenceData,
  toolResultTracks: ToolResultTrack[] = [],
  role?: DocumentRole,
): string | null => {
  if (typeof window === "undefined") return null;
  try {
    const token = `${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 10)}`;
    window.sessionStorage.setItem(
      `${EDITOR_DRAFT_PREFIX}${token}`,
      JSON.stringify({ role, sequenceData, toolResultTracks, version: 1 }),
    );
    return token;
  } catch {
    return null;
  }
};

const updateEditorDraft = (
  token: string,
  sequenceData: OveSequenceData,
  toolResultTracks: ToolResultTrack[],
  role?: DocumentRole,
): boolean => {
  if (typeof window === "undefined") return false;
  try {
    window.sessionStorage.setItem(
      `${EDITOR_DRAFT_PREFIX}${token}`,
      JSON.stringify({ role, sequenceData, toolResultTracks, version: 1 }),
    );
    return true;
  } catch {
    return false;
  }
};

const isConflictError = (e: unknown): boolean => {
  if (typeof e === "object" && e !== null && "kind" in e) {
    return String((e as { kind: unknown }).kind) === "conflict";
  }
  return errText(e).includes("version mismatch");
};

// v0.1 / T2: clean OVE wrapper backed by the local library. Loads a stored
// sequence by id (falling back to the example/empty when off-DB or in a plain
// browser) and persists editor actions through the typed Tauri client.
// OVE menu definitions are heterogeneous: separator strings ("--") or item
// objects. Only the shape menuFilter needs to read/extend is modeled here.
type OveMenuItem =
  | string
  | {
      text?: string;
      cmd?: string;
      onClick?: () => void;
      submenu?: OveMenuItem[];
      [key: string]: unknown;
    };

const EditorPage = (props: EditorPageProps) => {
  const id: string = props.match?.params?.id ?? "example";
  const initialResultWorkspaceRef = useRef<DocumentResultWorkspace | null>(
    isResultWorkspaceCacheable(id)
      ? (documentResultWorkspaceCache.load(
          id,
        ) as DocumentResultWorkspace | null)
      : null,
  );
  const resultWorkspaceOwnerIdRef = useRef(id);
  const activeDocumentIdRef = useRef(id);
  activeDocumentIdRef.current = id;
  const documentContextCacheRef = useRef<{
    circular: boolean;
    context: DocumentContext;
    documentId: string;
    sequence: string;
  } | null>(null);
  const readLiveDocumentContext = useCallback((): DocumentContext => {
    const sequenceData = (store.getState() as EditorStateSlice).VectorEditor?.[
      EDITOR_NAME
    ]?.sequenceData;
    const sequence = sequenceData?.sequence ?? "";
    const circular = Boolean(sequenceData?.circular);
    const cached = documentContextCacheRef.current;
    if (
      cached?.documentId === id &&
      cached.sequence === sequence &&
      cached.circular === circular
    ) {
      return cached.context;
    }
    const context = createDocumentContext({
      circular,
      documentId: id,
      sequence,
    }) as DocumentContext;
    documentContextCacheRef.current = {
      circular,
      context,
      documentId: id,
      sequence,
    };
    return context;
  }, [id]);
  const [documentContext, setDocumentContext] = useState<DocumentContext>(
    readLiveDocumentContext,
  );
  useEffect(() => {
    const updateContext = () => {
      const next = readLiveDocumentContext();
      setDocumentContext((current) =>
        current.documentId === next.documentId &&
        current.checksum === next.checksum &&
        current.circular === next.circular &&
        current.sequenceLength === next.sequenceLength
          ? current
          : next,
      );
    };
    updateContext();
    return store.subscribe(updateContext);
  }, [readLiveDocumentContext]);
  const draftToken = draftTokenFromSearch(props.location?.search);
  const documentTabId = draftToken ? `${id}:${draftToken}` : id;
  const documentTabPath = draftToken
    ? `/editor/${id}?draft=${encodeURIComponent(draftToken)}`
    : `/editor/${id}`;
  const [openDocumentTabs, setOpenDocumentTabs] = useState<OpenDocumentTab[]>(
    () => openDocumentTabWorkspace.list() as OpenDocumentTab[],
  );
  const [documentDirty, setDocumentDirty] = useState(Boolean(draftToken));
  const [documentReadOnly, setDocumentReadOnly] = useState(false);
  const documentReadOnlyRef = useRef(false);
  const documentLoadingRef = useRef(true);
  useEffect(() => {
    if (documentReadOnly) setDocumentDirty(false);
  }, [documentReadOnly]);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [analysisToolsOpen, setAnalysisToolsOpen] = useState(false);
  const [analysisTool, setAnalysisTool] = useState<string | null>(null);
  const [digestOpen, setDigestOpen] = useState(false);
  const [digestInitialEnzymes, setDigestInitialEnzymes] = useState<string[]>(
    [],
  );
  const [enzymeToolsOpen, setEnzymeToolsOpen] = useState(false);
  const [enzymeTool, setEnzymeTool] = useState<string | null>(null);
  const [cloneOpen, setCloneOpen] = useState(false);
  const [cloneTool, setCloneTool] = useState<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [calculatorsOpen, setCalculatorsOpen] = useState(false);
  const [calculatorTool, setCalculatorTool] = useState<string | null>(null);
  const [primerToolsOpen, setPrimerToolsOpen] = useState(false);
  const [primerTool, setPrimerTool] = useState<string | null>(null);
  const [formatToolsOpen, setFormatToolsOpen] = useState(false);
  const [formatTool, setFormatTool] = useState<string | null>(null);
  const [compareToolsOpen, setCompareToolsOpen] = useState(false);
  const [compareTool, setCompareTool] = useState<string | null>(null);
  const [dockedTool, setDockedTool] = useState<ToolEntry | null>(null);
  const [layoutPreferences, setLayoutPreferences] = useState(
    readEditorLayoutPreferences,
  );
  useEffect(() => {
    writeEditorLayoutPreferences(layoutPreferences);
  }, [layoutPreferences]);
  const [toolResultTracks, setToolResultTracks] = useState<ToolResultTrack[]>(
    () => initialResultWorkspaceRef.current?.toolResultTracks ?? [],
  );
  const [focusedResultTrackId, setFocusedResultTrackId] = useState<
    string | null
  >(null);
  const closeToolDialogs = useCallback(() => {
    setAnalysisOpen(false);
    setAnalysisToolsOpen(false);
    setDigestOpen(false);
    setEnzymeToolsOpen(false);
    setCloneOpen(false);
    setCalculatorsOpen(false);
    setPrimerToolsOpen(false);
    setFormatToolsOpen(false);
    setCompareToolsOpen(false);
    setDockedTool(null);
  }, []);
  const [sidePanelTab, setSidePanelTab] = useState<SidePanelTab>(
    () => sidePanelTabFromSearch(props.location?.search) ?? "analysis",
  );
  // Sequencing verification: the editor design is the reference. The dock Verify
  // tab runs the pure pipeline and hands us the alignment run + verdict; we
  // dispatch the run into OVE's alignment store and render the read-track panel.
  const [verifyArtifact, setVerifyArtifact] = useState<VerifyArtifact | null>(
    () => initialResultWorkspaceRef.current?.verifyArtifact ?? null,
  );
  const [verificationRecords, setVerificationRecords] = useState<
    VerificationRecordSummary[]
  >([]);
  const [savingVerification, setSavingVerification] = useState(false);
  const loadVerificationRecords = useCallback(async (sequenceId: string) => {
    if (!isTauri() || SPECIAL_IDS.has(sequenceId)) {
      setVerificationRecords([]);
      return;
    }
    try {
      setVerificationRecords(
        await libraryClient.listVerificationRecords(sequenceId),
      );
    } catch {
      setVerificationRecords([]);
    }
  }, []);
  const verifyArtifactRef = useRef(verifyArtifact);
  const toolResultTracksRef = useRef(toolResultTracks);
  useEffect(() => {
    verifyArtifactRef.current = verifyArtifact;
    toolResultTracksRef.current = toolResultTracks;
    const ownerId = resultWorkspaceOwnerIdRef.current;
    if (isResultWorkspaceCacheable(ownerId)) {
      documentResultWorkspaceCache.save(ownerId, {
        toolResultTracks,
        verifyArtifact,
      });
    }
  }, [toolResultTracks, verifyArtifact]);
  const verifyResult = verifyArtifact?.result ?? null;
  const activeLayoutWorkflow: EditorLayoutWorkflow = dockedTool
    ? "tool"
    : verifyResult
      ? "verify"
      : "editor";
  const activeLayoutMode = layoutPreferences.modes[
    activeLayoutWorkflow
  ] as EditorLayoutMode;
  const activeDockWidth = layoutPreferences.dockWidths[activeLayoutWorkflow];
  const updateActiveLayout = useCallback(
    (changes: { dockWidth?: number; mode?: EditorLayoutMode }) => {
      setLayoutPreferences((current) =>
        updateEditorLayoutPreference(current, {
          ...changes,
          workflow: activeLayoutWorkflow,
        }),
      );
    },
    [activeLayoutWorkflow],
  );
  const focusOvePanel = useCallback(
    (panelId: "circular" | "rail" | "sequence") => {
      try {
        const setActive = (
          oveActions as unknown as {
            setPanelAsActive: (
              payload: string,
              meta: { editorName: string },
            ) => unknown;
          }
        ).setPanelAsActive;
        store.dispatch(
          setActive(panelId, { editorName: EDITOR_NAME }) as never,
        );
      } catch {
        /* layout focus is non-critical; OVE remains usable without it */
      }
    },
    [],
  );
  const selectLayoutMode = useCallback(
    (mode: EditorLayoutMode) => {
      const preferredWidth =
        mode === "analysis" ? 520 : mode === "balanced" ? 360 : 320;
      updateActiveLayout({ dockWidth: preferredWidth, mode });
      if (mode === "map") {
        focusOvePanel(documentContext.circular ? "circular" : "rail");
      } else if (mode === "sequence") {
        focusOvePanel("sequence");
      }
    },
    [documentContext.circular, focusOvePanel, updateActiveLayout],
  );
  const resizeActiveDockBy = useCallback(
    (delta: number) =>
      updateActiveLayout({ dockWidth: activeDockWidth + delta }),
    [activeDockWidth, updateActiveLayout],
  );
  const beginDockResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (window.innerWidth <= 760) return;
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = activeDockWidth;
      const onMove = (moveEvent: PointerEvent) => {
        updateActiveLayout({
          dockWidth: startWidth + startX - moveEvent.clientX,
        });
      };
      const onEnd = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onEnd);
        window.document.body.classList.remove("ibf-is-resizing-dock");
      };
      window.document.body.classList.add("ibf-is-resizing-dock");
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd, { once: true });
    },
    [activeDockWidth, updateActiveLayout],
  );
  const verifyContextStatus = (
    verifyArtifact
      ? assessArtifactContext(verifyArtifact.context, documentContext).status
      : "current"
  ) as ArtifactContextStatus;
  const showAlignment = useCallback(
    (
      run: AlignmentRun,
      result: VerifyResult,
      source: {
        circular: boolean;
        inputFiles: VerificationInputFile[];
        sequence: string;
      },
    ) => {
      const sourceContext = createDocumentContext({
        circular: source.circular,
        documentId: id,
        sequence: source.sequence,
      }) as DocumentContext;
      const assessment = assessArtifactContext(
        sourceContext,
        readLiveDocumentContext(),
      );
      if (
        activeDocumentIdRef.current !== id ||
        sourceContext.sequenceLength !== result.evidence.referenceLength ||
        assessment.status !== "current"
      ) {
        window.toastr?.warning?.(langFormat("editor.context.resultBlocked"));
        return;
      }
      addAlignment(store, run);
      setVerifyArtifact({
        context: sourceContext,
        inputFiles: source.inputFiles,
        result,
        run,
        sequenceVersion:
          recordRef.current?.id === id ? recordRef.current.version : null,
      });
      const provenance = createToolRunProvenance({
        documentName: recordRef.current?.name ?? id,
        documentVersion: recordRef.current?.version,
        inputLength: sourceContext.sequenceLength,
        inputScope: "whole_sequence",
        parameters: {
          circular: sourceContext.circular,
          reads: result.evidence.totalReads,
        },
        toolId: "verify.sequencing",
      });
      const mapEvidence = sequencingToMapTracks(result, run) as {
        omittedVariantCount: number;
        tracks: Array<{
          color: string;
          end: number;
          group: string;
          id: string;
          kind: "coverage" | "variant";
          labelKey: string;
          labelParams: Record<string, number | string>;
          start: number;
        }>;
      };
      const tracks = mapEvidence.tracks.flatMap((descriptor) => {
        const track = createToolResultTrack({
          ...descriptor,
          circular: result.evidence.circular,
          context: sourceContext,
          label: langFormat(descriptor.labelKey, descriptor.labelParams),
          provenance,
          sequenceLength: result.evidence.referenceLength,
        }) as ToolResultTrack | null;
        return track ? [track] : [];
      });
      setToolResultTracks((current) => [
        ...current.filter((track) => track.group !== "sequencing"),
        ...tracks,
      ]);
      if (mapEvidence.omittedVariantCount > 0) {
        window.toastr?.warning?.(
          langFormat("verify.mapTrack.truncated", {
            count: mapEvidence.omittedVariantCount,
          }),
        );
      }
    },
    [id, readLiveDocumentContext],
  );
  const removeVerificationAlignment = useCallback(() => {
    try {
      const remove = (
        oveActions as unknown as {
          removeAlignmentFromRedux: (payload: { id: string }) => unknown;
        }
      ).removeAlignmentFromRedux;
      store.dispatch(remove({ id: VERIFY_ALIGNMENT_ID }) as never);
    } catch {
      /* alignment cleanup must not block document navigation */
    }
  }, []);
  const clearAlignment = useCallback(() => {
    setVerifyArtifact(null);
    setToolResultTracks((current) =>
      current.filter((track) => track.group !== "sequencing"),
    );
    removeVerificationAlignment();
  }, [removeVerificationAlignment]);
  useEffect(() => {
    if (!verifyArtifact) return;
    if (verifyContextStatus !== "current") {
      removeVerificationAlignment();
      return;
    }
    addAlignment(store, verifyArtifact.run);
  }, [removeVerificationAlignment, verifyArtifact, verifyContextStatus]);
  const openDigest = useCallback((initialEnzymes: string[] = []) => {
    setDigestInitialEnzymes(initialEnzymes);
    setDigestOpen(true);
  }, []);

  useEffect(() => {
    const requestedTab = sidePanelTabFromSearch(props.location?.search);
    const requestedTool = toolIdFromSearch(props.location?.search);
    if (requestedTab) {
      closeToolDialogs();
      setSidePanelTab(requestedTab);
      return;
    }
    if (requestedTool) {
      setSidePanelTab("analysis");
      return;
    }
    closeToolDialogs();
    setSidePanelTab("analysis");
  }, [closeToolDialogs, id, props.location?.search]);

  const selectSidePanelTab = useCallback(
    (tab: SidePanelTab) => {
      setSidePanelTab(tab);
      const params = new URLSearchParams(props.location?.search ?? "");
      params.delete("tool");
      if (tab === "analysis") {
        params.delete("panel");
      } else {
        params.set("panel", tab);
      }
      const nextSearch = params.toString();
      const currentSearch = props.location?.search?.replace(/^\?/, "") ?? "";
      if (nextSearch === currentSearch) return;
      props.history.replace(
        `/editor/${encodeURIComponent(id)}${nextSearch ? `?${nextSearch}` : ""}`,
      );
    },
    [id, props.history, props.location?.search],
  );

  const sequencingHandoffToken = sequencingHandoffTokenFromSearch(
    props.location?.search,
  );
  useEffect(() => {
    if (!sequencingHandoffToken || documentLoadingRef.current) return;
    const record = recordRef.current;
    if (!record || record.id !== id) return;

    const clearHandoffFromRoute = () => {
      const params = new URLSearchParams(props.location?.search ?? "");
      params.delete("sequencingHandoff");
      params.set("panel", "verify");
      props.history.replace(
        `/editor/${encodeURIComponent(id)}?${params.toString()}`,
      );
    };
    const handoff = peekSequencingEditorHandoff(sequencingHandoffToken, id);
    if (!handoff) {
      clearHandoffFromRoute();
      window.toastr?.error?.(langFormat("sequencingResults.openInEditorError"));
      return;
    }
    consumeSequencingEditorHandoff(sequencingHandoffToken, id);

    const contextMatches =
      record.version === handoff.sequenceVersion &&
      documentContext.checksum === handoff.referenceChecksum &&
      documentContext.circular === handoff.referenceCircular &&
      documentContext.sequenceLength ===
        handoff.result.evidence.referenceLength;
    if (!contextMatches) {
      clearHandoffFromRoute();
      window.toastr?.warning?.(
        langFormat("sequencingResults.openInEditorStale"),
      );
      return;
    }

    try {
      const run = sequencingToAlignmentTracks(
        handoff.result,
        handoff.referenceSequence,
        {
          id: VERIFY_ALIGNMENT_ID,
          name: langFormat("verify.panel.title"),
          alignmentType: langFormat("verify.panel.title"),
          referenceName: langFormat("verify.panel.referenceTrack"),
        },
      ) as AlignmentRun;
      showAlignment(run, handoff.result as VerifyResult, {
        circular: handoff.referenceCircular,
        inputFiles: handoff.inputFiles as VerificationInputFile[],
        sequence: handoff.referenceSequence,
      });
      closeToolDialogs();
      setSidePanelTab("verify");
      clearHandoffFromRoute();
      window.toastr?.success?.(
        langFormat("sequencingResults.openInEditorDone"),
      );
    } catch {
      clearHandoffFromRoute();
      window.toastr?.error?.(langFormat("sequencingResults.openInEditorError"));
    }
  }, [
    closeToolDialogs,
    documentContext.checksum,
    documentContext.circular,
    documentContext.sequenceLength,
    id,
    props.history,
    props.location?.search,
    sequencingHandoffToken,
    showAlignment,
  ]);

  const closeDockedTool = useCallback(() => {
    setDockedTool(null);
    const params = new URLSearchParams(props.location?.search ?? "");
    params.delete("tool");
    const nextSearch = params.toString();
    const currentSearch = props.location?.search?.replace(/^\?/, "") ?? "";
    if (nextSearch === currentSearch) return;
    props.history.replace(
      `/editor/${encodeURIComponent(id)}${nextSearch ? `?${nextSearch}` : ""}`,
    );
  }, [id, props.history, props.location?.search]);

  // Open OVE's native FindBar (mod+f) instead of a disconnected search dialog, so
  // "Find sequence or motif" reuses the editor's real find: live highlight-all,
  // match navigation, IUPAC/AA support, and matches drawn on the map. Seeds the
  // query from the current selection when there is one. Wrapped defensively — a
  // find failure must never break the editor.
  const openNativeFind = useCallback(() => {
    try {
      const ve = (store.getState() as EditorStateSlice).VectorEditor?.[
        EDITOR_NAME
      ] as
        | {
            findTool?: { isOpen?: boolean };
            selectionLayer?: { start?: number; end?: number };
            sequenceData?: { sequence?: string };
          }
        | undefined;
      const acts = oveActions as unknown as {
        toggleFindTool: (p: undefined, m: { editorName: string }) => unknown;
        updateSearchText: (p: string, m: { editorName: string }) => unknown;
      };
      if (!ve?.findTool?.isOpen) {
        store.dispatch(
          acts.toggleFindTool(undefined, { editorName: EDITOR_NAME }) as never,
        );
      }
      const { start = -1, end = -1 } = ve?.selectionLayer ?? {};
      const sequence = ve?.sequenceData?.sequence ?? "";
      if (start >= 0 && end >= start && end < sequence.length) {
        store.dispatch(
          acts.updateSearchText(sequence.slice(start, end + 1), {
            editorName: EDITOR_NAME,
          }) as never,
        );
      }
      window.setTimeout(() => {
        const input = document.querySelector(
          "textarea.tg-find-tool-input, .tg-find-tool-input input",
        ) as HTMLTextAreaElement | HTMLInputElement | null;
        input?.focus();
        input?.select?.();
      }, 0);
    } catch {
      /* non-critical — native find is a convenience surface */
    }
  }, []);
  // "Translate DNA" → show amino acids under the DNA on the map (SnapGene-style)
  // by toggling OVE's native whole-sequence translation layer, instead of a
  // disconnected 6-frame table. It's a reversible toggle (click again to hide),
  // which matters because the View menu that would otherwise hide it is slimmed
  // out. When turning it ON with a region selected, also add a persistent
  // User-Created translation for that region so the selection reads like a
  // SnapGene "translate this feature". Defensive: a failure never breaks the
  // editor and simply leaves the tool a no-op.
  const toggleMapTranslation = useCallback(() => {
    try {
      const ve = (store.getState() as EditorStateSlice).VectorEditor?.[
        EDITOR_NAME
      ] as
        | {
            annotationVisibility?: { translations?: boolean };
            selectionLayer?: { start?: number; end?: number };
            sequenceData?: { isProtein?: boolean };
          }
        | undefined;
      const acts = oveActions as unknown as {
        annotationVisibilityHide: (
          p: string,
          m: { editorName: string },
        ) => unknown;
        annotationVisibilityShow: (
          p: string,
          m: { editorName: string },
        ) => unknown;
        _upsertTranslation: (
          p: { start: number; end: number; forward: boolean },
          m: { editorName: string },
        ) => unknown;
      };
      const currentlyOn = ve?.annotationVisibility?.translations === true;
      if (currentlyOn) {
        store.dispatch(
          acts.annotationVisibilityHide("translations", {
            editorName: EDITOR_NAME,
          }) as never,
        );
        return;
      }
      const { start = -1, end = -1 } = ve?.selectionLayer ?? {};
      if (!ve?.sequenceData?.isProtein && start >= 0 && end >= start) {
        store.dispatch(
          acts._upsertTranslation(
            { start, end, forward: true },
            { editorName: EDITOR_NAME },
          ) as never,
        );
      }
      store.dispatch(
        acts.annotationVisibilityShow("translations", {
          editorName: EDITOR_NAME,
        }) as never,
      );
    } catch {
      /* non-critical — on-map translation is a convenience surface */
    }
  }, []);
  // "GC content and skew" → draw the GC skew ring on the circular map instead of
  // a disconnected plot. The GC-content ring is on by default, so this tool's
  // on-map contribution is the skew overlay; reversible toggle (click to hide),
  // and it re-shows the GC-content ring if it was hidden. Defensive no-op on
  // failure.
  const toggleGcSkewOnMap = useCallback(() => {
    try {
      const ve = (store.getState() as EditorStateSlice).VectorEditor?.[
        EDITOR_NAME
      ] as { annotationVisibility?: { gcContent?: boolean } } | undefined;
      const acts = oveActions as unknown as {
        annotationVisibilityToggle: (
          p: string,
          m: { editorName: string },
        ) => unknown;
        annotationVisibilityShow: (
          p: string,
          m: { editorName: string },
        ) => unknown;
      };
      if (ve?.annotationVisibility?.gcContent !== true) {
        store.dispatch(
          acts.annotationVisibilityShow("gcContent", {
            editorName: EDITOR_NAME,
          }) as never,
        );
      }
      store.dispatch(
        acts.annotationVisibilityToggle("gcSkew", {
          editorName: EDITOR_NAME,
        }) as never,
      );
    } catch {
      /* non-critical — GC ring is a convenience surface */
    }
  }, []);
  // Primer tools → draw designed primers on the map as SnapGene-style primer
  // arrows (OVE `upsertPrimer` into sequenceData.primers, which the circular and
  // linear views render and autosave persists). Fast path: when the tool's
  // template still equals the live sequence, use the engine coordinates directly
  // (half-open → OVE inclusive), which is exact for every primer type including
  // mutagenesis mismatch primers. Fallback: relocate each primer by exact
  // forward-strand footprint match (design/simulate/sequencing bind exact
  // sequence) so an edited template still lands primers correctly; unmatched
  // primers are skipped and reported. Defensive: a failure never breaks the
  // editor.
  const addPrimersToMap = useCallback(
    (primers: MapPrimerInput[], template: string) => {
      try {
        const ve = (store.getState() as EditorStateSlice).VectorEditor?.[
          EDITOR_NAME
        ] as
          | { sequenceData?: { circular?: boolean; sequence?: string } }
          | undefined;
        const liveSeq = normalizeSeq(ve?.sequenceData?.sequence ?? "");
        const length = liveSeq.length;
        if (!length || !primers.length) return;
        const circular = Boolean(ve?.sequenceData?.circular);
        const templateMatches = normalizeSeq(template) === liveSeq;
        const acts = oveActions as unknown as {
          upsertPrimer: (
            p: Record<string, unknown>,
            m: { editorName: string },
          ) => unknown;
          annotationVisibilityShow: (
            p: string,
            m: { editorName: string },
          ) => unknown;
        };
        let added = 0;
        for (const primer of primers) {
          let start: number;
          let end: number;
          if (templateMatches) {
            start = modIndex(primer.start, length);
            end = modIndex(primer.end - 1, length);
          } else {
            const footprint = primer.forward
              ? normalizeSeq(primer.oligo)
              : reverseComplement(primer.oligo);
            const located = locateFootprint(
              liveSeq,
              footprint,
              primer.start,
              circular,
            );
            if (!located) continue;
            start = located.start;
            end = located.end;
          }
          store.dispatch(
            acts.upsertPrimer(
              {
                id: `clonebench-primer-${primer.forward ? "f" : "r"}-${start}-${end}`,
                name: primer.name,
                start,
                end,
                forward: primer.forward,
                type: "primer_bind",
                bases: primer.oligo,
                notes: {},
              },
              { editorName: EDITOR_NAME },
            ) as never,
          );
          added += 1;
        }
        store.dispatch(
          acts.annotationVisibilityShow("primers", {
            editorName: EDITOR_NAME,
          }) as never,
        );
        if (added > 0) {
          window.toastr?.success?.(
            langFormat("primerTools.addedToMap", { count: String(added) }),
          );
        } else {
          window.toastr?.warning?.(langFormat("primerTools.notOnSequence"));
        }
      } catch {
        /* non-critical — on-map primers are a convenience surface */
      }
    },
    [],
  );
  // Tools menu → existing surfaces. A navigator only: it opens a panel/dialog and
  // never runs an engine. Tools whose section has no surface yet are not
  // launchable (see EDITOR_LAUNCHABLE_TOOL_IDS).
  const launchTool = useCallback(
    (tool: ToolEntry) => {
      setToolsOpen(false);
      // A route change can launch another tool without remounting this editor.
      // Close the previous modal surface first so dialogs never stack and trap
      // the user behind multiple overlays.
      closeToolDialogs();
      if (tool.status !== "ready") return;
      // Sequence/motif search is served by OVE's native FindBar, not the
      // standalone analysis dialog — keeps a single, map-bound search surface.
      if (tool.id === "analyze.sequence-search") {
        openNativeFind();
        return;
      }
      // Translate DNA: toggle amino acids on the map (SnapGene-style) rather
      // than opening a disconnected 6-frame table.
      if (tool.id === "analyze.translate-frames") {
        toggleMapTranslation();
        return;
      }
      // GC content and skew: toggle the GC skew ring on the circular map.
      if (tool.id === "analyze.gc-track") {
        toggleGcSkewOnMap();
        return;
      }
      // Auto-annotate opens OVE's native annotate dialog (pre-loaded with our
      // curated common-features list via getCustomAutoAnnotateList) so matches
      // are written onto the map as real, undoable features — not tabulated in a
      // dead-end dialog. Reuses the editor's own annotate surface.
      if (tool.id === "analyze.common-feature-annotation") {
        autoAnnotateFeatures();
        return;
      }
      const target = getEditorToolTarget(tool.id);
      if (!target) return;
      if (target.kind === "panel") {
        selectSidePanelTab(target.panel as SidePanelTab);
        return;
      }
      if (tool.id === "enzymes.digest-map") {
        openDigest();
        return;
      }
      if (
        target.usesCurrentSequence &&
        ["analysis", "clone", "compare", "enzymes", "primers"].includes(
          target.surface,
        )
      ) {
        if (target.surface === "analysis") setAnalysisTool(tool.id);
        if (target.surface === "clone") setCloneTool(tool.id);
        if (target.surface === "compare") setCompareTool(tool.id);
        if (target.surface === "enzymes") setEnzymeTool(tool.id);
        if (target.surface === "primers") setPrimerTool(tool.id);
        setDockedTool(tool);
        return;
      }
      switch (target.surface) {
        case "analysis":
          setAnalysisTool(tool.id);
          setAnalysisToolsOpen(true);
          break;
        case "enzymes":
          setEnzymeTool(tool.id);
          setEnzymeToolsOpen(true);
          break;
        case "clone":
          setCloneTool(tool.id);
          setCloneOpen(true);
          break;
        case "primers":
          setPrimerTool(tool.id);
          setPrimerToolsOpen(true);
          break;
        case "format":
          setFormatTool(tool.id);
          setFormatToolsOpen(true);
          break;
        case "compare":
          setCompareTool(tool.id);
          setCompareToolsOpen(true);
          break;
        case "calculators":
          setCalculatorTool(tool.id);
          setCalculatorsOpen(true);
          break;
        default:
          break;
      }
    },
    [
      closeToolDialogs,
      openDigest,
      selectSidePanelTab,
      openNativeFind,
      toggleMapTranslation,
      toggleGcSkewOnMap,
    ],
  );
  const isToolLaunchable = useCallback(
    (tool: ToolEntry) =>
      tool.status === "ready" && EDITOR_LAUNCHABLE_TOOL_IDS.has(tool.id),
    [],
  );

  useEffect(() => {
    const toolId = toolIdFromSearch(props.location?.search);
    if (!toolId) return;
    const tool = findTool(toolId);
    if (tool && isToolLaunchable(tool)) launchTool(tool);
  }, [props.location?.search, isToolLaunchable, launchTool]);
  const launchToolById = useCallback(
    (toolId: string) => {
      const tool = findTool(toolId);
      if (tool && isToolLaunchable(tool)) launchTool(tool);
    },
    [isToolLaunchable, launchTool],
  );

  // Build the menu-bar Tools menu from the deterministic catalog (the SnapGene-
  // familiar home): one submenu per section with its ready tools, bilingual
  // names. Map-linked tools are labeled consistently with /tools and the
  // searchable launcher. OVE-native Tools items are kept below a divider;
  // "Browse all tools…" opens the searchable launcher.
  const menuFilter = useCallback(
    (menu: OveMenuItem[]): OveMenuItem[] => {
      const toolMenuItem = (tool: ToolEntry): OveMenuItem => {
        const text = toolLabel(tool);
        if (isToolLaunchable(tool)) {
          return {
            text,
            onClick: () => launchTool(tool),
          };
        }
        return {
          text,
          disabled: langFormat(
            tool.status === "ready"
              ? "tools.soon.tooltip"
              : "tools.planned.tooltip",
          ),
        };
      };
      const sections: OveMenuItem[] = listToolSections()
        .filter((section) => section.tools.length > 0)
        .map((section) => ({
          text: langFormat(`tools.section.${section.id}`),
          submenu: section.tools.map(toolMenuItem),
        }));
      const browseAll: OveMenuItem = {
        text: langFormat("tools.browse"),
        icon: "applications",
        title: langFormat("tools.menu.browseAll"),
        onClick: () => setToolsOpen(true),
      };
      const buildToolsMenu = (
        top?: Extract<OveMenuItem, { submenu?: OveMenuItem[] }>,
      ): OveMenuItem => ({
        ...(top ?? {}),
        text: top?.text ?? langFormat("tools.title"),
        cmd: "toolsCmd",
        submenu: [
          ...sections,
          ...(top?.submenu?.length ? ["--", ...top.submenu] : []),
          "--",
          browseAll,
        ],
      });
      let foundToolsMenu = false;
      const next = menu.map((top) => {
        if (top && typeof top === "object" && top.cmd === "toolsCmd") {
          foundToolsMenu = true;
          return buildToolsMenu(top);
        }
        if (
          top &&
          typeof top === "object" &&
          top.text === langFormat("10006")
        ) {
          return {
            ...top,
            submenu: top.submenu?.map((item) =>
              item === "about"
                ? {
                    text: langFormat("about.menu"),
                    icon: "info-sign",
                    onClick: () => setAboutOpen(true),
                  }
                : item,
            ),
          };
        }
        return top;
      });
      if (!foundToolsMenu) {
        const helpIndex = next.findIndex(
          (top) =>
            top && typeof top === "object" && top.text === langFormat("10006"),
        );
        const insertAt = helpIndex >= 0 ? helpIndex : next.length;
        next.splice(insertAt, 0, buildToolsMenu());
      }
      return next;
    },
    [launchTool, isToolLaunchable],
  );
  // Select a range on the OVE map (panel "jump to feature / enzyme"). Dispatches
  // the same selectionLayerUpdate action OVE uses internally — meta carries the
  // editor name. Wrapped defensively so a bad range can never break the editor.
  const onSelectRange = useCallback(
    (start: number, end: number, options?: EditorSelectionLayerOptions) => {
      if (!Number.isFinite(start) || !Number.isFinite(end)) return;
      try {
        const update = (
          oveActions as unknown as {
            selectionLayerUpdate: (
              payload: {
                start: number;
                end: number;
              } & EditorSelectionLayerOptions,
              meta: { editorName: string },
            ) => unknown;
          }
        ).selectionLayerUpdate;
        store.dispatch(
          update(
            { start, end, ...(options ?? {}) },
            {
              editorName: EDITOR_NAME,
            },
          ) as never,
        );
      } catch {
        /* ignore — selection is a non-critical convenience */
      }
    },
    [],
  );
  const onClearSelection = useCallback(() => {
    try {
      const clear = (
        oveActions as unknown as {
          selectionLayerClear: (
            payload: undefined,
            meta: { editorName: string },
          ) => unknown;
        }
      ).selectionLayerClear;
      store.dispatch(clear(undefined, { editorName: EDITOR_NAME }) as never);
    } catch {
      /* ignore — selection is a non-critical convenience */
    }
  }, []);
  const [saveConflict, setSaveConflict] = useState<SaveConflictState>(null);
  const [conflictBusy, setConflictBusy] = useState<ConflictAction>(null);
  const [mapExportDpi, setMapExportDpi] = useState(300);
  const [mapExportView, setMapExportView] = useState<MapExportView>("circular");
  const [mapExportBusy, setMapExportBusy] = useState<MapExportFormat | null>(
    null,
  );
  const [mapExportRequest, setMapExportRequest] =
    useState<MapExportRequest | null>(null);
  // Current on-screen circular-map rotation, mirrored up from OVE so map
  // exports match the orientation the user is looking at.
  const [mapRotation, setMapRotation] = useState(0);
  const mapExportHostRef = useRef<HTMLDivElement | null>(null);
  const recordRef = useRef<SequenceRecord | null>(null);
  // Set by createRecord just before its self-induced history.replace, so the
  // re-run [id] effect skips the redundant reload that would otherwise clobber
  // edits typed during the create round-trip.
  const selfCreatedIdRef = useRef<string | null>(null);
  // A first save turns the current /editor/new tab into the saved record tab.
  // Save As intentionally leaves this unset so the source tab stays open.
  const selfCreatedTabIdRef = useRef<string | null>(null);
  const saveBlockedRef = useRef(false);
  const autosaveTimerRef = useRef<number | null>(null);
  const autosavePendingSeqRef = useRef<OveSequenceData | null>(null);
  const autosaveGenerationRef = useRef(0);
  const conflictActiveRef = useRef(false);
  const autosaveWarningShownRef = useRef(false);
  const lastAutosaveTrackingIdRef = useRef<unknown>(null);
  const lastAutosaveContentRef = useRef<string | null>(null);
  const persistRef = useRef<SaveFn | null>(null);
  const routeGenerationRef = useRef(0);
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const suppressAutosaveRef = useRef(false);
  const readEditorSummary = useCallback((): EditorSummary => {
    const state = store.getState() as EditorStateSlice;
    const sequenceData = state.VectorEditor?.[EDITOR_NAME]?.sequenceData;
    const sequence =
      sequenceData?.sequence ?? recordRef.current?.sequence ?? "";
    const rawConstruction = sequenceData?.clonebenchConstruction;
    const construction =
      rawConstruction && typeof rawConstruction === "object"
        ? (rawConstruction as Record<string, unknown>)
        : null;
    return {
      circular: Boolean(sequenceData?.circular ?? recordRef.current?.circular),
      construction: construction
        ? {
            assumptions: Array.isArray(construction.assumptions)
              ? construction.assumptions.map(String)
              : [],
            enzymes: Array.isArray(construction.enzymes)
              ? construction.enzymes.map(String)
              : [],
            method: String(construction.method ?? ""),
            primers: Array.isArray(construction.primers)
              ? (construction.primers as Array<{ name?: string }>)
              : [],
            sources: Array.isArray(construction.sources)
              ? (construction.sources as ConstructionSourceSummary[])
              : [],
            steps: Array.isArray(construction.steps)
              ? (construction.steps as Array<Record<string, unknown>>)
              : [],
          }
        : null,
      length: sequence.length,
      name:
        sequenceData?.name ||
        recordRef.current?.name ||
        langFormat("editor.untitled"),
    };
  }, []);
  const [editorSummary, setEditorSummary] = useState(readEditorSummary);
  const readCurrentSequence = useCallback(() => {
    const state = store.getState() as EditorStateSlice;
    return (
      state.VectorEditor?.[EDITOR_NAME]?.sequenceData?.sequence ??
      recordRef.current?.sequence ??
      ""
    );
  }, []);
  const readCurrentFeatures = useCallback(() => {
    const state = store.getState() as EditorStateSlice;
    const features = state.VectorEditor?.[EDITOR_NAME]?.sequenceData?.features;
    if (Array.isArray(features)) return features;
    if (features && typeof features === "object") {
      return Object.values(features as Record<string, unknown>);
    }
    return [];
  }, []);
  // Current map selection as a 0-based inclusive range, or null when nothing is
  // selected. Lets tools (e.g. primer design) target the region the user
  // highlighted on the map — the SnapGene "design primers around this feature"
  // flow — instead of always defaulting to an arbitrary interval.
  const readCurrentSelection = useCallback((): {
    start: number;
    end: number;
    id?: unknown;
    name?: string;
    strand?: number;
    type?: string;
  } | null => {
    const sel = (store.getState() as EditorStateSlice).VectorEditor?.[
      EDITOR_NAME
    ] as
      | {
          selectionLayer?: {
            end?: number;
            id?: unknown;
            name?: string;
            start?: number;
            strand?: number;
            type?: string;
          };
        }
      | undefined;
    const layer = sel?.selectionLayer;
    const start = layer?.start ?? -1;
    const end = layer?.end ?? -1;
    if (start < 0 || end < 0) return null;
    return {
      end,
      id: layer?.id,
      name: layer?.name,
      start,
      strand: layer?.strand,
      type: layer?.type,
    };
  }, []);
  const [editorSelection, setEditorSelection] = useState(readCurrentSelection);
  useEffect(() => {
    const updateSelection = () => {
      const next = readCurrentSelection();
      setEditorSelection((current) =>
        current?.start === next?.start &&
        current?.end === next?.end &&
        current?.id === next?.id &&
        current?.name === next?.name &&
        current?.strand === next?.strand &&
        current?.type === next?.type
          ? current
          : next,
      );
    };
    updateSelection();
    return store.subscribe(updateSelection);
  }, [readCurrentSelection]);
  const toolInputContext = useMemo(() => {
    const sequence = readCurrentSequence();
    const selected = editorSelection
      ? extractSelectionSequence(sequence, {
          circular: editorSummary.circular,
          end: editorSelection.end,
          start: editorSelection.start,
        })
      : null;
    const feature = editorSelection
      ? resolveSelectedFeature(readCurrentFeatures(), editorSelection)
      : null;
    const extractedFeature = feature
      ? extractFeatureSequence(sequence, feature, {
          circular: editorSummary.circular,
        })
      : null;
    return {
      document: {
        checksum: documentContext.checksum,
        circular: editorSummary.circular,
        id,
        length: editorSummary.length,
        name: editorSummary.name,
        version: recordRef.current?.version,
      },
      feature:
        extractedFeature?.ok === true
          ? {
              codonStart: extractedFeature.codonStart,
              crossesOrigin: extractedFeature.crossesOrigin,
              end: extractedFeature.end,
              id: String(extractedFeature.id ?? "").trim() || undefined,
              length: extractedFeature.length,
              name: extractedFeature.name,
              sequence: extractedFeature.sequence,
              start: extractedFeature.start,
              strand: extractedFeature.strand,
              type: extractedFeature.type,
            }
          : null,
      selection:
        selected?.ok === true
          ? {
              crossesOrigin: selected.crossesOrigin,
              end: selected.end,
              length: selected.length,
              sequence: selected.sequence,
              start: selected.start,
            }
          : null,
    };
  }, [
    documentContext.checksum,
    editorSelection,
    editorSummary.circular,
    editorSummary.length,
    editorSummary.name,
    id,
    readCurrentFeatures,
    readCurrentSequence,
  ]);

  useEffect(() => {
    const updateSummary = () => setEditorSummary(readEditorSummary());
    updateSummary();
    return store.subscribe(updateSummary);
  }, [readEditorSummary]);

  const clearAutosaveTimer = () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  };

  const cancelPendingAutosave = () => {
    clearAutosaveTimer();
    autosavePendingSeqRef.current = null;
    autosaveGenerationRef.current += 1;
  };

  const isCurrentRoute = (routeGeneration: number) =>
    routeGeneration === routeGenerationRef.current;

  const applyEditorUpdate = (values: {
    readOnly: boolean;
    sequenceData: OveSequenceData;
  }) => {
    documentReadOnlyRef.current = values.readOnly;
    setDocumentReadOnly(values.readOnly);
    suppressAutosaveRef.current = true;
    try {
      updateEditor(store, EDITOR_NAME, values);
      lastAutosaveContentRef.current = sequenceContentFingerprint(
        ((store.getState() as EditorStateSlice).VectorEditor?.[EDITOR_NAME]
          ?.sequenceData ?? values.sequenceData) as OveSequenceData,
      );
      // Default every loaded sequence to CDS-only translation. OVE ships with the
      // whole-sequence `translations` layer ON, which paints amino acids across
      // every base — including non-coding backbone — which is noisy and
      // misleading. Hiding that layer (cdsFeatureTranslations stays ON) shows
      // translation only on CDS features. Non-critical, so a failure here must
      // never break loading; the user can re-enable it from the View menu.
      try {
        const hideTranslations = (
          oveActions as unknown as {
            annotationVisibilityHide: (
              payload: string,
              meta: { editorName: string },
            ) => unknown;
          }
        ).annotationVisibilityHide;
        store.dispatch(
          hideTranslations("translations", {
            editorName: EDITOR_NAME,
          }) as never,
        );
      } catch {
        /* non-critical view default */
      }
    } finally {
      suppressAutosaveRef.current = false;
      documentLoadingRef.current = false;
    }
  };

  const closeSaveConflict = () => {
    conflictActiveRef.current = false;
    setSaveConflict(null);
    setConflictBusy(null);
    setDocumentDirty(false);
  };

  const openSaveConflict = (seq: OveSequenceData, message: string) => {
    cancelPendingAutosave();
    conflictActiveRef.current = true;
    setSaveConflict({ message, seq });
    setConflictBusy(null);
  };

  useEffect(() => {
    let cancelled = false;
    documentLoadingRef.current = true;
    routeGenerationRef.current += 1;
    const routeGeneration = routeGenerationRef.current;
    cancelPendingAutosave();
    conflictActiveRef.current = false;
    setSaveConflict(null);
    setConflictBusy(null);
    setDocumentDirty(Boolean(draftToken));
    setVerificationRecords([]);
    lastAutosaveTrackingIdRef.current = null;
    lastAutosaveContentRef.current = null;
    // Preserve the record across a self-induced route change from createRecord
    // (the editor already holds this record's live content). A genuine
    // navigation to a different id clears it and reloads below.
    const isSelfCreated = selfCreatedIdRef.current === id;
    selfCreatedIdRef.current = null;
    const selfCreatedTabId = isSelfCreated ? selfCreatedTabIdRef.current : null;
    selfCreatedTabIdRef.current = null;
    if (selfCreatedTabId && selfCreatedTabId !== documentTabId) {
      setOpenDocumentTabs(
        openDocumentTabWorkspace.rekey(selfCreatedTabId, {
          dirty: false,
          id: documentTabId,
          path: documentTabPath,
        }) as OpenDocumentTab[],
      );
    }
    const previousWorkspaceId = resultWorkspaceOwnerIdRef.current;
    resultWorkspaceOwnerIdRef.current = id;
    const restoredWorkspace =
      !isSelfCreated && isResultWorkspaceCacheable(id)
        ? (documentResultWorkspaceCache.load(
            id,
          ) as DocumentResultWorkspace | null)
        : null;
    if (isSelfCreated && previousWorkspaceId !== id) {
      documentResultWorkspaceCache.remove(previousWorkspaceId);
    }
    const existingRecord = recordRef.current;
    recordRef.current =
      isSelfCreated && existingRecord?.id === id ? existingRecord : null;
    saveBlockedRef.current = false;
    autosaveWarningShownRef.current = false;
    if (!isSelfCreated) {
      setVerifyArtifact(restoredWorkspace?.verifyArtifact ?? null);
      setToolResultTracks(restoredWorkspace?.toolResultTracks ?? []);
      setFocusedResultTrackId(null);
      removeVerificationAlignment();
      onClearSelection();
      setMapRotation(0);
      setMapExportRequest(null);
    } else {
      setVerifyArtifact((current) =>
        current
          ? {
              ...current,
              context: rebindDocumentContext(
                current.context,
                id,
              ) as DocumentContext,
            }
          : null,
      );
      setToolResultTracks((current) =>
        current.map((track) => ({
          ...track,
          context: rebindDocumentContext(track.context, id) as DocumentContext,
        })),
      );
    }

    const load = async () => {
      // Self-induced route change from createRecord: skip the reload that would
      // overwrite edits typed during the create round-trip.
      if (isSelfCreated && recordRef.current?.id === id) {
        documentLoadingRef.current = false;
        return;
      }
      const draft = id === "new" ? readEditorDraft(draftToken) : null;
      if (draft) {
        recordRef.current = null;
        setToolResultTracks(draft.toolResultTracks);
        applyEditorUpdate({
          readOnly: false,
          sequenceData: draft.sequenceData,
        });
        return;
      }
      if (isTauri() && !SPECIAL_IDS.has(id)) {
        try {
          const rec = await libraryClient.get(id);
          const sequenceData = parseStoredSequenceData(rec);
          if (cancelled || !isCurrentRoute(routeGeneration)) return;
          recordRef.current = rec;
          void loadVerificationRecords(rec.id);
          applyEditorUpdate({
            readOnly: false,
            sequenceData,
          });
          return;
        } catch (e) {
          if (cancelled || !isCurrentRoute(routeGeneration)) return;
          saveBlockedRef.current = true;
          applyEditorUpdate({
            readOnly: true,
            sequenceData: emptySequence(),
          });
          window.toastr?.error?.(
            `${langFormat("editor.loadFailed")}: ${errText(e)}`,
          );
          return;
        }
      }
      if (cancelled || !isCurrentRoute(routeGeneration)) return;
      const demoSequenceData = !isTauri() ? demoSequenceDataForId(id) : null;
      applyEditorUpdate({
        readOnly: demoSequenceData !== null,
        sequenceData:
          demoSequenceData ??
          (id === "example" ? exampleSequenceData : emptySequence()),
      });
    };

    void load();
    return () => {
      if (isResultWorkspaceCacheable(id)) {
        documentResultWorkspaceCache.save(id, {
          toolResultTracks: toolResultTracksRef.current,
          verifyArtifact: verifyArtifactRef.current,
        });
      }
      cancelled = true;
      documentLoadingRef.current = true;
      routeGenerationRef.current += 1;
      cancelPendingAutosave();
    };
  }, [
    draftToken,
    documentTabId,
    documentTabPath,
    id,
    loadVerificationRecords,
    onClearSelection,
    removeVerificationAlignment,
  ]);

  const createRecord = async (
    seq: OveSequenceData,
    sourcePath?: string | null,
    routeGeneration = routeGenerationRef.current,
    replaceDocumentTab = false,
  ) => {
    const sequenceDataJson = JSON.stringify(seq);
    const name = seq.name || sourcePath || langFormat("editor.untitled");
    const sequence = seq.sequence ?? "";
    const circular = Boolean(seq.circular);
    const created = await libraryClient.create({
      name,
      circular,
      sequence,
      sequenceDataJson,
      sourcePath,
    });
    if (isCurrentRoute(routeGeneration)) {
      recordRef.current = created;
      // The editor already holds this record's live content; tell the re-run
      // [id] effect not to reload-and-clobber it.
      selfCreatedIdRef.current = created.id;
      selfCreatedTabIdRef.current = replaceDocumentTab ? documentTabId : null;
      props.history.replace(`/editor/${created.id}`);
    }
    return created;
  };

  const persistNow = async (job: PersistJob): Promise<boolean> => {
    const { autosaveGeneration, mode, onSuccess, routeGeneration, seq } = job;
    const isAutosave = mode === "autosave";
    if (!isCurrentRoute(routeGeneration)) return false;
    if (
      isAutosave &&
      autosaveGeneration !== undefined &&
      autosaveGeneration !== autosaveGenerationRef.current
    ) {
      return false;
    }
    if (isAutosave && id === "new" && draftToken) {
      const role = readEditorDraft(draftToken)?.role;
      const updated = updateEditorDraft(
        draftToken,
        seq,
        toolResultTracksRef.current,
        role,
      );
      // A session draft is protected during tab switches but is still not a
      // saved library document, so its tab intentionally keeps the dirty mark.
      return updated;
    }
    if (saveBlockedRef.current) {
      if (!isAutosave) {
        window.toastr?.error?.(langFormat("editor.saveBlocked"));
      }
      return false;
    }

    try {
      const sequenceDataJson = JSON.stringify(seq);
      const name = seq.name || langFormat("editor.untitled");
      const sequence = seq.sequence ?? "";
      const circular = Boolean(seq.circular);
      const currentRecord = recordRef.current;
      if (currentRecord && mode !== "save_as") {
        const updated = await libraryClient.update(
          currentRecord.id,
          {
            name,
            circular,
            sequence,
            sequenceDataJson,
            reason: isAutosave ? "autosave" : "save",
            recordVersion: !isAutosave,
          },
          currentRecord.version,
        );
        if (
          !isCurrentRoute(routeGeneration) ||
          recordRef.current?.id !== currentRecord.id
        ) {
          return false;
        }
        recordRef.current = updated;
      } else if (isAutosave) {
        return false;
      } else if (isTauri()) {
        const created = await createRecord(
          seq,
          undefined,
          routeGeneration,
          mode !== "save_as",
        );
        if (
          !isCurrentRoute(routeGeneration) ||
          recordRef.current?.id !== created.id
        ) {
          return false;
        }
      } else {
        if (!isAutosave) {
          window.toastr?.info?.(langFormat("library.comingSoon"));
        }
        onSuccess?.();
        return !isAutosave;
      }
      if (!isCurrentRoute(routeGeneration)) return false;
      autosaveWarningShownRef.current = false;
      setDocumentDirty(false);
      if (!isAutosave) {
        window.toastr?.success?.(langFormat("editor.saved"));
      }
      onSuccess?.();
      return true;
    } catch (e) {
      if (!isCurrentRoute(routeGeneration)) return false;
      if (!isAutosave && isConflictError(e)) {
        openSaveConflict(seq, errText(e));
        return false;
      }
      if (isAutosave) {
        // A stale optimistic version would make every future autosave conflict
        // and silently drop. Refresh recordRef from the DB so the next autosave
        // uses the current version (last-write-wins for this single-user
        // session); explicit saves still surface a conflict dialog.
        if (isConflictError(e)) {
          const stale = recordRef.current;
          if (stale) {
            try {
              const latest = await libraryClient.get(stale.id);
              if (
                isCurrentRoute(routeGeneration) &&
                recordRef.current?.id === stale.id
              ) {
                recordRef.current = latest;
              }
            } catch {
              // best-effort refresh; the warning below still surfaces the failure
            }
          }
        }
        if (!autosaveWarningShownRef.current) {
          window.toastr?.warning?.(
            `${langFormat("editor.autosaveFailed")}: ${errText(e)}`,
          );
          autosaveWarningShownRef.current = true;
        }
      } else {
        window.toastr?.error?.(
          `${langFormat("editor.saveFailed")}: ${errText(e)}`,
        );
      }
      return false;
    }
  };

  const enqueuePersist = (
    seq: OveSequenceData,
    onSuccess?: () => void,
    mode: SaveMode = "save",
  ): Promise<boolean> => {
    if (mode !== "autosave") {
      cancelPendingAutosave();
    }

    const job: PersistJob = {
      autosaveGeneration:
        mode === "autosave" ? autosaveGenerationRef.current : undefined,
      mode,
      onSuccess,
      routeGeneration: routeGenerationRef.current,
      seq,
    };
    const queued = saveQueueRef.current.then(() => persistNow(job));
    saveQueueRef.current = queued.catch(() => undefined);
    return queued;
  };

  const waitForQueuedSaves = async () => {
    cancelPendingAutosave();
    const routeGeneration = routeGenerationRef.current;
    await saveQueueRef.current;
    return isCurrentRoute(routeGeneration);
  };

  const beginMapExport = (format: MapExportFormat) => {
    const editorState = (store.getState() as EditorStateSlice).VectorEditor?.[
      EDITOR_NAME
    ];
    const sequenceData = editorState?.sequenceData;
    if (!sequenceData) {
      window.toastr?.error?.(langFormat("editor.export.noMap"));
      return;
    }
    const dpi = normalizeExportDpi(mapExportDpi);
    setMapExportDpi(dpi);
    setMapExportBusy(format);
    setMapExportRequest({
      annotationLabelVisibility: editorState?.annotationLabelVisibility,
      annotationVisibility: editorState?.annotationVisibility,
      dpi,
      format,
      rotationRadians: mapRotation,
      sequenceData,
      view: mapExportView,
    });
  };

  useEffect(() => {
    if (!mapExportRequest) return;
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      void (async () => {
        try {
          let exportedPath: string | null = null;
          if (mapExportRequest.view === "circular") {
            const svgElement =
              mapExportHostRef.current?.querySelector<SVGSVGElement>(
                ".circularViewSvg",
              );
            if (!svgElement) {
              throw new Error(langFormat("editor.export.noMap"));
            }
            exportedPath = await exportCircularMap({
              dpi: mapExportRequest.dpi,
              format: mapExportRequest.format,
              sequenceData: mapExportRequest.sequenceData,
              svgElement,
            });
          } else {
            const element =
              mapExportHostRef.current?.querySelector<HTMLElement>(
                ".veLinearView",
              );
            if (!element) {
              throw new Error(langFormat("editor.export.noMap"));
            }
            exportedPath = await exportLinearMap({
              dpi: mapExportRequest.dpi,
              element,
              format: mapExportRequest.format,
              sequenceData: mapExportRequest.sequenceData,
            });
          }
          if (exportedPath) {
            window.toastr?.success?.(
              langFormat("editor.export.done", {
                path: exportedPath,
              }),
            );
          }
        } catch (e) {
          window.toastr?.error?.(
            `${langFormat("editor.export.failed")}: ${errText(e)}`,
          );
        } finally {
          if (!cancelled) {
            setMapExportBusy(null);
            setMapExportRequest(null);
          }
        }
      })();
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [mapExportRequest]);

  const persist = enqueuePersist;

  persistRef.current = persist;

  const reloadAfterConflict = async () => {
    const record = recordRef.current;
    if (!record) return;
    const routeGeneration = routeGenerationRef.current;
    setConflictBusy("reload");
    try {
      cancelPendingAutosave();
      await saveQueueRef.current;
      if (
        !isCurrentRoute(routeGeneration) ||
        recordRef.current?.id !== record.id
      ) {
        return;
      }
      const rec = await libraryClient.get(record.id);
      const sequenceData = parseStoredSequenceData(rec);
      if (
        !isCurrentRoute(routeGeneration) ||
        recordRef.current?.id !== record.id
      ) {
        return;
      }
      recordRef.current = rec;
      applyEditorUpdate({
        readOnly: false,
        sequenceData,
      });
      closeSaveConflict();
      window.toastr?.success?.(langFormat("editor.conflict.reloaded"));
    } catch (e) {
      if (!isCurrentRoute(routeGeneration)) return;
      window.toastr?.error?.(
        `${langFormat("editor.loadFailed")}: ${errText(e)}`,
      );
      setConflictBusy(null);
    }
  };

  const saveConflictAsCopy = async () => {
    if (!saveConflict) return;
    const routeGeneration = routeGenerationRef.current;
    setConflictBusy("save_as");
    try {
      cancelPendingAutosave();
      await saveQueueRef.current;
      if (!isCurrentRoute(routeGeneration)) return;
      const copy = {
        ...saveConflict.seq,
        name: `${saveConflict.seq.name || langFormat("editor.untitled")} copy`,
      };
      const created = await createRecord(copy, null, routeGeneration);
      if (
        !isCurrentRoute(routeGeneration) ||
        recordRef.current?.id !== created.id
      ) {
        return;
      }
      closeSaveConflict();
      window.toastr?.success?.(langFormat("editor.conflict.copied"));
    } catch (e) {
      if (!isCurrentRoute(routeGeneration)) return;
      window.toastr?.error?.(
        `${langFormat("editor.saveFailed")}: ${errText(e)}`,
      );
      setConflictBusy(null);
    }
  };

  useEffect(() => {
    const flushAutosave = async () => {
      autosaveTimerRef.current = null;
      const seq = autosavePendingSeqRef.current;
      autosavePendingSeqRef.current = null;
      if (!seq) return;

      await persistRef.current?.(seq, undefined, "autosave");
      if (autosavePendingSeqRef.current) {
        autosaveTimerRef.current = window.setTimeout(flushAutosave, 0);
      }
    };

    const scheduleAutosave = (seq: OveSequenceData) => {
      if (conflictActiveRef.current) return;
      setDocumentDirty(true);
      autosavePendingSeqRef.current = seq;
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
      }
      autosaveTimerRef.current = window.setTimeout(
        flushAutosave,
        AUTOSAVE_DELAY_MS,
      );
    };

    const unsubscribe = store.subscribe(() => {
      const state = store.getState() as EditorStateSlice;
      const sequenceData = state.VectorEditor?.[EDITOR_NAME]?.sequenceData;
      const trackingId = sequenceData?.stateTrackingId;
      if (!sequenceData || !trackingId) return;
      if (documentLoadingRef.current) {
        lastAutosaveTrackingIdRef.current = trackingId;
        lastAutosaveContentRef.current =
          sequenceContentFingerprint(sequenceData);
        return;
      }
      if (suppressAutosaveRef.current) {
        lastAutosaveTrackingIdRef.current = trackingId;
        return;
      }
      if (trackingId === lastAutosaveTrackingIdRef.current) return;
      lastAutosaveTrackingIdRef.current = trackingId;
      const contentFingerprint = sequenceContentFingerprint(sequenceData);
      if (contentFingerprint === lastAutosaveContentRef.current) return;
      lastAutosaveContentRef.current = contentFingerprint;
      if (documentReadOnlyRef.current) return;
      scheduleAutosave(sequenceData);
    });

    return () => {
      unsubscribe();
      cancelPendingAutosave();
    };
  }, []);

  const duplicate = async (seq: OveSequenceData) => {
    if (!isTauri()) {
      window.toastr?.info?.(langFormat("library.comingSoon"));
      return;
    }
    try {
      const routeIsCurrent = await waitForQueuedSaves();
      if (!routeIsCurrent) return;
      const routeGeneration = routeGenerationRef.current;
      const created = recordRef.current
        ? await libraryClient.duplicate(recordRef.current.id)
        : await createRecord(
            {
              ...seq,
              name: `${seq.name || langFormat("editor.untitled")} copy`,
            },
            null,
            routeGeneration,
          );
      if (!isCurrentRoute(routeGeneration)) return;
      recordRef.current = created;
      props.history.push(`/editor/${created.id}`);
      window.toastr?.success?.(langFormat("editor.duplicated"));
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("editor.duplicateFailed")}: ${errText(e)}`,
      );
    }
  };

  const remove = async () => {
    if (!window.confirm(langFormat("editor.delete.confirm"))) return;
    const routeIsCurrent = await waitForQueuedSaves();
    if (!routeIsCurrent) return;
    const routeGeneration = routeGenerationRef.current;
    if (!recordRef.current) {
      routeGenerationRef.current += 1;
      props.history.push("/library");
      return;
    }
    try {
      await libraryClient.remove(recordRef.current.id, false);
      if (!isCurrentRoute(routeGeneration)) return;
      recordRef.current = null;
      window.toastr?.success?.(langFormat("editor.deleted"));
      routeGenerationRef.current += 1;
      props.history.push("/library");
    } catch (e) {
      if (!isCurrentRoute(routeGeneration)) return;
      window.toastr?.error?.(
        `${langFormat("editor.deleteFailed")}: ${errText(e)}`,
      );
    }
  };

  const importSequence = async (seq: OveSequenceData, file?: File) => {
    if (!isTauri()) return seq;
    try {
      const routeIsCurrent = await waitForQueuedSaves();
      if (!routeIsCurrent) return seq;
      const routeGeneration = routeGenerationRef.current;
      const sourcePath = file?.name ?? null;
      const imported = {
        ...seq,
        name: seq.name || sourcePath || langFormat("editor.untitled"),
      };
      await createRecord(imported, sourcePath, routeGeneration);
      if (!isCurrentRoute(routeGeneration)) return seq;
      window.toastr?.success?.(langFormat("editor.imported"));
      return imported;
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("editor.importFailed")}: ${errText(e)}`,
      );
      return seq;
    }
  };

  const openFragmentDraft = useCallback(
    (
      sequenceData: Record<string, unknown>,
      resultTracks: ToolResultTrack[] = [],
      role: DocumentRole = "insert",
    ) => {
      const token = writeEditorDraft(
        sequenceData as OveSequenceData,
        resultTracks,
        role,
      );
      if (!token) {
        window.toastr?.error?.(langFormat("editor.fragmentDraftFailed"));
        return;
      }
      setDigestOpen(false);
      props.history.push(`/editor/new?draft=${encodeURIComponent(token)}`);
      window.toastr?.success?.(langFormat("editor.fragmentDraftOpened"));
    },
    [props.history],
  );

  const previewToolRange = useCallback(
    (start: number, end: number, result?: ToolRangeResultMeta) => {
      if (result) {
        const summary = readEditorSummary();
        const sourceContext = createDocumentContext({
          circular: result.sourceCircular ?? summary.circular,
          documentId: id,
          sequence: result.sourceSequence ?? readCurrentSequence(),
        }) as DocumentContext;
        const assessment = assessArtifactContext(
          sourceContext,
          documentContext,
        );
        const track = createToolResultTrack({
          circular: sourceContext.circular,
          color: result.color,
          context: sourceContext,
          end,
          id: result.id,
          kind: result.kind,
          label: result.label,
          provenance: createToolRunProvenance({
            documentName: editorSummary.name,
            documentVersion: recordRef.current?.version,
            feature: result.feature,
            frame: result.frame,
            inputLength: result.inputLength ?? sourceContext.sequenceLength,
            inputRange: result.inputRange,
            inputScope: result.inputScope ?? "whole_sequence",
            parameters: result.parameters,
            strand: result.strand,
            toolId: result.toolId ?? `map.${result.kind}`,
          }),
          sequenceLength: sourceContext.sequenceLength,
          start,
        }) as ToolResultTrack | null;
        if (track) {
          setToolResultTracks((current) =>
            upsertToolResultTrack(current, track),
          );
          if (assessment.status !== "current") {
            window.toastr?.warning?.(
              langFormat("editor.context.resultBlocked"),
            );
          } else if (result.focus !== false) {
            onSelectRange(
              track.start,
              track.end,
              toolResultFocusOptions(track),
            );
          }
          return;
        }
      }
      onSelectRange(start, end, {
        className: "clonebench-tool-preview-selection",
        color: "#3d5a9a",
        customTitle: langFormat("sidepanel.toolRangePreview"),
        hideCarets: true,
        style: {
          background: "rgba(61, 90, 154, 0.32)",
          fill: "rgba(61, 90, 154, 0.42)",
          opacity: 0.48,
        },
      });
    },
    [
      documentContext,
      editorSummary.name,
      id,
      onSelectRange,
      readCurrentSequence,
      readEditorSummary,
    ],
  );

  const openCloneProduct = useCallback(
    (product: CloneProductMapInput) => {
      setDockedTool(null);
      const productContext = createDocumentContext({
        circular: product.circular,
        documentId: "new",
        sequence: product.sequence,
      }) as DocumentContext;
      const resultTracks = junctionResultTracks({
        circular: product.circular,
        context: productContext,
        junctions: product.junctions,
        label: langFormat("cloneTools.result.junction"),
        sequenceLength: product.sequence.length,
      }) as ToolResultTrack[];
      openFragmentDraft(
        {
          circular: product.circular,
          clonebenchConstruction: product.constructionHistory,
          features: [],
          name: `${editorSummary.name || langFormat("editor.untitled")} · ${product.name}`,
          primers: product.primers ?? [],
          sequence: product.sequence,
        },
        resultTracks,
        "product",
      );
    },
    [editorSummary.name, openFragmentDraft],
  );

  const saveCloneProduct = useCallback(
    async (product: CloneProductMapInput) => {
      if (!isTauri()) {
        window.toastr?.info?.(langFormat("library.comingSoon"));
        return;
      }
      const name = `${editorSummary.name || langFormat("editor.untitled")} · ${product.name}`;
      const sequenceData = {
        circular: product.circular,
        clonebenchConstruction: product.constructionHistory,
        features: [],
        name,
        primers: product.primers ?? [],
        sequence: product.sequence,
      };
      try {
        await libraryClient.create({
          circular: product.circular,
          formatOrigin: "clonebench-cloning",
          name,
          sequence: product.sequence,
          sequenceDataJson: JSON.stringify(sequenceData),
          sourcePath: null,
        });
        window.toastr?.success?.(
          langFormat("cloneTools.productSaved", { name }),
        );
      } catch (error) {
        window.toastr?.error?.(
          `${langFormat("cloneTools.productSaveFailed")}: ${errText(error)}`,
        );
      }
    },
    [editorSummary.name],
  );

  const focusResultTrack = useCallback(
    (trackId: string) => {
      const track = toolResultTracks.find((item) => item.id === trackId);
      if (!track) return;
      if (
        assessArtifactContext(track.context, documentContext).status !==
        "current"
      ) {
        window.toastr?.warning?.(langFormat("editor.context.resultBlocked"));
        return;
      }
      onSelectRange(track.start, track.end, toolResultFocusOptions(track));
      setFocusedResultTrackId(track.id);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          window.document
            .querySelector(
              ".veRowViewSelectionLayer.clonebench-tool-result-focus-selection",
            )
            ?.scrollIntoView({ block: "center", inline: "nearest" });
        });
      });
    },
    [documentContext, onSelectRange, toolResultTracks],
  );
  const toggleResultTrack = useCallback((trackId: string) => {
    setToolResultTracks((current) =>
      current.map((track) =>
        track.id === trackId ? { ...track, visible: !track.visible } : track,
      ),
    );
  }, []);
  const removeResultTrack = useCallback((trackId: string) => {
    setToolResultTracks((current) =>
      current.filter((track) => track.id !== trackId),
    );
    setFocusedResultTrackId((current) =>
      current === trackId ? null : current,
    );
  }, []);
  const rerunResultTrack = useCallback(
    (trackId: string) => {
      const track = toolResultTracks.find((item) => item.id === trackId);
      if (!track) return;
      const request = createToolResultRerunRequest(track, documentContext) as
        | {
            inputRange: { end: number; start: number } | null;
            ok: true;
            parameters: Record<string, boolean | number | string>;
            toolId: string;
            warning: string | null;
          }
        | { ok: false; reason: string };
      if (!request.ok) {
        window.toastr?.warning?.(langFormat("sidepanel.results.rerunBlocked"));
        return;
      }
      if (request.inputRange) {
        onSelectRange(request.inputRange.start, request.inputRange.end, {
          className: "clonebench-tool-rerun-selection",
          color: track.color,
          customTitle: langFormat("sidepanel.results.rerunInput"),
          hideCarets: true,
          style: {
            background: "rgba(79, 70, 229, 0.22)",
            fill: "rgba(79, 70, 229, 0.3)",
            opacity: 0.46,
          },
        });
      } else if (request.warning === "input-range-unavailable") {
        onClearSelection();
      }

      if (request.toolId === "enzymes.digest-map") {
        const enzymes = String(request.parameters.enzymes ?? "")
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean);
        openDigest(enzymes);
      } else if (request.toolId.startsWith("verify.")) {
        selectSidePanelTab("verify");
      } else {
        launchToolById(request.toolId);
      }
      window.toastr?.[request.warning ? "warning" : "success"]?.(
        langFormat(
          request.warning
            ? "sidepanel.results.rerunRangeUnavailable"
            : "sidepanel.results.rerunReady",
        ),
      );
    },
    [
      documentContext,
      launchToolById,
      onClearSelection,
      onSelectRange,
      openDigest,
      selectSidePanelTab,
      toolResultTracks,
    ],
  );
  const contextualToolResultTracks = useMemo(
    () =>
      toolResultTracks.map((track) => ({
        ...track,
        contextStatus: assessArtifactContext(track.context, documentContext)
          .status as ArtifactContextStatus,
      })),
    [documentContext, toolResultTracks],
  );
  const documentVerification: DocumentVerification = verifyResult
    ? verifyResult.importReport.blocked
      ? null
      : verifyResult.verdict === "PASS"
        ? "pass"
        : verifyResult.verdict === "FAIL"
          ? "fail"
          : "warn"
    : null;
  const documentHasStaleEvidence =
    verifyContextStatus !== "current" ||
    contextualToolResultTracks.some(
      (track) => track.contextStatus !== "current",
    );
  const canSaveVerification = Boolean(
    isTauri() &&
      verifyArtifact &&
      verifyArtifact.sequenceVersion !== null &&
      verifyContextStatus === "current" &&
      recordRef.current?.id === id &&
      !savingVerification,
  );
  const saveVerificationEvidence = useCallback(async () => {
    const artifact = verifyArtifact;
    const record = recordRef.current;
    if (
      !artifact ||
      artifact.sequenceVersion === null ||
      !record ||
      record.id !== id
    ) {
      window.toastr?.warning?.(langFormat("verify.record.saveUnavailable"));
      return;
    }
    if (
      assessArtifactContext(artifact.context, documentContext).status !==
      "current"
    ) {
      window.toastr?.warning?.(langFormat("verify.record.stale"));
      return;
    }
    setSavingVerification(true);
    try {
      await libraryClient.createVerificationRecord(
        buildVerificationRecordInput({
          inputFiles: artifact.inputFiles,
          referenceChecksum: artifact.context.checksum,
          referenceName: record.name,
          result: artifact.result,
          sequenceId: record.id,
          sequenceVersion: artifact.sequenceVersion,
          sourceSurface: "editor",
        }),
      );
      await loadVerificationRecords(record.id);
      window.toastr?.success?.(langFormat("verify.record.saved"));
    } catch (error) {
      window.toastr?.error?.(
        langFormat(
          isConflictError(error)
            ? "verify.record.conflict"
            : "verify.record.saveFailed",
        ),
      );
    } finally {
      setSavingVerification(false);
    }
  }, [documentContext, id, loadVerificationRecords, verifyArtifact]);
  const openVerificationRecord = useCallback(
    async (recordId: string): Promise<VerificationRecord> => {
      const record = await libraryClient.getVerificationRecord(recordId);
      // Selecting any saved record replaces the current live evidence. An old
      // record remains inspectable, but no stale geometry stays on the map.
      setVerifyArtifact(null);
      removeVerificationAlignment();
      setToolResultTracks((current) =>
        current.filter((track) => track.group !== "sequencing"),
      );
      const currentRecord = recordRef.current;
      const isCurrent = Boolean(
        currentRecord?.id === record.sequenceId &&
          currentRecord.version === record.sequenceVersion &&
          record.referenceChecksum === documentContext.checksum &&
          record.referenceLength === documentContext.sequenceLength &&
          record.referenceCircular === documentContext.circular,
      );
      if (!isCurrent) {
        window.toastr?.warning?.(langFormat("verify.record.oldNoTracks"));
        return record;
      }
      try {
        const evidence = JSON.parse(record.evidenceJson) as {
          circular: boolean;
          reads?: unknown[];
          referenceLength: number;
          variants?: unknown[];
        };
        const descriptors = sequencingToMapTracks(
          { evidence, variants: evidence.variants ?? [] },
          {
            coveredRanges: coveredRangesFromVerificationEvidence(evidence),
          },
        ) as {
          tracks: Array<{
            color: string;
            end: number;
            group: string;
            id: string;
            kind: "coverage" | "variant";
            labelKey: string;
            labelParams: Record<string, number | string>;
            start: number;
          }>;
        };
        const provenance = createToolRunProvenance({
          documentName: record.referenceName,
          documentVersion: record.sequenceVersion,
          inputLength: record.referenceLength,
          inputScope: "whole_sequence",
          parameters: { savedVerification: true },
          toolId: "verify.sequencing",
        });
        const tracks = descriptors.tracks.flatMap((descriptor) => {
          const track = createToolResultTrack({
            ...descriptor,
            circular: record.referenceCircular,
            context: documentContext,
            label: langFormat(descriptor.labelKey, descriptor.labelParams),
            provenance,
            sequenceLength: record.referenceLength,
          }) as ToolResultTrack | null;
          return track ? [track] : [];
        });
        setToolResultTracks((current) => [
          ...current.filter((track) => track.group !== "sequencing"),
          ...tracks,
        ]);
        window.toastr?.success?.(langFormat("verify.record.activeTracks"));
      } catch {
        window.toastr?.error?.(langFormat("verify.record.invalid"));
      }
      return record;
    },
    [documentContext, removeVerificationAlignment],
  );
  useEffect(() => {
    const draftRole =
      id === "new" ? readEditorDraft(draftToken)?.role : undefined;
    setOpenDocumentTabs(
      openDocumentTabWorkspace.upsert({
        dirty: documentDirty,
        id: documentTabId,
        name: editorSummary.name,
        path: documentTabPath,
        readOnly: documentReadOnly,
        role: inferDocumentRole({
          circular: editorSummary.circular,
          draftRole,
          readOnly: documentReadOnly,
        }),
        stale: documentHasStaleEvidence,
        verification: documentVerification,
      }) as OpenDocumentTab[],
    );
  }, [
    documentDirty,
    documentHasStaleEvidence,
    documentReadOnly,
    documentTabId,
    documentTabPath,
    documentVerification,
    draftToken,
    editorSummary.circular,
    editorSummary.name,
    id,
  ]);
  const closeDocumentTab = useCallback(
    (tab: OpenDocumentTab) => {
      if (
        tab.dirty &&
        !window.confirm(langFormat("editor.tabs.closeUnsaved"))
      ) {
        return;
      }
      const result = openDocumentTabWorkspace.remove(tab.id) as {
        next: OpenDocumentTab | null;
        tabs: OpenDocumentTab[];
      };
      setOpenDocumentTabs(result.tabs);
      if (tab.id !== documentTabId) return;
      closeToolDialogs();
      props.history.push(result.next?.path ?? "/library");
    },
    [closeToolDialogs, documentTabId, props.history],
  );
  const switchDocumentTab = useCallback(
    async (tab: OpenDocumentTab) => {
      if (tab.id === documentTabId) return;
      if (documentDirty && !documentReadOnly) {
        const state = store.getState() as EditorStateSlice;
        const sequenceData = state.VectorEditor?.[EDITOR_NAME]?.sequenceData;
        if (sequenceData) {
          cancelPendingAutosave();
          await persistRef.current?.(sequenceData, undefined, "autosave");
        }
      }
      closeToolDialogs();
      props.history.push(tab.path);
    },
    [
      closeToolDialogs,
      documentDirty,
      documentReadOnly,
      documentTabId,
      props.history,
    ],
  );
  const visibleToolResultLayers = useMemo(
    () =>
      contextualToolResultTracks
        .filter((track) => track.visible && track.contextStatus === "current")
        .map((track) => toOveSelectionLayer(track)),
    [contextualToolResultTracks],
  );

  const getVersionList = async (): Promise<VersionHistoryRow[]> => {
    const record = recordRef.current;
    if (!record || !isTauri()) return [];
    const [versions, verifications] = await Promise.all([
      libraryClient.listVersions(record.id),
      libraryClient.listVerificationRecords(record.id),
    ]);
    return [
      ...versions.map((version) => ({
        versionId: version.version,
        dateChanged: formatDate(version.createdAt),
        editedBy: langFormat("editor.versionAuthor"),
        revisionType: version.reason,
        sortDate: version.createdAt,
      })),
      ...verifications.map((verification) => ({
        versionId: verification.sequenceVersion,
        dateChanged: formatDate(verification.createdAt),
        editedBy: langFormat(
          verification.sourceSurface === "editor"
            ? "verify.record.source.editor"
            : "verify.record.source.batch",
        ),
        revisionType: langFormat("verify.record.historyRow", {
          coverage: Math.round(verification.coverage * 100),
          reads: `${verification.alignedReads}/${verification.totalReads}`,
          variants: verification.variantCount,
          verdict: verificationVerdictLabel(verification.verdict),
        }),
        sortDate: verification.createdAt,
      })),
    ].sort((a, b) => (b.sortDate ?? "").localeCompare(a.sortDate ?? ""));
  };

  const getSequenceAtVersion = async (versionId: number | string) => {
    const record = recordRef.current;
    if (!record) {
      throw new Error(langFormat("editor.versionLoadFailed"));
    }
    const json = await libraryClient.getSequenceVersion(
      record.id,
      Number(versionId),
    );
    const parsed = JSON.parse(json) as unknown;
    if (typeof parsed !== "object" || parsed === null) {
      throw new Error("sequenceDataJson must be an object");
    }
    return parsed as OveSequenceData;
  };

  const getCustomAutoAnnotateList = (autoAnnotateProps: AutoAnnotateProps) =>
    getCommonFeatureAutoAnnotateList(autoAnnotateProps, {
      title: langFormat("annotation.commonFeatures.title"),
    });

  const dockedToolTarget = dockedTool
    ? getEditorToolTarget(dockedTool.id)
    : null;
  const dockedToolWorkspace =
    dockedTool && dockedToolTarget?.kind === "dialog" ? (
      dockedToolTarget.surface === "analysis" ? (
        <AnalysisToolsDialog
          isOpen
          onClose={closeDockedTool}
          initialTool={analysisTool}
          initialSequence={readCurrentSequence()}
          inputContext={toolInputContext}
          presentation="dock"
        />
      ) : dockedToolTarget.surface === "enzymes" ? (
        <EnzymeToolsDialog
          isOpen
          onClose={closeDockedTool}
          initialTool={enzymeTool}
          initialSequence={readCurrentSequence()}
          initialCircular={editorSummary.circular}
          inputContext={toolInputContext}
          onPublishResult={previewToolRange}
          presentation="dock"
        />
      ) : dockedToolTarget.surface === "clone" ? (
        <CloneToolsDialog
          isOpen
          onClose={closeDockedTool}
          initialTool={cloneTool}
          initialSequence={readCurrentSequence()}
          initialDocumentId={id}
          initialDocumentVersion={recordRef.current?.version}
          initialName={editorSummary.name}
          initialCircular={editorSummary.circular}
          onOpenProduct={openCloneProduct}
          onSaveProduct={isTauri() ? saveCloneProduct : undefined}
          presentation="dock"
        />
      ) : dockedToolTarget.surface === "compare" ? (
        <CompareToolsDialog
          isOpen
          onClose={closeDockedTool}
          initialTool={compareTool}
          initialReferenceSequence={readCurrentSequence()}
          initialReferenceFeatures={readCurrentFeatures()}
          initialCircular={editorSummary.circular}
          initialName={editorSummary.name}
          onPreviewRange={previewToolRange}
          presentation="dock"
        />
      ) : dockedToolTarget.surface === "primers" ? (
        <PrimerToolsDialog
          isOpen
          onClose={closeDockedTool}
          initialTool={primerTool}
          initialSequence={readCurrentSequence()}
          initialCircular={editorSummary.circular}
          inputContext={toolInputContext}
          selectionStart={readCurrentSelection()?.start ?? -1}
          selectionEnd={readCurrentSelection()?.end ?? -1}
          onAddPrimersToMap={addPrimersToMap}
          onPreviewRange={previewToolRange}
          presentation="dock"
        />
      ) : null
    ) : null;

  return (
    <div className="ibf-shell ibf-editor-shell">
      <SideRail
        compact
        history={props.history}
        navPaths={{ tools: toolsRouteForEditor(id) }}
      />
      <main className="ibf-shell__main ibf-editor">
        <div className="ibf-editor__bar">
          <Button
            minimal
            small
            icon="chevron-left"
            onClick={() => props.history.push("/library")}
          >
            {langFormat("editor.backToLibrary")}
          </Button>
          <div className="ibf-editor__context">
            <span className="ibf-editor__context-label">
              {langFormat("editor.workspace")}
            </span>
            <strong>{editorSummary.name}</strong>
            <span>
              {langFormat("library.lengthBp", {
                count: formatCompactNumber(editorSummary.length),
              })}
              {" · "}
              {langFormat(
                editorSummary.circular
                  ? "library.topo.circular"
                  : "library.topo.linear",
              )}
            </span>
          </div>
          <div className="ibf-editor__bar-spacer" />
          <ButtonGroup
            className="ibf-editor__layout-switcher"
            aria-label={langFormat("editor.layout.group")}
          >
            {(["balanced", "map", "sequence", "analysis"] as const).map(
              (mode) => (
                <Button
                  minimal
                  small
                  active={activeLayoutMode === mode}
                  aria-pressed={activeLayoutMode === mode}
                  key={mode}
                  onClick={() => selectLayoutMode(mode)}
                  title={langFormat(`editor.layout.${mode}.hint`)}
                >
                  {langFormat(`editor.layout.${mode}`)}
                </Button>
              ),
            )}
          </ButtonGroup>
          <Popover
            boundary="viewport"
            minimal
            popoverClassName="ibf-editor-export-popover"
            position={Position.BOTTOM_RIGHT}
            content={
              <div
                className="ibf-editor__map-export"
                aria-label={langFormat("editor.export.group")}
              >
                <label className="ibf-editor__map-kind">
                  <span>{langFormat("editor.export.view")}</span>
                  <select
                    aria-label={langFormat("editor.export.view")}
                    value={mapExportView}
                    onChange={(event) =>
                      setMapExportView(
                        event.currentTarget.value as MapExportView,
                      )
                    }
                  >
                    <option value="circular">
                      {langFormat("editor.export.view.circular")}
                    </option>
                    <option value="linear">
                      {langFormat("editor.export.view.linear")}
                    </option>
                  </select>
                </label>
                <label className="ibf-editor__dpi">
                  <span>{langFormat("editor.export.dpi")}</span>
                  <input
                    aria-label={langFormat("editor.export.dpi")}
                    min={300}
                    max={1200}
                    step={50}
                    type="number"
                    value={mapExportDpi}
                    onChange={(event) =>
                      setMapExportDpi(Number(event.currentTarget.value))
                    }
                    onBlur={() =>
                      setMapExportDpi(normalizeExportDpi(mapExportDpi))
                    }
                  />
                </label>
                <ButtonGroup className="ibf-editor__map-export-actions">
                  <Button
                    small
                    icon="document"
                    loading={mapExportBusy === "svg"}
                    disabled={mapExportBusy !== null}
                    onClick={() => beginMapExport("svg")}
                  >
                    {langFormat("editor.export.svg")}
                  </Button>
                  <Button
                    small
                    icon="media"
                    loading={mapExportBusy === "png"}
                    disabled={mapExportBusy !== null}
                    onClick={() => beginMapExport("png")}
                  >
                    {langFormat("editor.export.png")}
                  </Button>
                  <Button
                    small
                    icon="document-share"
                    loading={mapExportBusy === "pdf"}
                    disabled={mapExportBusy !== null}
                    onClick={() => beginMapExport("pdf")}
                  >
                    {langFormat("editor.export.pdf")}
                  </Button>
                </ButtonGroup>
              </div>
            }
            target={
              <Button
                minimal
                small
                className="ibf-editor__export-button"
                icon="export"
                rightIcon="caret-down"
                loading={mapExportBusy !== null}
                title={langFormat("editor.export.group")}
              >
                {langFormat("editor.export.group")}
              </Button>
            }
          />
        </div>
        <nav
          className="ibf-editor__document-tabs"
          aria-label={langFormat("editor.tabs.label")}
        >
          <div role="tablist" className="ibf-editor__document-tablist">
            {openDocumentTabs.map((tab) => {
              const active = tab.id === documentTabId;
              return (
                <div
                  className={`ibf-editor__document-tab${active ? " is-active" : ""}`}
                  data-document-role={tab.role}
                  key={tab.id}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className="ibf-editor__document-tab-target"
                    title={`${tab.name} · ${langFormat(`editor.tabs.role.${tab.role}`)}`}
                    onClick={() => void switchDocumentTab(tab)}
                  >
                    <span
                      className="ibf-editor__document-role"
                      aria-hidden="true"
                    >
                      {langFormat(`editor.tabs.role.${tab.role}.short`)}
                    </span>
                    <span className="ibf-editor__document-name">
                      {tab.name}
                    </span>
                    <span className="ibf-editor__document-statuses">
                      {tab.dirty ? (
                        <span
                          className="is-dirty"
                          title={langFormat("editor.tabs.unsaved")}
                          aria-label={langFormat("editor.tabs.unsaved")}
                        >
                          ●
                        </span>
                      ) : null}
                      {tab.readOnly ? (
                        <span
                          className="is-readonly"
                          title={langFormat("editor.tabs.readOnly")}
                          aria-label={langFormat("editor.tabs.readOnly")}
                        >
                          R
                        </span>
                      ) : null}
                      {tab.verification ? (
                        <span
                          className={`is-verification-${tab.verification}`}
                          title={langFormat(
                            `editor.tabs.verification.${tab.verification}`,
                          )}
                          aria-label={langFormat(
                            `editor.tabs.verification.${tab.verification}`,
                          )}
                        >
                          {tab.verification === "pass"
                            ? "✓"
                            : tab.verification === "fail"
                              ? "×"
                              : "!"}
                        </span>
                      ) : null}
                      {tab.stale ? (
                        <span
                          className="is-stale"
                          title={langFormat("editor.tabs.stale")}
                          aria-label={langFormat("editor.tabs.stale")}
                        >
                          ⚠
                        </span>
                      ) : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="ibf-editor__document-tab-close"
                    aria-label={langFormat("editor.tabs.close", {
                      name: tab.name,
                    })}
                    title={langFormat("editor.tabs.close", { name: tab.name })}
                    onClick={() => closeDocumentTab(tab)}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </nav>
        {editorSummary.construction ? (
          <details className="ibf-editor__construction" open>
            <summary>
              {langFormat("editor.construction.title")} ·{" "}
              {editorSummary.construction.method}
            </summary>
            <div className="ibf-editor__construction-grid">
              <div>
                <strong>{langFormat("editor.construction.sources")}</strong>
                <ul>
                  {editorSummary.construction.sources.map((source, index) => (
                    <li key={`${source.documentName}:${source.role}:${index}`}>
                      {langFormat(`cloneTools.sourceRole.${source.role}`)}:{" "}
                      {source.documentName}
                      {source.sourceKind !== "manual" && source.documentVersion
                        ? ` · ${langFormat("cloneTools.sourceVersion", {
                            version: source.documentVersion,
                          })}`
                        : source.sourceKind === "manual"
                          ? ` · ${langFormat("cloneTools.sourceManual")}`
                          : ` · ${langFormat("cloneTools.sourceCurrent")}`}
                      {Number.isInteger(source.start) &&
                      Number.isInteger(source.end)
                        ? ` · ${Number(source.start) + 1}-${Number(source.end) + 1} bp`
                        : ""}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <strong>{langFormat("editor.construction.inputs")}</strong>
                <span>
                  {langFormat("editor.construction.summary", {
                    enzymes:
                      editorSummary.construction.enzymes.join(", ") || "—",
                    primers: editorSummary.construction.primers.length,
                    steps: editorSummary.construction.steps.length,
                  })}
                </span>
              </div>
            </div>
          </details>
        ) : null}
        {mapExportRequest ? (
          <div
            ref={mapExportHostRef}
            aria-hidden="true"
            className="ibf-map-export-host"
          >
            {mapExportRequest.view === "circular" ? (
              <CircularViewUnconnected
                annotationLabelVisibility={
                  mapExportRequest.annotationLabelVisibility
                }
                annotationVisibility={{
                  ...visibilityDefaultValues,
                  ...mapExportRequest.annotationVisibility,
                }}
                circ_rotationRadians={mapExportRequest.rotationRadians ?? 0}
                height={DEFAULT_CIRCULAR_MAP_SIZE}
                instantiated={false}
                noWarnings
                readOnly
                sequenceData={mapExportRequest.sequenceData}
                showCicularViewInternalLabels
                smartCircViewLabelRender
                width={DEFAULT_CIRCULAR_MAP_SIZE}
              />
            ) : (
              <LinearViewUnconnected
                annotationLabelVisibility={
                  mapExportRequest.annotationLabelVisibility
                }
                annotationVisibility={{
                  ...visibilityDefaultValues,
                  ...mapExportRequest.annotationVisibility,
                }}
                noWarnings
                readOnly
                sequenceData={mapExportRequest.sequenceData}
                width={DEFAULT_LINEAR_MAP_WIDTH}
                withZoomLinearView={false}
              />
            )}
          </div>
        ) : null}
        <div
          className={`ibf-editor__body ibf-editor__body--layout-${activeLayoutMode}`}
          data-layout-mode={activeLayoutMode}
          data-layout-workflow={activeLayoutWorkflow}
          style={
            {
              "--ibf-dock-width": `${activeDockWidth}px`,
            } as CSSProperties
          }
        >
          <Editor
            editorName={EDITOR_NAME}
            additionalSelectionLayers={visibleToolResultLayers}
            additionalEnzymes={CLONEBENCH_OVE_RESTRICTION_ENZYMES}
            menuFilter={menuFilter}
            showMenuBar
            displayMenuBarAboveTools
            showReadOnly
            showCircularity
            showMoleculeType
            showAvailability
            showCicularViewInternalLabels
            withRotateCircularView
            withZoomCircularView
            withVersionHistory
            onlyShowLabelsThatDoNotFit
            truncateLabelsThatDoNotFit
            smartCircViewLabelRender
            onSave={(
              _opts: unknown,
              sequenceDataToSave: OveSequenceData,
              _editorState: unknown,
              onSuccessCallback: () => void,
            ) => {
              void persist(sequenceDataToSave, onSuccessCallback);
            }}
            onSaveAs={(
              _opts: unknown,
              sequenceDataToSave: OveSequenceData,
              _editorState: unknown,
              onSuccessCallback: () => void,
            ) => {
              void persist(sequenceDataToSave, onSuccessCallback, "save_as");
            }}
            onDuplicate={(sequenceDataToDuplicate: OveSequenceData) => {
              void duplicate(sequenceDataToDuplicate);
            }}
            onDelete={(_sequenceDataToDelete: OveSequenceData) => {
              void remove();
            }}
            onImport={(sequenceDataToImport: OveSequenceData, file?: File) =>
              importSequence(sequenceDataToImport, file)
            }
            getVersionList={getVersionList}
            getSequenceAtVersion={getSequenceAtVersion}
            getCustomAutoAnnotateList={getCustomAutoAnnotateList}
            autoAnnotateFeatures={autoAnnotateFeatures}
            onCircularRotationChange={setMapRotation}
          />
          <SidePanel
            key={documentTabId}
            store={store}
            editorName={EDITOR_NAME}
            verificationContextKey={`${documentContext.documentId}:${documentContext.checksum}:${documentContext.circular ? "c" : "l"}`}
            verificationReferenceContext={toolInputContext}
            verificationResult={
              verifyContextStatus === "current" ? verifyResult : null
            }
            alignmentId={VERIFY_ALIGNMENT_ID}
            selectedTab={sidePanelTab}
            onOpenFull={() => setAnalysisOpen(true)}
            onOpenDigest={openDigest}
            onOpenTool={launchToolById}
            onClearSelection={onClearSelection}
            onSelectRange={onSelectRange}
            onTabChange={selectSidePanelTab}
            onShowAlignment={showAlignment}
            onClearAlignment={clearAlignment}
            canSaveVerification={canSaveVerification}
            savingVerification={savingVerification}
            verificationRecords={verificationRecords}
            onSaveVerification={() => void saveVerificationEvidence()}
            currentSequenceVersion={recordRef.current?.version}
            onOpenVerificationRecord={openVerificationRecord}
            toolWorkspace={dockedToolWorkspace}
            toolWorkspaceTitle={dockedTool ? toolLabel(dockedTool) : undefined}
            onCloseToolWorkspace={closeDockedTool}
            resultTracks={contextualToolResultTracks}
            focusedResultTrackId={focusedResultTrackId}
            onClearResultTracks={() => {
              setToolResultTracks([]);
              setFocusedResultTrackId(null);
            }}
            onFocusResultTrack={focusResultTrack}
            onRemoveResultTrack={removeResultTrack}
            onRerunResultTrack={rerunResultTrack}
            onToggleResultTrack={toggleResultTrack}
            dockWidth={activeDockWidth}
            tabsExpanded={layoutPreferences.tabsExpanded}
            onDockResizeBy={resizeActiveDockBy}
            onDockResizeStart={beginDockResize}
            onTabsExpandedChange={(tabsExpanded) =>
              setLayoutPreferences((current) =>
                updateEditorLayoutPreference(current, { tabsExpanded }),
              )
            }
          />
        </div>
        {verifyResult ? (
          <VerifyPanel
            alignmentId={VERIFY_ALIGNMENT_ID}
            contextStatus={verifyContextStatus}
            height={layoutPreferences.verifyHeight}
            result={verifyResult}
            onClose={clearAlignment}
            onHeightChange={(verifyHeight) =>
              setLayoutPreferences((current) =>
                updateEditorLayoutPreference(current, { verifyHeight }),
              )
            }
          />
        ) : null}
        <AnalysisDialog
          store={store}
          editorName={EDITOR_NAME}
          isOpen={analysisOpen}
          onClose={() => setAnalysisOpen(false)}
        />
        <DigestDialog
          store={store}
          editorName={EDITOR_NAME}
          initialSelectedNames={digestInitialEnzymes}
          inputContext={toolInputContext}
          isOpen={digestOpen}
          onClose={() => setDigestOpen(false)}
          onOpenFragment={openFragmentDraft}
          onPublishResult={previewToolRange}
          onSelectRange={onSelectRange}
        />
        <EnzymeToolsDialog
          isOpen={enzymeToolsOpen}
          onClose={() => setEnzymeToolsOpen(false)}
          initialTool={enzymeTool}
          initialSequence={readCurrentSequence()}
          initialCircular={editorSummary.circular}
          inputContext={toolInputContext}
          onPublishResult={previewToolRange}
        />
        <CloneToolsDialog
          isOpen={cloneOpen}
          onClose={() => setCloneOpen(false)}
          initialTool={cloneTool}
          initialSequence={readCurrentSequence()}
          initialDocumentId={id}
          initialDocumentVersion={recordRef.current?.version}
          initialName={editorSummary.name}
          initialCircular={editorSummary.circular}
          onOpenProduct={openCloneProduct}
          onSaveProduct={isTauri() ? saveCloneProduct : undefined}
        />
        <ToolsLauncher
          isOpen={toolsOpen}
          onClose={() => setToolsOpen(false)}
          onLaunch={launchTool}
          isLaunchable={isToolLaunchable}
        />
        <AboutDialog isOpen={aboutOpen} onClose={() => setAboutOpen(false)} />
        <AnalysisToolsDialog
          isOpen={analysisToolsOpen}
          onClose={() => setAnalysisToolsOpen(false)}
          initialTool={analysisTool}
          initialSequence={readCurrentSequence()}
          inputContext={toolInputContext}
        />
        <CalculatorsDialog
          isOpen={calculatorsOpen}
          onClose={() => setCalculatorsOpen(false)}
          initialTool={calculatorTool}
        />
        <PrimerToolsDialog
          isOpen={primerToolsOpen}
          onClose={() => setPrimerToolsOpen(false)}
          initialTool={primerTool}
          initialSequence={readCurrentSequence()}
          initialCircular={editorSummary.circular}
          inputContext={toolInputContext}
          selectionStart={readCurrentSelection()?.start ?? -1}
          selectionEnd={readCurrentSelection()?.end ?? -1}
          onAddPrimersToMap={addPrimersToMap}
          onPreviewRange={previewToolRange}
        />
        <FormatToolsDialog
          isOpen={formatToolsOpen}
          onClose={() => setFormatToolsOpen(false)}
          initialTool={formatTool}
        />
        <CompareToolsDialog
          isOpen={compareToolsOpen}
          onClose={() => setCompareToolsOpen(false)}
          initialTool={compareTool}
        />
        <DialogWithChildren
          canEscapeKeyClose={false}
          canOutsideClickClose={false}
          isCloseButtonShown={false}
          isOpen={saveConflict !== null}
          onClose={() => undefined}
          title={langFormat("editor.conflict.title")}
        >
          <div className="bp3-dialog-body">
            <p>{langFormat("editor.conflict.body")}</p>
            {saveConflict?.message ? (
              <p className="ibf-editor__conflict-detail">
                {langFormat("editor.conflict.detail", {
                  message: saveConflict.message,
                })}
              </p>
            ) : null}
          </div>
          <div className="bp3-dialog-footer">
            <div className="bp3-dialog-footer-actions">
              <Button
                disabled={conflictBusy !== null}
                loading={conflictBusy === "reload"}
                onClick={() => void reloadAfterConflict()}
              >
                {langFormat("editor.conflict.reload")}
              </Button>
              <Button
                intent="primary"
                disabled={conflictBusy !== null}
                loading={conflictBusy === "save_as"}
                onClick={() => void saveConflictAsCopy()}
              >
                {langFormat("editor.conflict.saveCopy")}
              </Button>
            </div>
          </div>
        </DialogWithChildren>
      </main>
    </div>
  );
};

export default EditorPage;
