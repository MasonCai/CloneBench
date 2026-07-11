import "./SidePanel.css";

import {
  Button,
  ButtonGroup,
  Icon,
  type IconName,
  InputGroup,
} from "@blueprintjs/core";
import { getFeatureToColorMap } from "@teselagen/sequence-utils";
import {
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Action } from "redux";

import {
  type AnalysisSummary,
  analyzeSummary,
} from "@/features/analysis/analysisSummary";
import {
  cutSitePairDistance,
  cutSitePairSelectionRange,
  cutSitePairSpanSegments,
} from "@/features/analysis/cutSitePair.js";
import {
  enzymeMapFilterOptions,
  enzymeMatchesPanelSet,
  visibleEnzymesForMap,
} from "@/features/analysis/enzymeMapVisibility.js";
import { findOrfs } from "@/features/analysis/orfFinder.js";
import { proteinStats } from "@/features/analysis/proteinStats.js";
import { digest as restrictionDigest } from "@/features/analysis/restrictionMap.js";
import {
  formatPositions,
  type Restriction,
  restrictionScan,
} from "@/features/analysis/restrictionScan";
import { buildCommonFeatureAnnotationsWithOptions } from "@/features/annotation/commonFeatures";
import { buildMapLabelPreset } from "@/features/editor/mapLabelPresets.js";
import type { VerifyResult } from "@/features/sequencing/ui/types";
import { suggestEditorNextActions } from "@/features/tools/editorNextActions.js";
import { findTool as findToolJs } from "@/features/tools/toolCatalog.js";
import { langFormat } from "@/lang";
import type {
  VerificationRecord,
  VerificationRecordSummary,
} from "@/services/tauri/libraryClient";
import {
  annotationLabelVisibilityHide,
  annotationLabelVisibilityShow,
} from "@/view/redux/annotationLabelVisibility";
import {
  annotationVisibilityHide,
  annotationVisibilityShow,
  hideFeatureIndividual,
  hideFeatureTypes,
  hidePrimerIndividual,
  resetFeatureIndividualToHide,
  resetFeatureTypesToHide,
  resetPrimerIndividualToHide,
  showFeatureIndividual,
  showFeatureTypes,
  showPrimerIndividual,
} from "@/view/redux/annotationVisibility";
import {
  filteredRestrictionEnzymesUpdate,
  isEnzymeFilterAndUpdate,
} from "@/view/redux/restrictionEnzymes";

import type { ToolInputContext } from "./ToolInputContextHeader";
import { toolLabel } from "./toolLabel";
import VerifyTab, {
  type AlignmentRun,
  type VerificationInputFile,
} from "./VerifyTab";

// The same feature-type -> color map OVE fills features with, so the Features
// list doubles as a color legend for the circular/linear map.
const FEATURE_TYPE_COLORS = (
  getFeatureToColorMap as unknown as () => Record<string, string>
)();
const colorOfType = (type: string): string =>
  FEATURE_TYPE_COLORS[type] ?? FEATURE_TYPE_COLORS.misc_feature ?? "#c9ccd4";

// A persistent right-side dock for the editor (SnapGene-style), built OUTSIDE
// OVE as a sibling in `.ibf-editor__body` — it only reads OVE's Redux store, it
// never touches OVE internals. Analysis tab = a live at-a-glance summary;
// Enzymes tab = the restriction-site table. Features is an upcoming tab.

export type SidePanelTab =
  | "analysis"
  | "orfs"
  | "enzymes"
  | "features"
  | "primers"
  | "verify";

export type EditorSelectionLayerOptions = {
  className?: string;
  color?: string;
  customTitle?: string;
  hideCarets?: boolean;
  style?: Record<string, number | string>;
};

export type DocumentContext = {
  checksum: string;
  circular: boolean;
  documentId: string;
  schemaVersion: 1;
  sequenceLength: number;
};

export type ArtifactContextStatus = "current" | "stale" | "mismatch";

export type ToolRunProvenance = {
  createdAt: string;
  documentName?: string;
  documentVersion?: number;
  feature?: {
    id?: string;
    name?: string;
    type?: string;
  } | null;
  frame?: number | null;
  inputLength: number;
  inputRange?: { end: number; start: number } | null;
  inputScope: "feature" | "manual" | "selection" | "whole_sequence";
  parameters: Record<string, boolean | number | string>;
  schemaVersion: 1;
  strand?: 1 | -1 | null;
  toolId: string;
};

export type ToolResultTrack = {
  color: string;
  context: DocumentContext;
  contextStatus?: ArtifactContextStatus;
  end: number;
  group?: string;
  id: string;
  kind: "comparison" | "coverage" | "digest" | "junction" | "pcr" | "variant";
  label: string;
  provenance?: ToolRunProvenance;
  start: number;
  visible: boolean;
};

const TABS: Array<{ id: SidePanelTab; icon: IconName; labelKey: string }> = [
  { id: "analysis", icon: "panel-stats", labelKey: "sidepanel.tab.analysis" },
  { id: "orfs", icon: "search-template", labelKey: "sidepanel.tab.orfs" },
  { id: "enzymes", icon: "cut", labelKey: "sidepanel.tab.enzymes" },
  { id: "features", icon: "annotation", labelKey: "sidepanel.tab.features" },
  { id: "primers", icon: "lab-test", labelKey: "sidepanel.tab.primers" },
  { id: "verify", icon: "tick-circle", labelKey: "sidepanel.tab.verify" },
];
const FALLBACK_TAB = TABS[0] as {
  id: SidePanelTab;
  icon: IconName;
  labelKey: string;
};

// OVE feature, as stored on sequenceData.features (an array or an id-keyed map,
// depending on OVE's internal state — handle both). Coordinates are 0-based.
type OveFeature = {
  id?: string;
  name?: string;
  type?: string;
  start?: number;
  end?: number;
  strand?: number;
  forward?: boolean;
};

type AnnotationVisibilityState = {
  featureIndividualToHide?: Record<string, boolean>;
  featureTypesToHide?: Record<string, boolean>;
  primerIndividualToHide?: Record<string, boolean>;
};

type StoreLike = {
  getState: () => {
    VectorEditor?: Record<
      string,
      {
        annotationVisibility?: AnnotationVisibilityState;
        caretPosition?: number;
        sequenceData?: {
          sequence?: string;
          circular?: boolean;
          features?: OveFeature[] | Record<string, OveFeature>;
          primers?: OveFeature[] | Record<string, OveFeature>;
        };
        selectionLayer?: { start?: number; end?: number };
      }
    >;
  };
  dispatch?: (action: Action<string>) => unknown;
  subscribe: (listener: () => void) => () => void;
};

type FeatureRow = {
  hiddenByType: boolean;
  id?: string;
  hidden: boolean;
  individuallyHidden: boolean;
  name: string;
  type: string;
  start: number;
  end: number;
  strand: number;
};

type NextAction = {
  actionId: string;
  icon: IconName;
  labelKey: string;
  reasonKey: string;
  reasonParams?: Record<string, number | string>;
  toolId: string;
};

type VisibilityActionCreator = (
  payload: string[],
  meta: { editorName: string },
) => Action<string>;
type ResetVisibilityActionCreator = (
  payload: undefined,
  meta: { editorName: string },
) => Action<string>;
type MetaActionCreator<Payload> = (
  payload: Payload,
  meta: { editorName: string },
) => Action<string>;

type EnzymeFilterOption = {
  label: string;
  value: string;
};
type MapLabelPresetBuilder = (options: {
  currentEnzymeOptions: EnzymeFilterOption[];
  emptyLabel: string;
  preset: "key_features" | "unique_cuts" | "all_enzymes" | "selected_only";
  restriction: Restriction;
  selectedNames: string[];
}) => {
  enzymeOptions: readonly EnzymeFilterOption[];
  labelVisibility: Readonly<Record<string, boolean>>;
};

const updateFilteredRestrictionEnzymes =
  filteredRestrictionEnzymesUpdate as unknown as MetaActionCreator<
    EnzymeFilterOption[]
  >;
const updateIsEnzymeFilterAnd =
  isEnzymeFilterAndUpdate as unknown as MetaActionCreator<boolean>;
const showAnnotationLayer =
  annotationVisibilityShow as unknown as MetaActionCreator<string>;
const hideAnnotationLayer =
  annotationVisibilityHide as unknown as MetaActionCreator<string>;
const showAnnotationLabel =
  annotationLabelVisibilityShow as unknown as MetaActionCreator<string>;
const hideAnnotationLabel =
  annotationLabelVisibilityHide as unknown as MetaActionCreator<string>;
const createMapLabelPreset =
  buildMapLabelPreset as unknown as MapLabelPresetBuilder;

const isSelectionControlEvent = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  Boolean(target.closest(".ibf-sidepanel__enz-select"));

type EnzymeSelectionContext = {
  end: number;
  length: number;
  start: number;
  wrapsOrigin: boolean;
};

type DigestFragment = {
  circular?: boolean;
  end: number;
  length: number;
  start: number;
};

type RestrictionDigestResult = {
  cutCount: number;
  fragments: DigestFragment[];
  sizes: number[];
};

type HighlightedCutSite = {
  enzymeName: string;
  position: number;
  siteIndex: number;
};

type CutSitePairDistance = {
  complement: number | null;
  first: number;
  second: number;
  shortest: number;
  span: number;
};

type CutSitePairSegment = {
  end: number;
  length: number;
  start: number;
};

type CutSitePairSelectionRange = {
  end: number;
  start: number;
};

const CUT_SITE_PAIR_SELECTION: EditorSelectionLayerOptions = {
  className: "clonebench-cutsite-pair-selection",
  color: "#f59e0b",
  hideCarets: true,
  style: {
    background: "rgba(245, 158, 11, 0.42)",
    fill: "rgba(245, 158, 11, 0.56)",
    opacity: 0.52,
  },
};

const CUT_SITE_POINT_SELECTION: EditorSelectionLayerOptions = {
  className: "clonebench-cutsite-point-selection",
  color: "#dc2626",
  customTitle: undefined,
};

const runRestrictionDigest = restrictionDigest as unknown as (
  seqLength: number,
  enzymeCuts: Array<{ name: string; positions: number[] }>,
  selectedNames: string[] | null | undefined,
  opts?: { circular?: boolean },
) => RestrictionDigestResult;

const seqOf = (store: StoreLike, editorName: string) => {
  const sd = store.getState()?.VectorEditor?.[editorName]?.sequenceData;
  return { sequence: sd?.sequence ?? "", circular: Boolean(sd?.circular) };
};

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const clampSequencePosition = (position: number, sequenceLength: number) =>
  Math.max(0, Math.min(sequenceLength - 1, Math.trunc(position)));

const selectionLength = (start: number, end: number, sequenceLength: number) =>
  start <= end ? end - start + 1 : sequenceLength - start + end + 1;

const formatBp = (value: number) => `${value.toLocaleString()} bp`;

const formatFragmentSizes = (sizes: number[]) => {
  const shown = sizes.slice(0, 6).map(formatBp).join(", ");
  return sizes.length > 6 ? `${shown}, ...` : shown || "-";
};

const cutSiteKey = (enzymeName: string, position: number, siteIndex: number) =>
  `${enzymeName}:${position}:${siteIndex}`;

const highlightedCutSiteKey = (site: HighlightedCutSite) =>
  cutSiteKey(site.enzymeName, site.position, site.siteIndex);

const nextHighlightedCutSites = (
  current: HighlightedCutSite[],
  nextSite: HighlightedCutSite,
  additive: boolean,
) => {
  if (!additive) return [nextSite];

  const nextKey = highlightedCutSiteKey(nextSite);
  if (current.some((site) => highlightedCutSiteKey(site) === nextKey)) {
    return current.filter((site) => highlightedCutSiteKey(site) !== nextKey);
  }
  return [...current, nextSite].slice(-2);
};

const runCutSitePairDistance = cutSitePairDistance as (
  sequenceLength: number,
  firstPosition: number,
  secondPosition: number,
  opts?: { circular?: boolean },
) => CutSitePairDistance | null;

const runCutSitePairSpanSegments = cutSitePairSpanSegments as (
  sequenceLength: number,
  firstPosition: number,
  secondPosition: number,
  opts?: { circular?: boolean },
) => CutSitePairSegment[];

const runCutSitePairSelectionRange = cutSitePairSelectionRange as (
  sequenceLength: number,
  firstPosition: number,
  secondPosition: number,
  opts?: { circular?: boolean },
) => CutSitePairSelectionRange | null;

const highlightedCutSiteLabel = (site: HighlightedCutSite) =>
  langFormat("sidepanel.enzymes.highlightedSite", {
    index: site.siteIndex + 1,
    name: site.enzymeName,
    position: site.position + 1,
  });

const highlightedCutPairLabel = (
  highlightedCutSites: HighlightedCutSite[],
  sequenceLength: number,
  circular: boolean,
) => {
  const [first, second] = highlightedCutSites;
  if (!first || !second || highlightedCutSites.length !== 2) return undefined;
  const distance = runCutSitePairDistance(
    sequenceLength,
    first.position,
    second.position,
    { circular },
  );
  if (!distance) return undefined;
  return langFormat(
    circular
      ? "sidepanel.enzymes.highlightPair.circular"
      : "sidepanel.enzymes.highlightPair.linear",
    {
      complement: formatBp(distance.complement ?? 0),
      first: highlightedCutSiteLabel(first),
      second: highlightedCutSiteLabel(second),
      span: formatBp(distance.span),
    },
  );
};

const fragmentRangeLabel = (
  fragment: DigestFragment,
  sequenceLength: number,
) => {
  if (fragment.length >= sequenceLength) {
    return langFormat("sidepanel.enzymes.fragmentMap.fullLength");
  }
  const start = fragment.start + 1;
  const end = fragment.end;
  return fragment.circular || fragment.end <= fragment.start
    ? `${start}-${end} ${langFormat("sidepanel.enzymes.fragmentMap.wrap")}`
    : `${start}-${end}`;
};

const FragmentMap = ({
  enzymeName,
  fragments,
  sequenceLength,
}: {
  enzymeName: string;
  fragments: DigestFragment[];
  sequenceLength: number;
}) => {
  const total = Math.max(1, sequenceLength);
  return (
    <div
      className="ibf-sidepanel__enz-fragment-map"
      role="img"
      aria-label={langFormat("sidepanel.enzymes.fragmentMapLabel", {
        count: fragments.length,
        name: enzymeName,
      })}
    >
      {fragments.map((fragment, index) => {
        const percent = (fragment.length / total) * 100;
        const label = langFormat("sidepanel.enzymes.fragmentSegmentLabel", {
          index: index + 1,
          range: fragmentRangeLabel(fragment, sequenceLength),
          size: formatBp(fragment.length),
        });
        return (
          <span
            key={`${fragment.start}:${fragment.end}:${index}`}
            className="ibf-sidepanel__enz-fragment-segment"
            style={{ flexGrow: Math.max(1, fragment.length) }}
            title={label}
          >
            {percent >= 14 ? <span>{formatBp(fragment.length)}</span> : null}
          </span>
        );
      })}
    </div>
  );
};

const FOCUSED_SITE_LIMIT = 80;

const FocusedEnzymeOverview = ({
  circular,
  digestResult,
  enzyme,
  highlightedCutSites,
  isCutSiteHighlighted,
  onClearCutSiteHighlights,
  onSelectCutSite,
  sequenceLength,
  status,
}: {
  circular: boolean;
  digestResult: RestrictionDigestResult;
  enzyme: Restriction["cutters"][number];
  highlightedCutSites: HighlightedCutSite[];
  isCutSiteHighlighted: (
    enzymeName: string,
    position: number,
    siteIndex: number,
  ) => boolean;
  onClearCutSiteHighlights: () => void;
  onSelectCutSite: (
    enzyme: Restriction["cutters"][number],
    position: number,
    siteIndex: number,
    additive: boolean,
  ) => void;
  sequenceLength: number;
  status: string;
}) => {
  const total = Math.max(1, sequenceLength);
  const visiblePositions = enzyme.positions.slice(0, FOCUSED_SITE_LIMIT);
  const omittedCount = Math.max(
    0,
    enzyme.positions.length - visiblePositions.length,
  );
  const pairLabel = highlightedCutPairLabel(
    highlightedCutSites,
    sequenceLength,
    circular,
  );
  const [firstHighlightedSite, secondHighlightedSite] = highlightedCutSites;
  const pairSpanSegments =
    firstHighlightedSite && secondHighlightedSite && pairLabel
      ? runCutSitePairSpanSegments(
          sequenceLength,
          firstHighlightedSite.position,
          secondHighlightedSite.position,
          { circular },
        )
      : [];
  return (
    <section
      className="ibf-sidepanel__enz-focus"
      aria-label={langFormat("sidepanel.enzymes.focusLabel", {
        name: enzyme.name,
      })}
    >
      <div className="ibf-sidepanel__enz-focus-head">
        <strong>{enzyme.name}</strong>
        <span>{status}</span>
      </div>
      <div
        className="ibf-sidepanel__enz-focus-track"
        role="img"
        aria-label={langFormat("sidepanel.enzymes.focusMapLabel", {
          count: enzyme.cutCount,
          name: enzyme.name,
        })}
      >
        {pairSpanSegments.map((segment, index) => (
          <span
            key={`${segment.start}:${segment.end}:${index}`}
            aria-hidden="true"
            className="ibf-sidepanel__enz-focus-span"
            style={{
              left: `${Math.max(0, Math.min(100, (segment.start / total) * 100))}%`,
              width: `${Math.max(0, Math.min(100, (segment.length / total) * 100))}%`,
            }}
            title={pairLabel}
          />
        ))}
        {visiblePositions.map((position, index) => (
          <button
            key={`${enzyme.name}-${position}-${index}`}
            type="button"
            className={`ibf-sidepanel__enz-focus-marker${
              isCutSiteHighlighted(enzyme.name, position, index)
                ? " is-highlighted"
                : ""
            }`}
            style={{
              left: `${Math.max(
                0,
                Math.min(100, ((position + 1) / total) * 100),
              )}%`,
            }}
            title={langFormat("sidepanel.enzymes.focusCutSiteLabel", {
              index: index + 1,
              name: enzyme.name,
              position: position + 1,
            })}
            aria-label={langFormat("sidepanel.enzymes.focusCutSiteLabel", {
              index: index + 1,
              name: enzyme.name,
              position: position + 1,
            })}
            aria-pressed={isCutSiteHighlighted(enzyme.name, position, index)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelectCutSite(enzyme, position, index, event.shiftKey);
              }
            }}
            onMouseDown={(event) => {
              event.preventDefault();
              onSelectCutSite(enzyme, position, index, event.shiftKey);
            }}
          />
        ))}
      </div>
      <div className="ibf-sidepanel__enz-focus-meta">
        <span>{langFormat("sidepanel.enzymes.focus.positions")}</span>
        <CutSiteButtons
          enzyme={enzyme}
          isCutSiteHighlighted={isCutSiteHighlighted}
          onSelectCutSite={onSelectCutSite}
        />
        <span>{langFormat("sidepanel.enzymes.focus.fragments")}</span>
        <strong>{formatFragmentSizes(digestResult.sizes)}</strong>
        {highlightedCutSites.length > 0 ? (
          <>
            <span>{langFormat("sidepanel.enzymes.highlighted")}</span>
            <strong className="ibf-sidepanel__enz-highlight-summary">
              {highlightedCutSites.map(highlightedCutSiteLabel).join(", ")}
              <button type="button" onClick={onClearCutSiteHighlights}>
                {langFormat("sidepanel.enzymes.clearHighlights")}
              </button>
            </strong>
          </>
        ) : null}
        {pairLabel ? (
          <>
            <span>{langFormat("sidepanel.enzymes.highlightPair")}</span>
            <strong className="ibf-sidepanel__enz-highlight-pair">
              {pairLabel}
            </strong>
          </>
        ) : null}
        {omittedCount > 0 ? (
          <>
            <span>{langFormat("sidepanel.enzymes.focus.more")}</span>
            <strong>
              {langFormat("sidepanel.enzymes.focus.moreValue", {
                count: omittedCount,
              })}
            </strong>
          </>
        ) : null}
      </div>
    </section>
  );
};

const CutSiteButtons = ({
  enzyme,
  isCutSiteHighlighted,
  onSelectCutSite,
}: {
  enzyme: Restriction["cutters"][number];
  isCutSiteHighlighted: (
    enzymeName: string,
    position: number,
    siteIndex: number,
  ) => boolean;
  onSelectCutSite: (
    enzyme: Restriction["cutters"][number],
    position: number,
    siteIndex: number,
    additive: boolean,
  ) => void;
}) => (
  <strong className="ibf-sidepanel__enz-cut-sites">
    {enzyme.positions.map((position, index) => (
      <button
        key={`${enzyme.name}-${position}-${index}`}
        type="button"
        className={
          isCutSiteHighlighted(enzyme.name, position, index)
            ? "is-highlighted"
            : ""
        }
        title={langFormat("sidepanel.enzymes.cutSiteButtonTitle", {
          index: index + 1,
          name: enzyme.name,
          position: position + 1,
        })}
        aria-label={langFormat("sidepanel.enzymes.cutSiteButtonTitle", {
          index: index + 1,
          name: enzyme.name,
          position: position + 1,
        })}
        aria-pressed={isCutSiteHighlighted(enzyme.name, position, index)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelectCutSite(enzyme, position, index, event.shiftKey);
          }
        }}
        onMouseDown={(event) => {
          event.preventDefault();
          onSelectCutSite(enzyme, position, index, event.shiftKey);
        }}
      >
        {position + 1}
      </button>
    ))}
  </strong>
);

const readEnzymeSelectionContext = (
  store: StoreLike,
  editorName: string,
): EnzymeSelectionContext | undefined => {
  const editorState = store.getState()?.VectorEditor?.[editorName];
  const sequenceLength = String(
    editorState?.sequenceData?.sequence ?? "",
  ).length;
  if (sequenceLength <= 0) return undefined;

  const selection = editorState?.selectionLayer;
  if (
    isFiniteNumber(selection?.start) &&
    isFiniteNumber(selection?.end) &&
    selection.start >= 0 &&
    selection.end >= 0
  ) {
    const start = clampSequencePosition(selection.start, sequenceLength);
    const end = clampSequencePosition(selection.end, sequenceLength);
    return {
      end,
      length: selectionLength(start, end, sequenceLength),
      start,
      wrapsOrigin: start > end,
    };
  }

  const caretPosition = editorState?.caretPosition;
  if (isFiniteNumber(caretPosition) && caretPosition >= 0) {
    const position = clampSequencePosition(caretPosition, sequenceLength);
    return {
      end: position,
      length: 1,
      start: position,
      wrapsOrigin: false,
    };
  }

  return undefined;
};

// Read sequenceData.features or sequenceData.primers (OVE stores either as an
// array or an id-keyed map) into a sorted, normalized row list.
const annotationList = (
  store: StoreLike,
  editorName: string,
  key: "features" | "primers",
): FeatureRow[] => {
  const editorState = store.getState()?.VectorEditor?.[editorName];
  const raw = editorState?.sequenceData?.[key];
  const entries: Array<[string | undefined, OveFeature]> = Array.isArray(raw)
    ? raw.map((feature) => [feature.id, feature])
    : (Object.entries(raw ?? {}) as Array<[string, OveFeature]>);
  const fallbackType = key === "primers" ? "primer" : "misc_feature";
  const hiddenById =
    key === "features"
      ? editorState?.annotationVisibility?.featureIndividualToHide
      : editorState?.annotationVisibility?.primerIndividualToHide;
  const hiddenByType =
    key === "features"
      ? editorState?.annotationVisibility?.featureTypesToHide
      : undefined;
  return entries
    .filter(([, f]) => Number.isFinite(f.start) && Number.isFinite(f.end))
    .map(([entryId, f]) => {
      const id = f.id ?? entryId;
      const type = f.type || fallbackType;
      const individuallyHidden = Boolean(id && hiddenById?.[id]);
      const typeHidden = Boolean(hiddenByType?.[type]);
      return {
        hiddenByType: typeHidden,
        id,
        hidden: individuallyHidden || typeHidden,
        individuallyHidden,
        name: f.name?.trim() || langFormat("sidepanel.features.unnamed"),
        type,
        start: f.start as number,
        end: f.end as number,
        strand: f.strand ?? (f.forward === false ? -1 : 1),
      };
    })
    .sort((a, b) => a.start - b.start);
};

const toggleAnnotationVisibility = (
  store: StoreLike,
  editorName: string,
  kind: "features" | "primers",
  row: FeatureRow,
) => {
  if (!row.id || !store.dispatch) return;
  if (kind === "features") {
    if (row.hiddenByType) {
      store.dispatch(
        (showFeatureTypes as VisibilityActionCreator)([row.type], {
          editorName,
        }),
      );
      return;
    }
    const action = row.individuallyHidden
      ? showFeatureIndividual
      : hideFeatureIndividual;
    store.dispatch(
      (action as VisibilityActionCreator)([row.id], { editorName }),
    );
    return;
  }
  const action = row.hidden ? showPrimerIndividual : hidePrimerIndividual;
  store.dispatch((action as VisibilityActionCreator)([row.id], { editorName }));
};

const toggleFeatureTypeVisibility = (
  store: StoreLike,
  editorName: string,
  type: string,
  hidden: boolean,
) => {
  if (!store.dispatch) return;
  const action = hidden ? showFeatureTypes : hideFeatureTypes;
  store.dispatch((action as VisibilityActionCreator)([type], { editorName }));
};

const resetFeatureVisibility = (store: StoreLike, editorName: string) => {
  if (!store.dispatch) return;
  store.dispatch(
    (resetFeatureTypesToHide as ResetVisibilityActionCreator)(undefined, {
      editorName,
    }),
  );
  store.dispatch(
    (resetFeatureIndividualToHide as ResetVisibilityActionCreator)(undefined, {
      editorName,
    }),
  );
};

const togglePrimerRowsVisibility = (
  store: StoreLike,
  editorName: string,
  rows: FeatureRow[],
  hidden: boolean,
) => {
  if (!store.dispatch) return;
  const ids = rows.flatMap((row) => (row.id ? [row.id] : []));
  if (ids.length === 0) return;
  const action = hidden ? showPrimerIndividual : hidePrimerIndividual;
  store.dispatch((action as VisibilityActionCreator)(ids, { editorName }));
};

const resetPrimerVisibility = (store: StoreLike, editorName: string) => {
  if (!store.dispatch) return;
  store.dispatch(
    (resetPrimerIndividualToHide as ResetVisibilityActionCreator)(undefined, {
      editorName,
    }),
  );
};

const formatMass = (da: number): string => {
  if (da >= 1e6) return `${(da / 1e6).toFixed(2)} MDa`;
  if (da >= 1e3) return `${(da / 1e3).toFixed(1)} kDa`;
  return `${Math.round(da)} Da`;
};

const formatRange = (start: number, end: number): string =>
  `${start + 1}–${end + 1}`;

const annotationLength = (row: FeatureRow): number =>
  Math.max(0, row.end - row.start + 1);

const annotationStrandLabel = (row: FeatureRow): string =>
  langFormat(
    row.strand === -1
      ? "sidepanel.annotations.strand.reverse"
      : "sidepanel.annotations.strand.forward",
  );

const annotationDetail = (row: FeatureRow): string =>
  langFormat("sidepanel.annotations.detail", {
    length: annotationLength(row),
    strand: annotationStrandLabel(row),
  });

const annotationRowTitle = (row: FeatureRow): string =>
  langFormat("sidepanel.annotations.rowTitle", {
    name: row.name,
    type: row.type,
    range: formatRange(row.start, row.end),
    length: annotationLength(row),
    strand: annotationStrandLabel(row),
  });

const annotationStatusKey = (row: FeatureRow): string => {
  if (row.hiddenByType) return "sidepanel.annotations.status.hiddenByType";
  if (row.hidden) return "sidepanel.annotations.status.hidden";
  return "sidepanel.annotations.status.visible";
};

const AnnotationInfoCard = ({
  id,
  kind,
  row,
}: {
  id: string;
  kind: "features" | "primers";
  row: FeatureRow;
}) => (
  <div id={id} className="ibf-sidepanel__annotation-info" role="tooltip">
    <div className="ibf-sidepanel__annotation-info-head">
      <strong>{row.name}</strong>
      <span>
        {langFormat(
          kind === "features"
            ? "sidepanel.annotations.kind.feature"
            : "sidepanel.annotations.kind.primer",
        )}
      </span>
    </div>
    <dl>
      <div>
        <dt>{langFormat("sidepanel.annotations.meta.type")}</dt>
        <dd>{row.type}</dd>
      </div>
      <div>
        <dt>{langFormat("sidepanel.annotations.meta.range")}</dt>
        <dd>{formatRange(row.start, row.end)}</dd>
      </div>
      <div>
        <dt>{langFormat("sidepanel.annotations.meta.length")}</dt>
        <dd>
          {langFormat("sidepanel.annotations.meta.lengthValue", {
            length: annotationLength(row),
          })}
        </dd>
      </div>
      <div>
        <dt>{langFormat("sidepanel.annotations.meta.strand")}</dt>
        <dd>{annotationStrandLabel(row)}</dd>
      </div>
      <div>
        <dt>{langFormat("sidepanel.annotations.meta.status")}</dt>
        <dd>{langFormat(annotationStatusKey(row))}</dd>
      </div>
    </dl>
  </div>
);

// Subscribe to the editor store, recomputing `read()` (debounced) on change.
// `enabled` lets a tab compute only while it is visible.
const useLiveStore = <T,>(
  store: StoreLike,
  editorName: string,
  read: () => T,
  enabled: boolean,
  delay: number,
): T | undefined => {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    const update = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setValue(read()), delay);
    };
    setValue(read()); // compute immediately on enable
    const unsubscribe = store.subscribe(update);
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
    // read is recreated each render; store/editorName/enabled drive recompute.
  }, [store, editorName, enabled, delay]);
  return value;
};

const Stat = ({
  label,
  value,
  onClick,
}: {
  label: string;
  value: string;
  onClick?: () => void;
}) =>
  onClick ? (
    <button
      type="button"
      className="ibf-sidepanel__stat ibf-sidepanel__stat--action"
      onClick={onClick}
      title={langFormat("sidepanel.orfs.view")}
    >
      <span className="ibf-sidepanel__stat-label">{label}</span>
      <span className="ibf-sidepanel__stat-value">
        {value}
        <Icon icon="chevron-right" size={13} />
      </span>
    </button>
  ) : (
    <div className="ibf-sidepanel__stat">
      <span className="ibf-sidepanel__stat-label">{label}</span>
      <span className="ibf-sidepanel__stat-value">{value}</span>
    </div>
  );

const AnalysisTab = ({
  summary,
  commonFeatureCandidates,
  nextActions,
  onAutoAnnotate,
  onOpenFull,
  onOpenClonePlan,
  onOpenPrimerDesign,
  onDrillOrfs,
  onOpenTool,
  onSelectRange,
}: {
  summary: AnalysisSummary;
  commonFeatureCandidates: FeatureRow[] | undefined;
  nextActions: NextAction[] | undefined;
  onAutoAnnotate: () => void;
  onOpenFull: () => void;
  onOpenClonePlan: () => void;
  onOpenPrimerDesign: () => void;
  onDrillOrfs: () => void;
  onOpenTool: (toolId: string) => void;
  onSelectRange: (start: number, end: number) => void;
}) => (
  <>
    <div className="ibf-sidepanel__stats">
      <Stat
        label={langFormat("analysis.length")}
        value={`${summary.length} bp`}
      />
      <Stat
        label={langFormat("analysis.mw")}
        value={formatMass(summary.dsDa)}
      />
      <Stat label={langFormat("analysis.gc")} value={`${summary.gcPercent}%`} />
      <Stat
        label={langFormat("analysis.orfs")}
        value={String(summary.orfCount)}
        onClick={summary.orfCount > 0 ? onDrillOrfs : undefined}
      />
    </div>
    <div
      className="ibf-sidepanel__workflow-actions"
      aria-label={langFormat("sidepanel.designActions")}
    >
      <Button small icon="annotation" onClick={onAutoAnnotate}>
        {langFormat("sidepanel.action.annotate")}
      </Button>
      <Button small icon="git-branch" onClick={onOpenClonePlan}>
        {langFormat("sidepanel.action.clone")}
      </Button>
      <Button small icon="lab-test" onClick={onOpenPrimerDesign}>
        {langFormat("sidepanel.action.primers")}
      </Button>
    </div>
    <CommonFeaturePreview
      candidates={commonFeatureCandidates}
      onAutoAnnotate={onAutoAnnotate}
      onSelectRange={onSelectRange}
    />
    <NextActions actions={nextActions} onOpenTool={onOpenTool} />
    <Button
      fill
      icon="calculator"
      className="ibf-sidepanel__full"
      onClick={onOpenFull}
    >
      {langFormat("sidepanel.fullAnalysis")}
    </Button>
  </>
);

const NextActions = ({
  actions,
  onOpenTool,
}: {
  actions: NextAction[] | undefined;
  onOpenTool: (toolId: string) => void;
}) => {
  const rows = actions ?? [];
  return (
    <div className="ibf-sidepanel__next">
      <div className="ibf-sidepanel__next-head">
        <span>{langFormat("sidepanel.next.title")}</span>
      </div>
      {actions === undefined ? (
        <div className="ibf-sidepanel__next-empty">…</div>
      ) : rows.length === 0 ? (
        <div className="ibf-sidepanel__next-empty">
          {langFormat("sidepanel.next.none")}
        </div>
      ) : (
        <div className="ibf-sidepanel__next-list">
          {rows.map((action) => (
            <button
              type="button"
              key={action.actionId}
              className="ibf-sidepanel__next-row"
              onClick={() => onOpenTool(action.toolId)}
            >
              <Icon icon={action.icon} size={14} />
              <span className="ibf-sidepanel__next-copy">
                <strong>{langFormat(action.labelKey)}</strong>
                <span>
                  {langFormat(action.reasonKey, action.reasonParams ?? {})}
                </span>
              </span>
              <Icon icon="chevron-right" size={13} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const CommonFeaturePreview = ({
  candidates,
  onAutoAnnotate,
  onSelectRange,
}: {
  candidates: FeatureRow[] | undefined;
  onAutoAnnotate: () => void;
  onSelectRange: (start: number, end: number) => void;
}) => {
  const rows = candidates ?? [];
  const hiddenCount = Math.max(0, rows.length - 3);
  return (
    <div className="ibf-sidepanel__common-features">
      <div className="ibf-sidepanel__common-head">
        <span>{langFormat("sidepanel.commonFeatures.title")}</span>
        <strong>
          {candidates === undefined
            ? "…"
            : langFormat("sidepanel.commonFeatures.count", {
                count: rows.length,
              })}
        </strong>
      </div>
      {candidates === undefined ? (
        <div className="ibf-sidepanel__common-empty">…</div>
      ) : rows.length === 0 ? (
        <div className="ibf-sidepanel__common-empty">
          {langFormat("sidepanel.commonFeatures.none")}
        </div>
      ) : (
        <>
          <div className="ibf-sidepanel__common-list">
            {rows.slice(0, 3).map((feature) => (
              <button
                type="button"
                key={`${feature.name}-${feature.start}-${feature.end}-${feature.strand}`}
                className="ibf-sidepanel__common-row"
                onClick={() => onSelectRange(feature.start, feature.end)}
                title={langFormat("sidepanel.jumpTo")}
              >
                <span
                  className="ibf-sidepanel__feat-swatch"
                  style={{ background: colorOfType(feature.type) }}
                  aria-hidden="true"
                />
                <span className="ibf-sidepanel__common-name">
                  {feature.name}
                </span>
                <span className="ibf-sidepanel__common-meta">
                  {feature.strand === -1 ? "−" : "+"} ·{" "}
                  {formatRange(feature.start, feature.end)}
                </span>
              </button>
            ))}
          </div>
          <div className="ibf-sidepanel__common-actions">
            {hiddenCount > 0 ? (
              <span>
                {langFormat("sidepanel.commonFeatures.more", {
                  count: hiddenCount,
                })}
              </span>
            ) : null}
            <Button
              small
              minimal
              icon="add"
              onClick={onAutoAnnotate}
              className="ibf-sidepanel__common-add"
            >
              {langFormat("sidepanel.commonFeatures.add")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

const EnzymesTab = ({
  store,
  editorName,
  restriction,
  selectionContext,
  onClearSelection,
  onSelectRange,
  onOpenDigest,
}: {
  store: StoreLike;
  editorName: string;
  restriction: Restriction | null | undefined;
  selectionContext: EnzymeSelectionContext | undefined;
  onClearSelection: () => void;
  onSelectRange: (
    start: number,
    end: number,
    options?: EditorSelectionLayerOptions,
  ) => void;
  onOpenDigest: (initialEnzymes?: string[]) => void;
}) => {
  type EnzymeSet = "snapgene" | "all" | "uniqueDual" | "typeIis" | "blunt";
  type EnzymeResultMode = "cutters" | "noncutters";
  type EnzymeSort = "cuts" | "name" | "position" | "distance";
  type EnzymeSiteDisplay = "numbers" | "lines";
  type EnzymeVisibility = "shown" | "hidden" | "all";
  type MapLabelPreset =
    | "key_features"
    | "unique_cuts"
    | "all_enzymes"
    | "selected_only";
  const [query, setQuery] = useState("");
  const [enzymeSet, setEnzymeSet] = useState<EnzymeSet>("snapgene");
  const [resultMode, setResultMode] = useState<EnzymeResultMode>("cutters");
  const [siteDisplay, setSiteDisplay] = useState<EnzymeSiteDisplay>("numbers");
  const [scope, setScope] = useState<"all" | "unique" | "multi">("all");
  const [sort, setSort] = useState<EnzymeSort>("cuts");
  const [visibility, setVisibility] = useState<EnzymeVisibility>("shown");
  const [expandedEnzymes, setExpandedEnzymes] = useState<Set<string>>(
    () => new Set(),
  );
  const [focusedEnzyme, setFocusedEnzyme] = useState<string | undefined>();
  const [pinnedEnzyme, setPinnedEnzyme] = useState<string | undefined>();
  const [highlightedCutSites, setHighlightedCutSites] = useState<
    HighlightedCutSite[]
  >([]);
  const highlightedCutSitesRef = useRef<HighlightedCutSite[]>([]);
  const [mapEnzymesVisible, setMapEnzymesVisible] = useState(true);
  const [mapLabelPreset, setMapLabelPreset] =
    useState<MapLabelPreset>("unique_cuts");
  const [hiddenEnzymes, setHiddenEnzymes] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedEnzymes, setSelectedEnzymes] = useState<Set<string>>(
    () => new Set(),
  );
  const sequenceLength = Math.max(1, restriction?.sequenceLength ?? 1);
  const canSortByDistance =
    Boolean(selectionContext) && resultMode === "cutters";
  const mapVisibleEnzymes: Restriction["cutters"] = restriction
    ? (visibleEnzymesForMap(restriction, {
        enzymeSet,
        hiddenNames: hiddenEnzymes,
        query,
        resultMode,
        scope,
      }) as Restriction["cutters"])
    : [];
  const mapVisibleEnzymeCount = mapVisibleEnzymes.filter(
    (enzyme) => enzyme.cutCount > 0,
  ).length;
  useEffect(() => {
    if (sort === "distance" && !canSortByDistance) {
      setSort(resultMode === "cutters" ? "position" : "name");
    }
  }, [canSortByDistance, resultMode, sort]);
  useEffect(() => {
    setFocusedEnzyme(undefined);
    setPinnedEnzyme(undefined);
    setExpandedEnzymes(new Set());
    setSelectedEnzymes(new Set());
  }, [enzymeSet, query, resultMode, scope, visibility]);
  useEffect(() => {
    highlightedCutSitesRef.current = highlightedCutSites;
  }, [highlightedCutSites]);
  useEffect(() => {
    if (!restriction || !store.dispatch) return;
    const dispatch = store.dispatch;
    const meta = { editorName };
    const filterOptions = enzymeMapFilterOptions(restriction, {
      emptyLabel: langFormat("sidepanel.enzymes.map.none"),
      enzymeSet,
      hiddenNames: hiddenEnzymes,
      query,
      resultMode,
      scope,
      visibility,
    });
    const labelPreset = createMapLabelPreset({
      currentEnzymeOptions: filterOptions,
      emptyLabel: langFormat("sidepanel.enzymes.map.none"),
      preset: mapLabelPreset,
      restriction,
      selectedNames: [...selectedEnzymes],
    });
    dispatch(
      updateFilteredRestrictionEnzymes([...labelPreset.enzymeOptions], meta),
    );
    dispatch(updateIsEnzymeFilterAnd(false, meta));
    dispatch(
      (mapEnzymesVisible ? showAnnotationLayer : hideAnnotationLayer)(
        "cutsites",
        meta,
      ),
    );
    Object.entries(labelPreset.labelVisibility).forEach(
      ([layer, isVisible]) => {
        dispatch(
          (isVisible ? showAnnotationLabel : hideAnnotationLabel)(layer, meta),
        );
      },
    );
  }, [
    editorName,
    enzymeSet,
    hiddenEnzymes,
    mapEnzymesVisible,
    mapLabelPreset,
    query,
    restriction,
    resultMode,
    scope,
    selectedEnzymes,
    store,
    visibility,
  ]);
  if (restriction === undefined) {
    return <div className="ibf-sidepanel__note">…</div>;
  }
  if (restriction === null) {
    return (
      <div className="ibf-sidepanel__note">
        {langFormat("sidepanel.enzymes.unavailable")}
      </div>
    );
  }
  const setMatches = (enzyme: Restriction["cutters"][number]) => {
    return enzymeMatchesPanelSet(enzyme, { enzymeSet, resultMode });
  };
  const overhangLabel = (enzyme: Restriction["cutters"][number]) => {
    if (enzyme.overhang === "blunt") {
      return langFormat("sidepanel.enzymes.overhang.blunt");
    }
    return langFormat("sidepanel.enzymes.overhang.sticky", {
      overhang: enzyme.overhang,
    });
  };
  const cutGeometryLabel = (enzyme: Restriction["cutters"][number]) => {
    if (enzyme.cutStyle === "outside") {
      return langFormat("sidepanel.enzymes.cutGeometry.outside", {
        top: enzyme.cutTop - enzyme.length,
        bottom: enzyme.cutBottom - enzyme.length,
      });
    }
    return langFormat("sidepanel.enzymes.cutGeometry.inside", {
      top: enzyme.cutTop,
      bottom: enzyme.cutBottom,
    });
  };
  const statusLabel = (enzyme: Restriction["cutters"][number]) => {
    if (enzyme.cutCount === 0) {
      return langFormat("sidepanel.enzymes.detail.status.noncutter");
    }
    if (enzyme.cutCount === 1) {
      return langFormat("sidepanel.enzymes.detail.status.unique");
    }
    return langFormat("sidepanel.enzymes.detail.status.multi", {
      count: enzyme.cutCount,
    });
  };
  const selectionLabel = () => {
    if (!selectionContext) return "";
    if (selectionContext.length <= 1) {
      return langFormat("sidepanel.enzymes.selection.point", {
        position: selectionContext.start + 1,
      });
    }
    if (selectionContext.wrapsOrigin) {
      return langFormat("sidepanel.enzymes.selection.wrap", {
        end: selectionContext.end + 1,
        start: selectionContext.start + 1,
      });
    }
    return langFormat("sidepanel.enzymes.selection.range", {
      end: selectionContext.end + 1,
      start: selectionContext.start + 1,
    });
  };
  const circularDistance = (a: number, b: number) => {
    const delta = Math.abs(a - b);
    return Math.min(delta, sequenceLength - delta);
  };
  const positionInsideSelection = (position: number) => {
    if (!selectionContext) return false;
    if (selectionContext.length <= 1)
      return position === selectionContext.start;
    if (selectionContext.wrapsOrigin) {
      return (
        position >= selectionContext.start || position <= selectionContext.end
      );
    }
    return (
      position >= selectionContext.start && position <= selectionContext.end
    );
  };
  const distanceFromSelection = (position: number) => {
    if (!selectionContext) return Number.MAX_SAFE_INTEGER;
    if (positionInsideSelection(position)) return 0;
    return Math.min(
      circularDistance(position, selectionContext.start),
      circularDistance(position, selectionContext.end),
    );
  };
  const enzymeDistanceFromSelection = (
    enzyme: Restriction["cutters"][number],
  ) =>
    selectionContext && enzyme.positions.length > 0
      ? Math.min(...enzyme.positions.map(distanceFromSelection))
      : Number.MAX_SAFE_INTEGER;
  const enzymeDigest = (enzyme: Restriction["cutters"][number]) =>
    runRestrictionDigest(
      restriction.sequenceLength,
      [{ name: enzyme.name, positions: enzyme.positions }],
      [enzyme.name],
      { circular: restriction.circular },
    );
  const toggleHidden = (name: string) => {
    setHiddenEnzymes((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };
  const toggleSelected = (name: string) => {
    setSelectedEnzymes((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };
  const isCutSiteHighlighted = (
    enzymeName: string,
    position: number,
    siteIndex: number,
  ) =>
    highlightedCutSites.some(
      (site) =>
        site.enzymeName === enzymeName &&
        site.position === position &&
        site.siteIndex === siteIndex,
    );
  const syncCutSiteSelectionLayer = (nextSites: HighlightedCutSite[]) => {
    if (nextSites.length === 0) {
      onClearSelection();
      return;
    }
    if (nextSites.length === 2) {
      const first = nextSites[0];
      const second = nextSites[1];
      if (!first || !second) return;
      const selectionRange = runCutSitePairSelectionRange(
        sequenceLength,
        first.position,
        second.position,
        { circular: restriction.circular },
      );
      const pairLabel = highlightedCutPairLabel(
        nextSites,
        sequenceLength,
        restriction.circular,
      );
      if (selectionRange) {
        onSelectRange(selectionRange.start, selectionRange.end, {
          ...CUT_SITE_PAIR_SELECTION,
          customTitle: pairLabel,
        });
        return;
      }
    }

    const [site] = nextSites;
    if (site) {
      onSelectRange(site.position, site.position, {
        ...CUT_SITE_POINT_SELECTION,
        customTitle: highlightedCutSiteLabel(site),
      });
    }
  };
  const selectCutSite = (
    enzyme: Restriction["cutters"][number],
    position: number,
    siteIndex: number,
    additive: boolean,
  ) => {
    setFocusedEnzyme(enzyme.name);
    setPinnedEnzyme(enzyme.name);
    const nextSites = nextHighlightedCutSites(
      highlightedCutSitesRef.current,
      {
        enzymeName: enzyme.name,
        position,
        siteIndex,
      },
      additive,
    );
    highlightedCutSitesRef.current = nextSites;
    setHighlightedCutSites(nextSites);
    syncCutSiteSelectionLayer(nextSites);
  };
  const clearCutSiteHighlights = () => {
    highlightedCutSitesRef.current = [];
    setHighlightedCutSites([]);
    onClearSelection();
  };
  const q = query.trim().toLowerCase();
  const activeRows =
    resultMode === "noncutters" ? restriction.nonCutters : restriction.cutters;
  const activeCount = activeRows.length;
  const hiddenCount = activeRows.filter((enzyme) =>
    hiddenEnzymes.has(enzyme.name),
  ).length;
  const displayedEnzymes = activeRows
    .filter((enzyme) => {
      const isHidden = hiddenEnzymes.has(enzyme.name);
      if (!setMatches(enzyme)) return false;
      if (resultMode === "cutters") {
        if (scope === "unique" && enzyme.cutCount !== 1) return false;
        if (scope === "multi" && enzyme.cutCount <= 1) return false;
      }
      if (visibility === "shown" && isHidden) return false;
      if (visibility === "hidden" && !isHidden) return false;
      if (!q) return true;
      return (
        enzyme.name.toLowerCase().includes(q) ||
        enzyme.site.toLowerCase().includes(q) ||
        enzyme.overhang.toLowerCase().includes(q) ||
        String(enzyme.cutCount).includes(q) ||
        enzyme.positions.some((position) => String(position + 1).includes(q))
      );
    })
    .sort((a, b) => {
      const firstA = a.positions[0] ?? Number.MAX_SAFE_INTEGER;
      const firstB = b.positions[0] ?? Number.MAX_SAFE_INTEGER;
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "position") {
        return firstA - firstB || a.name.localeCompare(b.name);
      }
      if (sort === "distance") {
        return (
          enzymeDistanceFromSelection(a) - enzymeDistanceFromSelection(b) ||
          firstA - firstB ||
          a.name.localeCompare(b.name)
        );
      }
      return a.cutCount - b.cutCount || a.name.localeCompare(b.name);
    });
  const focusedCutter =
    resultMode === "cutters"
      ? (displayedEnzymes.find((enzyme) => enzyme.name === focusedEnzyme) ??
        displayedEnzymes.find((enzyme) => enzyme.name === pinnedEnzyme) ??
        displayedEnzymes.find((enzyme) => expandedEnzymes.has(enzyme.name)) ??
        (displayedEnzymes.length === 1 ? displayedEnzymes[0] : undefined))
      : undefined;
  const focusedDigestResult =
    focusedCutter && focusedCutter.cutCount > 0
      ? enzymeDigest(focusedCutter)
      : undefined;
  const digestSeedNames = highlightedCutSites.length
    ? Array.from(new Set(highlightedCutSites.map((site) => site.enzymeName)))
    : focusedCutter
      ? [focusedCutter.name]
      : [];
  const visibleCutterNames =
    resultMode === "cutters"
      ? displayedEnzymes
          .filter((enzyme) => enzyme.cutCount > 0)
          .map((enzyme) => enzyme.name)
      : [];
  const canSelectRows = resultMode === "cutters" && visibility !== "hidden";
  const selectableVisibleCutterNames = canSelectRows
    ? displayedEnzymes
        .filter(
          (enzyme) => enzyme.cutCount > 0 && !hiddenEnzymes.has(enzyme.name),
        )
        .map((enzyme) => enzyme.name)
    : [];
  const selectedVisibleCutterNames = selectableVisibleCutterNames.filter(
    (name) => selectedEnzymes.has(name),
  );
  const expandedVisibleCount = visibleCutterNames.filter((name) =>
    expandedEnzymes.has(name),
  ).length;
  const hideableVisibleCutterNames = visibleCutterNames.filter(
    (name) => !hiddenEnzymes.has(name),
  );
  const canExpandVisible = visibleCutterNames.length > 0;
  const canHideVisible = hideableVisibleCutterNames.length > 0;
  const canToggleMapEnzymes = restriction.cutterCount > 0;
  const canHideSelected = selectedVisibleCutterNames.length > 0;
  const allVisibleExpanded =
    canExpandVisible && expandedVisibleCount === visibleCutterNames.length;
  const setVisibleExpanded = (expanded: boolean) => {
    setExpandedEnzymes((current) => {
      const next = new Set(current);
      visibleCutterNames.forEach((name) => {
        if (expanded) next.add(name);
        else next.delete(name);
      });
      return next;
    });
    const nextFocused = expanded ? visibleCutterNames[0] : undefined;
    setFocusedEnzyme(nextFocused);
    setPinnedEnzyme(nextFocused);
  };
  const hideVisibleOnMap = () => {
    if (!canHideVisible) return;
    setHiddenEnzymes((current) => {
      const next = new Set(current);
      hideableVisibleCutterNames.forEach((name) => next.add(name));
      return next;
    });
    if (visibility === "shown") setVisibility("hidden");
    setFocusedEnzyme(undefined);
    setPinnedEnzyme(undefined);
  };
  const hideSelectedOnMap = () => {
    if (!canHideSelected) return;
    setHiddenEnzymes((current) => {
      const next = new Set(current);
      selectedVisibleCutterNames.forEach((name) => next.add(name));
      return next;
    });
    if (visibility === "shown") setVisibility("hidden");
    setSelectedEnzymes(new Set());
    setFocusedEnzyme(undefined);
    setPinnedEnzyme(undefined);
  };
  return (
    <div className="ibf-sidepanel__enz">
      <div
        className="ibf-sidepanel__map-label-presets"
        role="group"
        aria-label={langFormat("sidepanel.enzymes.labelPreset")}
      >
        {(
          [
            ["key_features", "sidepanel.enzymes.labelPreset.keyFeatures"],
            ["unique_cuts", "sidepanel.enzymes.labelPreset.uniqueCuts"],
            ["all_enzymes", "sidepanel.enzymes.labelPreset.allEnzymes"],
            ["selected_only", "sidepanel.enzymes.labelPreset.selectedOnly"],
          ] as const
        ).map(([preset, labelKey]) => (
          <button
            key={preset}
            type="button"
            className={mapLabelPreset === preset ? "is-active" : undefined}
            aria-pressed={mapLabelPreset === preset}
            title={
              preset === "selected_only" && selectedEnzymes.size === 0
                ? langFormat("sidepanel.enzymes.labelPreset.selectedEmpty")
                : langFormat(labelKey)
            }
            onClick={() => setMapLabelPreset(preset)}
          >
            {langFormat(labelKey)}
          </button>
        ))}
      </div>
      <div className="ibf-sidepanel__enz-tools">
        <InputGroup
          small
          leftIcon="search"
          value={query}
          placeholder={langFormat("sidepanel.enzymes.search")}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            setQuery(event.currentTarget.value)
          }
        />
        <select
          className="ibf-sidepanel__enz-filter ibf-sidepanel__enz-set"
          value={enzymeSet}
          aria-label={langFormat("sidepanel.enzymes.set")}
          title={langFormat("sidepanel.enzymes.set")}
          onChange={(event) =>
            setEnzymeSet(event.currentTarget.value as EnzymeSet)
          }
        >
          <option value="snapgene">
            {langFormat("sidepanel.enzymes.set.snapgene")}
          </option>
          <option value="all">{langFormat("sidepanel.enzymes.set.all")}</option>
          <option value="uniqueDual">
            {langFormat("sidepanel.enzymes.set.uniqueDual")}
          </option>
          <option value="typeIis">
            {langFormat("sidepanel.enzymes.set.typeIis")}
          </option>
          <option value="blunt">
            {langFormat("sidepanel.enzymes.set.blunt")}
          </option>
        </select>
        <select
          className="ibf-sidepanel__enz-filter ibf-sidepanel__enz-result"
          value={resultMode}
          aria-label={langFormat("sidepanel.enzymes.result")}
          title={langFormat("sidepanel.enzymes.result")}
          onChange={(event) => {
            const next = event.currentTarget.value as EnzymeResultMode;
            setResultMode(next);
            if (next === "noncutters") {
              setEnzymeSet("all");
              setScope("all");
              if (sort === "distance") setSort("name");
            }
          }}
        >
          <option value="cutters">
            {langFormat("sidepanel.enzymes.result.cutters")}
          </option>
          <option value="noncutters">
            {langFormat("sidepanel.enzymes.result.noncutters")}
          </option>
        </select>
        <div
          className="ibf-sidepanel__enz-display"
          role="group"
          aria-label={langFormat("sidepanel.enzymes.display")}
        >
          <button
            type="button"
            className={siteDisplay === "numbers" ? "is-active" : ""}
            aria-pressed={siteDisplay === "numbers"}
            onClick={() => setSiteDisplay("numbers")}
          >
            {langFormat("sidepanel.enzymes.display.numbers")}
          </button>
          <button
            type="button"
            className={siteDisplay === "lines" ? "is-active" : ""}
            aria-pressed={siteDisplay === "lines"}
            onClick={() => setSiteDisplay("lines")}
          >
            {langFormat("sidepanel.enzymes.display.lines")}
          </button>
        </div>
        <select
          className="ibf-sidepanel__enz-filter"
          value={scope}
          aria-label={langFormat("sidepanel.enzymes.scope")}
          title={langFormat("sidepanel.enzymes.scope")}
          disabled={resultMode === "noncutters"}
          onChange={(event) =>
            setScope(event.currentTarget.value as "all" | "unique" | "multi")
          }
        >
          <option value="all">
            {langFormat("sidepanel.enzymes.scope.all")}
          </option>
          <option value="unique">
            {langFormat("sidepanel.enzymes.scope.unique")}
          </option>
          <option value="multi">
            {langFormat("sidepanel.enzymes.scope.multi")}
          </option>
        </select>
        <select
          className="ibf-sidepanel__enz-filter"
          value={sort}
          aria-label={langFormat("sidepanel.enzymes.sort")}
          title={langFormat(
            canSortByDistance
              ? "sidepanel.enzymes.sort"
              : "sidepanel.enzymes.sort.distanceUnavailable",
          )}
          onChange={(event) => {
            const next = event.currentTarget.value as EnzymeSort;
            if (next === "distance" && !canSortByDistance) return;
            setSort(next);
          }}
        >
          <option value="cuts">
            {langFormat("sidepanel.enzymes.sort.cuts")}
          </option>
          <option value="name">
            {langFormat("sidepanel.enzymes.sort.name")}
          </option>
          <option value="position">
            {langFormat("sidepanel.enzymes.sort.position")}
          </option>
          <option value="distance" disabled={!canSortByDistance}>
            {langFormat("sidepanel.enzymes.sort.distance")}
          </option>
        </select>
        <select
          className="ibf-sidepanel__enz-filter ibf-sidepanel__enz-visibility"
          value={visibility}
          aria-label={langFormat("sidepanel.enzymes.visibility")}
          title={langFormat("sidepanel.enzymes.visibility")}
          onChange={(event) =>
            setVisibility(event.currentTarget.value as EnzymeVisibility)
          }
        >
          <option value="shown">
            {langFormat("sidepanel.enzymes.visibility.shown")}
          </option>
          <option value="hidden">
            {langFormat("sidepanel.enzymes.visibility.hidden")}
          </option>
          <option value="all">
            {langFormat("sidepanel.enzymes.visibility.all")}
          </option>
        </select>
      </div>
      <div className="ibf-sidepanel__enz-summary">
        {langFormat("analysis.restriction.summary", {
          cutters: restriction.cutterCount,
          unique: restriction.uniqueCount,
          none: restriction.nonCutterCount,
        })}
        {displayedEnzymes.length !== activeCount
          ? ` · ${langFormat("sidepanel.enzymes.filtered", {
              count: displayedEnzymes.length,
            })}`
          : ""}
        {hiddenCount > 0
          ? ` · ${langFormat("sidepanel.enzymes.hidden", {
              count: hiddenCount,
            })}`
          : ""}
        {mapEnzymesVisible && canToggleMapEnzymes
          ? ` · ${langFormat("sidepanel.enzymes.map.visible", {
              count: mapVisibleEnzymeCount,
            })}`
          : ""}
        {!mapEnzymesVisible && canToggleMapEnzymes
          ? ` · ${langFormat("sidepanel.enzymes.map.hidden")}`
          : ""}
        {sort === "distance" && selectionContext
          ? ` · ${langFormat("sidepanel.enzymes.distanceFrom", {
              selection: selectionLabel(),
            })}`
          : ""}
      </div>
      {focusedCutter && focusedDigestResult ? (
        <FocusedEnzymeOverview
          circular={restriction.circular}
          digestResult={focusedDigestResult}
          enzyme={focusedCutter}
          highlightedCutSites={highlightedCutSites}
          isCutSiteHighlighted={isCutSiteHighlighted}
          onClearCutSiteHighlights={clearCutSiteHighlights}
          onSelectCutSite={selectCutSite}
          sequenceLength={restriction.sequenceLength}
          status={statusLabel(focusedCutter)}
        />
      ) : null}
      {hiddenCount > 0 ||
      canExpandVisible ||
      canHideVisible ||
      canToggleMapEnzymes ||
      canSelectRows ? (
        <div className="ibf-sidepanel__enz-actions">
          {canToggleMapEnzymes ? (
            <Button
              small
              minimal
              icon={mapEnzymesVisible ? "eye-open" : "eye-off"}
              aria-pressed={mapEnzymesVisible}
              aria-label={langFormat(
                mapEnzymesVisible
                  ? "sidepanel.enzymes.map.hideAll"
                  : "sidepanel.enzymes.map.showAll",
              )}
              title={langFormat(
                mapEnzymesVisible
                  ? "sidepanel.enzymes.map.hideAll"
                  : "sidepanel.enzymes.map.showAll",
              )}
              onClick={() => setMapEnzymesVisible((current) => !current)}
            >
              {langFormat(
                mapEnzymesVisible
                  ? "sidepanel.enzymes.map.hideAll"
                  : "sidepanel.enzymes.map.showAll",
              )}
            </Button>
          ) : null}
          {canExpandVisible ? (
            <Button
              small
              minimal
              icon={allVisibleExpanded ? "chevron-up" : "chevron-down"}
              aria-label={langFormat(
                allVisibleExpanded
                  ? "sidepanel.enzymes.collapseVisible"
                  : "sidepanel.enzymes.expandVisible",
              )}
              title={langFormat(
                allVisibleExpanded
                  ? "sidepanel.enzymes.collapseVisible"
                  : "sidepanel.enzymes.expandVisible",
              )}
              onClick={() => setVisibleExpanded(!allVisibleExpanded)}
            >
              {langFormat(
                allVisibleExpanded
                  ? "sidepanel.enzymes.collapseVisible"
                  : "sidepanel.enzymes.expandVisible",
              )}
            </Button>
          ) : null}
          {canHideVisible ? (
            <Button
              small
              minimal
              icon="eye-off"
              aria-label={langFormat("sidepanel.enzymes.hideVisible", {
                count: hideableVisibleCutterNames.length,
              })}
              title={langFormat("sidepanel.enzymes.hideVisible", {
                count: hideableVisibleCutterNames.length,
              })}
              onClick={hideVisibleOnMap}
            >
              {langFormat("sidepanel.enzymes.hideVisible", {
                count: hideableVisibleCutterNames.length,
              })}
            </Button>
          ) : null}
          {canSelectRows ? (
            <div
              className="ibf-sidepanel__enz-selection-actions"
              aria-label={langFormat("sidepanel.enzymes.selectionActions")}
            >
              <span>
                {langFormat("sidepanel.enzymes.selected", {
                  count: selectedVisibleCutterNames.length,
                })}
              </span>
              <Button
                small
                minimal
                disabled={!canHideSelected}
                icon="eye-off"
                aria-label={langFormat("sidepanel.enzymes.hideSelected", {
                  count: selectedVisibleCutterNames.length,
                })}
                title={langFormat("sidepanel.enzymes.hideSelected", {
                  count: selectedVisibleCutterNames.length,
                })}
                onClick={hideSelectedOnMap}
              />
              <Button
                small
                minimal
                disabled={selectedVisibleCutterNames.length === 0}
                icon="cross"
                aria-label={langFormat("sidepanel.enzymes.clearSelected")}
                title={langFormat("sidepanel.enzymes.clearSelected")}
                onClick={() => setSelectedEnzymes(new Set())}
              />
            </div>
          ) : null}
          {hiddenCount > 0 ? (
            <Button
              small
              minimal
              icon="eye-open"
              aria-label={langFormat("sidepanel.enzymes.restoreHidden", {
                count: hiddenCount,
              })}
              title={langFormat("sidepanel.enzymes.restoreHidden", {
                count: hiddenCount,
              })}
              onClick={() => {
                setHiddenEnzymes(new Set());
                setVisibility("shown");
              }}
            >
              {langFormat("sidepanel.enzymes.restoreHidden", {
                count: hiddenCount,
              })}
            </Button>
          ) : null}
        </div>
      ) : null}
      <Button
        fill
        small
        icon="exchange"
        className="ibf-sidepanel__digest-btn"
        onClick={() => onOpenDigest(digestSeedNames)}
      >
        {langFormat("digest.title")}
      </Button>
      {displayedEnzymes.length === 0 ? (
        <div className="ibf-sidepanel__note">
          {langFormat("sidepanel.enzymes.noMatches")}
        </div>
      ) : (
        <div className="ibf-sidepanel__enz-list">
          {displayedEnzymes.map((e) => {
            const isHidden = hiddenEnzymes.has(e.name);
            const isNonCutter = e.cutCount === 0;
            const isSelectable = canSelectRows && !isHidden && !isNonCutter;
            const isSelected = isSelectable && selectedEnzymes.has(e.name);
            const isExpanded = expandedEnzymes.has(e.name);
            const isFocused = focusedCutter?.name === e.name;
            const linePositions = e.positions.slice(0, 40);
            const selectionDistance =
              sort === "distance" && !isNonCutter
                ? enzymeDistanceFromSelection(e)
                : undefined;
            const digestResult = !isNonCutter ? enzymeDigest(e) : undefined;
            const detailId = `ibf-enz-detail-${e.name.replace(/[^a-z0-9_-]/gi, "-")}`;
            const rowTitle = isNonCutter
              ? langFormat("sidepanel.enzymes.noncutterRowTitle", {
                  name: e.name,
                  endType: overhangLabel(e),
                  site: e.site,
                })
              : langFormat("sidepanel.enzymes.rowTitle", {
                  name: e.name,
                  count: e.cutCount,
                  endType: overhangLabel(e),
                  positions: formatPositions(e.positions),
                  site: e.site,
                });
            const toggleEnzymeInfo = (altKey: boolean) => {
              if (altKey) {
                setVisibleExpanded(!allVisibleExpanded);
                return;
              }
              setExpandedEnzymes((current) => {
                const next = new Set(current);
                if (isExpanded) next.delete(e.name);
                else next.add(e.name);
                return next;
              });
              setPinnedEnzyme(isExpanded || isNonCutter ? undefined : e.name);
              setFocusedEnzyme(isExpanded || isNonCutter ? undefined : e.name);
            };
            return (
              <div
                key={e.name}
                className={`ibf-sidepanel__enz-row${canSelectRows ? " has-selection" : ""}${e.cutCount === 1 ? " is-unique" : ""}${isNonCutter ? " is-noncutter" : ""}${isHidden ? " is-hidden" : ""}${isFocused ? " is-focused" : ""}${isSelected ? " is-selected" : ""}`}
                onBlurCapture={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) {
                    setFocusedEnzyme(undefined);
                  }
                }}
                onFocusCapture={(event) => {
                  if (isSelectionControlEvent(event.target)) return;
                  setFocusedEnzyme(isNonCutter ? undefined : e.name);
                }}
                onMouseEnter={(event) => {
                  if (isSelectionControlEvent(event.target)) return;
                  setFocusedEnzyme(isNonCutter ? undefined : e.name);
                }}
                onMouseLeave={() => {
                  setFocusedEnzyme((current) =>
                    current === e.name ? undefined : current,
                  );
                }}
              >
                {canSelectRows ? (
                  <button
                    type="button"
                    className="ibf-sidepanel__enz-select"
                    role="checkbox"
                    aria-checked={isSelected}
                    disabled={!isSelectable}
                    aria-label={langFormat("sidepanel.enzymes.selectRow", {
                      name: e.name,
                    })}
                    title={langFormat("sidepanel.enzymes.selectRow", {
                      name: e.name,
                    })}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (isSelectable) toggleSelected(e.name);
                    }}
                    onMouseDown={(event) => event.stopPropagation()}
                  >
                    <span className="ibf-sidepanel__enz-select-box" aria-hidden>
                      {isSelected ? <Icon icon="tick" size={10} /> : null}
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ibf-sidepanel__enz-main"
                  disabled={isNonCutter}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    const p = e.positions[0];
                    if (p !== undefined) selectCutSite(e, p, 0, event.shiftKey);
                  }}
                  onMouseDown={(event) => {
                    if (isNonCutter) return;
                    const p = e.positions[0];
                    if (p !== undefined) selectCutSite(e, p, 0, event.shiftKey);
                  }}
                  title={rowTitle}
                  aria-label={rowTitle}
                >
                  <div className="ibf-sidepanel__enz-head">
                    <span className="ibf-sidepanel__enz-name">{e.name}</span>
                    <span className="ibf-sidepanel__enz-cuts">
                      {e.cutCount}×
                    </span>
                  </div>
                  <div className="ibf-sidepanel__enz-pos">
                    {isNonCutter ? (
                      langFormat("sidepanel.enzymes.noncutter")
                    ) : siteDisplay === "lines" ? (
                      <span
                        className="ibf-sidepanel__enz-linebar"
                        role="img"
                        aria-label={langFormat("sidepanel.enzymes.linesLabel", {
                          count: e.cutCount,
                          name: e.name,
                        })}
                      >
                        {linePositions.map((position, index) => (
                          <span
                            key={`${e.name}-${position}-${index}`}
                            style={{
                              left: `${Math.max(
                                0,
                                Math.min(
                                  100,
                                  ((position + 1) / sequenceLength) * 100,
                                ),
                              )}%`,
                            }}
                          />
                        ))}
                      </span>
                    ) : (
                      formatPositions(e.positions)
                    )}
                  </div>
                  <div className="ibf-sidepanel__enz-meta">
                    <span>{e.site}</span>
                    <span>{overhangLabel(e)}</span>
                    {e.cutStyle === "outside" ? (
                      <span>{langFormat("sidepanel.enzymes.typeIis")}</span>
                    ) : null}
                    {!isNonCutter ? (
                      <span
                        className={`ibf-sidepanel__enz-map-state${
                          isHidden ? " is-hidden" : ""
                        }`}
                      >
                        {langFormat(
                          isHidden
                            ? "sidepanel.enzymes.state.hiddenFromMap"
                            : "sidepanel.enzymes.state.onMap",
                        )}
                      </span>
                    ) : null}
                    {selectionDistance !== undefined &&
                    selectionDistance < Number.MAX_SAFE_INTEGER ? (
                      <span className="ibf-sidepanel__enz-distance">
                        {langFormat("sidepanel.enzymes.distanceBp", {
                          distance: selectionDistance,
                        })}
                      </span>
                    ) : null}
                  </div>
                </button>
                <Button
                  small
                  minimal
                  className="ibf-sidepanel__enz-info-btn"
                  icon={isExpanded ? "chevron-up" : "info-sign"}
                  title={langFormat("sidepanel.enzymes.info")}
                  aria-label={langFormat("sidepanel.enzymes.info")}
                  aria-expanded={isExpanded}
                  aria-controls={detailId}
                  onClick={(event) => {
                    if (event.detail !== 0) return;
                    toggleEnzymeInfo(event.altKey);
                  }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    toggleEnzymeInfo(event.altKey);
                  }}
                />
                <Button
                  small
                  minimal
                  className="ibf-sidepanel__enz-visibility-btn"
                  icon={isHidden ? "eye-open" : "eye-off"}
                  title={langFormat(
                    isHidden
                      ? "sidepanel.enzymes.show"
                      : "sidepanel.enzymes.hide",
                  )}
                  aria-label={langFormat(
                    isHidden
                      ? "sidepanel.enzymes.show"
                      : "sidepanel.enzymes.hide",
                  )}
                  aria-pressed={!isHidden}
                  onClick={() => toggleHidden(e.name)}
                />
                {isExpanded ? (
                  <div id={detailId} className="ibf-sidepanel__enz-detail">
                    <div>
                      <span>{langFormat("sidepanel.enzymes.detail.site")}</span>
                      <strong>{e.site}</strong>
                    </div>
                    <div>
                      <span>
                        {langFormat("sidepanel.enzymes.detail.status")}
                      </span>
                      <strong>{statusLabel(e)}</strong>
                    </div>
                    <div>
                      <span>
                        {langFormat("sidepanel.enzymes.detail.positions")}
                      </span>
                      {isNonCutter ? (
                        <strong>
                          {langFormat("sidepanel.enzymes.noncutter")}
                        </strong>
                      ) : (
                        <CutSiteButtons
                          enzyme={e}
                          isCutSiteHighlighted={isCutSiteHighlighted}
                          onSelectCutSite={selectCutSite}
                        />
                      )}
                    </div>
                    {digestResult ? (
                      <>
                        <FragmentMap
                          enzymeName={e.name}
                          fragments={digestResult.fragments}
                          sequenceLength={restriction.sequenceLength}
                        />
                        <div>
                          <span>
                            {langFormat("sidepanel.enzymes.detail.fragments")}
                          </span>
                          <strong>
                            {langFormat(
                              "sidepanel.enzymes.detail.fragmentsValue",
                              { count: digestResult.fragments.length },
                            )}
                          </strong>
                        </div>
                        <div>
                          <span>
                            {langFormat("sidepanel.enzymes.detail.largest")}
                          </span>
                          <strong>
                            {digestResult.sizes[0]
                              ? formatBp(digestResult.sizes[0])
                              : "-"}
                          </strong>
                        </div>
                        <div className="ibf-sidepanel__enz-detail-fragments">
                          <span>
                            {langFormat(
                              "sidepanel.enzymes.detail.fragmentSizes",
                            )}
                          </span>
                          <strong>
                            {formatFragmentSizes(digestResult.sizes)}
                          </strong>
                        </div>
                      </>
                    ) : null}
                    <div>
                      <span>{langFormat("sidepanel.enzymes.detail.end")}</span>
                      <strong>{overhangLabel(e)}</strong>
                    </div>
                    <div>
                      <span>
                        {langFormat("sidepanel.enzymes.detail.geometry")}
                      </span>
                      <strong>{cutGeometryLabel(e)}</strong>
                    </div>
                    <div>
                      <span>{langFormat("sidepanel.enzymes.detail.type")}</span>
                      <strong>
                        {e.cutStyle === "outside"
                          ? langFormat("sidepanel.enzymes.typeIis")
                          : langFormat(
                              "sidepanel.enzymes.detail.type.standard",
                            )}
                      </strong>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// Shared by the Features and Primers tabs — same row layout, different labels.
const ANNOTATION_SORTS = [
  { id: "position", labelKey: "sidepanel.annotations.sort.position" },
  { id: "name", labelKey: "sidepanel.annotations.sort.name" },
  { id: "type", labelKey: "sidepanel.annotations.sort.type" },
  { id: "strand", labelKey: "sidepanel.annotations.sort.strand" },
] as const;
type AnnotationSort = (typeof ANNOTATION_SORTS)[number]["id"];

const compareAnnotationRows = (
  sort: AnnotationSort,
  a: FeatureRow,
  b: FeatureRow,
): number => {
  const byPosition =
    a.start - b.start ||
    a.end - b.end ||
    a.name.localeCompare(b.name) ||
    a.type.localeCompare(b.type);
  if (sort === "position") return byPosition;
  if (sort === "name") return a.name.localeCompare(b.name) || byPosition;
  if (sort === "type") return a.type.localeCompare(b.type) || byPosition;
  return b.strand - a.strand || byPosition;
};

const AnnotationTab = ({
  rows,
  noneKey,
  countKey,
  kind,
  onSelectRange,
  onResetFeatureVisibility,
  onResetPrimerVisibility,
  onToggleFeatureType,
  onTogglePrimerRows,
  onToggleVisibility,
}: {
  rows: FeatureRow[] | undefined;
  noneKey: string;
  countKey: string;
  kind: "features" | "primers";
  onSelectRange: (start: number, end: number) => void;
  onResetFeatureVisibility?: () => void;
  onResetPrimerVisibility?: () => void;
  onToggleFeatureType?: (type: string, hidden: boolean) => void;
  onTogglePrimerRows?: (rows: FeatureRow[], hidden: boolean) => void;
  onToggleVisibility: (kind: "features" | "primers", row: FeatureRow) => void;
}) => {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sort, setSort] = useState<AnnotationSort>("position");
  const [compact, setCompact] = useState(false);
  const types = useMemo(
    () =>
      [...new Set((rows ?? []).map((row) => row.type).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b),
      ),
    [rows],
  );
  const visibleRows = useMemo(() => {
    if (!rows) return undefined;
    const q = query.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (typeFilter !== "all" && row.type !== typeFilter) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.type.toLowerCase().includes(q) ||
        String(row.start + 1).includes(q) ||
        String(row.end + 1).includes(q)
      );
    });
    return filtered.sort((a, b) => compareAnnotationRows(sort, a, b));
  }, [query, rows, sort, typeFilter]);
  const selectedFeatureType =
    kind === "features" && typeFilter !== "all" ? typeFilter : undefined;
  const selectedFeatureTypeRows = useMemo(
    () =>
      selectedFeatureType
        ? (rows ?? []).filter((row) => row.type === selectedFeatureType)
        : [],
    [rows, selectedFeatureType],
  );
  const selectedFeatureTypeHidden =
    selectedFeatureTypeRows.length > 0 &&
    selectedFeatureTypeRows.every((row) => row.hiddenByType);
  const hiddenFeatureCount =
    kind === "features" ? (rows ?? []).filter((row) => row.hidden).length : 0;
  const hiddenPrimerCount =
    kind === "primers" ? (rows ?? []).filter((row) => row.hidden).length : 0;

  if (rows === undefined) {
    return <div className="ibf-sidepanel__note">…</div>;
  }
  if (rows.length === 0) {
    return <div className="ibf-sidepanel__note">{langFormat(noneKey)}</div>;
  }
  const displayedRows = visibleRows ?? rows;
  const hiddenDisplayedRowCount = displayedRows.filter(
    (row) => row.hidden,
  ).length;
  const actionableDisplayedRows = displayedRows.filter((row) => row.id);
  const displayedRowsHidden =
    actionableDisplayedRows.length > 0 &&
    actionableDisplayedRows.every((row) => row.hidden);
  return (
    <div className="ibf-sidepanel__feat">
      <div className="ibf-sidepanel__annotation-tools">
        <InputGroup
          small
          leftIcon="search"
          value={query}
          placeholder={langFormat("sidepanel.annotations.search")}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            setQuery(event.currentTarget.value)
          }
        />
        <select
          className="ibf-sidepanel__annotation-filter ibf-sidepanel__annotation-filter--type"
          value={typeFilter}
          aria-label={langFormat("sidepanel.annotations.type")}
          title={langFormat("sidepanel.annotations.type")}
          onChange={(event) => setTypeFilter(event.currentTarget.value)}
        >
          <option value="all">{langFormat("sidepanel.annotations.all")}</option>
          {types.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
        <select
          className="ibf-sidepanel__annotation-filter ibf-sidepanel__annotation-filter--sort"
          value={sort}
          aria-label={langFormat("sidepanel.annotations.sort")}
          title={langFormat("sidepanel.annotations.sort")}
          onChange={(event) =>
            setSort(event.currentTarget.value as AnnotationSort)
          }
        >
          {ANNOTATION_SORTS.map((item) => (
            <option key={item.id} value={item.id}>
              {langFormat(item.labelKey)}
            </option>
          ))}
        </select>
        <Button
          small
          minimal
          className="ibf-sidepanel__annotation-toggle"
          icon={compact ? "list" : "properties"}
          active={compact}
          title={langFormat("sidepanel.annotations.compact")}
          aria-label={langFormat("sidepanel.annotations.compact")}
          onClick={() => setCompact((value) => !value)}
        />
      </div>
      {kind === "features" ? (
        <div className="ibf-sidepanel__annotation-bulk">
          <Button
            small
            minimal
            icon={selectedFeatureTypeHidden ? "eye-open" : "eye-off"}
            disabled={!selectedFeatureType}
            onClick={() => {
              if (selectedFeatureType) {
                onToggleFeatureType?.(
                  selectedFeatureType,
                  selectedFeatureTypeHidden,
                );
              }
            }}
          >
            {selectedFeatureType
              ? langFormat(
                  selectedFeatureTypeHidden
                    ? "sidepanel.annotations.showType"
                    : "sidepanel.annotations.hideType",
                  { type: selectedFeatureType },
                )
              : langFormat("sidepanel.annotations.chooseType")}
          </Button>
          {hiddenFeatureCount > 0 ? (
            <Button
              small
              minimal
              icon="reset"
              onClick={onResetFeatureVisibility}
            >
              {langFormat("sidepanel.annotations.resetHidden", {
                count: hiddenFeatureCount,
              })}
            </Button>
          ) : null}
        </div>
      ) : kind === "primers" ? (
        <div className="ibf-sidepanel__annotation-bulk">
          <Button
            small
            minimal
            icon={displayedRowsHidden ? "eye-open" : "eye-off"}
            disabled={actionableDisplayedRows.length === 0}
            onClick={() =>
              onTogglePrimerRows?.(actionableDisplayedRows, displayedRowsHidden)
            }
          >
            {displayedRowsHidden
              ? langFormat("sidepanel.annotations.showMatchedPrimers", {
                  count: actionableDisplayedRows.length,
                })
              : langFormat("sidepanel.annotations.hideMatchedPrimers", {
                  count: actionableDisplayedRows.length,
                })}
          </Button>
          {hiddenPrimerCount > 0 ? (
            <Button
              small
              minimal
              icon="reset"
              onClick={onResetPrimerVisibility}
            >
              {langFormat("sidepanel.annotations.resetHidden", {
                count: hiddenPrimerCount,
              })}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="ibf-sidepanel__enz-summary">
        {langFormat(countKey, { count: rows.length })}
        {displayedRows.length !== rows.length
          ? ` · ${langFormat("sidepanel.annotations.filtered", {
              count: displayedRows.length,
            })}`
          : ""}
        {hiddenDisplayedRowCount > 0
          ? ` · ${langFormat("sidepanel.annotations.hidden", {
              count: hiddenDisplayedRowCount,
            })}`
          : ""}
      </div>
      {displayedRows.length === 0 ? (
        <div className="ibf-sidepanel__note">
          {langFormat("sidepanel.annotations.noMatches")}
        </div>
      ) : (
        <div className="ibf-sidepanel__enz-list">
          {displayedRows.map((f, i) => {
            const infoId = `ibf-annotation-info-${kind}-${i}`;
            return (
              <div
                key={`${f.name}-${f.start}-${f.end}-${i}`}
                className={`ibf-sidepanel__feat-row ibf-sidepanel__feat-row--annotation${compact ? " is-compact" : ""}${f.hidden ? " is-hidden" : ""}`}
              >
                <button
                  type="button"
                  className="ibf-sidepanel__feat-main"
                  onClick={() => onSelectRange(f.start, f.end)}
                  title={annotationRowTitle(f)}
                  aria-describedby={infoId}
                >
                  <div className="ibf-sidepanel__enz-head">
                    <span className="ibf-sidepanel__enz-name">
                      <span
                        className="ibf-sidepanel__feat-swatch"
                        style={{ background: colorOfType(f.type) }}
                        aria-hidden="true"
                      />
                      {f.name}
                    </span>
                    <span className="ibf-sidepanel__feat-strand">
                      {f.strand === -1 ? "−" : "+"}
                    </span>
                  </div>
                  <div className="ibf-sidepanel__feat-meta">
                    <span className="ibf-sidepanel__feat-type">{f.type}</span>
                    <span className="ibf-sidepanel__enz-pos">
                      {f.start + 1}–{f.end + 1}
                    </span>
                  </div>
                  <span className="ibf-sidepanel__feat-detail">
                    {annotationDetail(f)}
                  </span>
                </button>
                <Button
                  small
                  minimal
                  className="ibf-sidepanel__feat-visibility"
                  icon={f.hidden ? "eye-open" : "eye-off"}
                  disabled={!f.id}
                  title={langFormat(
                    f.hiddenByType
                      ? "sidepanel.annotations.showTypeOnMap"
                      : f.hidden
                        ? "sidepanel.annotations.showOnMap"
                        : "sidepanel.annotations.hideOnMap",
                  )}
                  aria-label={langFormat(
                    f.hiddenByType
                      ? "sidepanel.annotations.showTypeOnMap"
                      : f.hidden
                        ? "sidepanel.annotations.showOnMap"
                        : "sidepanel.annotations.hideOnMap",
                  )}
                  aria-pressed={!f.hidden}
                  onClick={() => onToggleVisibility(kind, f)}
                />
                <AnnotationInfoCard id={infoId} kind={kind} row={f} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// One open reading frame in FORWARD-strand 0-based half-open [start, end)
// coordinates, as returned by findOrfs().
type OrfRow = {
  start: number;
  end: number;
  strand: number;
  frame: number;
  lengthNt: number;
  lengthAa: number;
  protein: string;
};

const ORF_SORTS = [
  { id: "length", labelKey: "sidepanel.orfs.sort.length" },
  { id: "position", labelKey: "sidepanel.orfs.sort.position" },
  { id: "strand", labelKey: "sidepanel.orfs.sort.strand" },
  { id: "mw", labelKey: "sidepanel.orfs.sort.mw" },
  { id: "pi", labelKey: "sidepanel.orfs.sort.pi" },
] as const;
type OrfSort = (typeof ORF_SORTS)[number]["id"];

type OrfViewRow = OrfRow & {
  molecularWeight: number;
  pI: number;
  gravy: number;
  rangeLabel: string;
  wrapsOrigin: boolean;
};

const formatPi = (value: number): string =>
  value > 0 ? value.toFixed(1) : "—";

const formatOrfRange = (
  orf: OrfRow,
): { label: string; wrapsOrigin: boolean } => {
  if (orf.end > orf.start) {
    return { label: `${orf.start + 1}–${orf.end}`, wrapsOrigin: false };
  }
  const sequenceLength = orf.start + orf.lengthNt - orf.end;
  const left = `${orf.start + 1}–${sequenceLength}`;
  const right = orf.end > 0 ? `, 1–${orf.end}` : "";
  return { label: `${left}${right}`, wrapsOrigin: true };
};

const enrichOrf = (orf: OrfRow): OrfViewRow => {
  const stats = proteinStats(orf.protein);
  const range = formatOrfRange(orf);
  return {
    ...orf,
    molecularWeight: stats.molecularWeight,
    pI: stats.isoelectricPoint,
    gravy: stats.gravy,
    rangeLabel: range.label,
    wrapsOrigin: range.wrapsOrigin,
  };
};

const compareOrfs = (sort: OrfSort, a: OrfViewRow, b: OrfViewRow): number => {
  const byPosition = a.start - b.start || b.lengthAa - a.lengthAa;
  if (sort === "position") return byPosition;
  if (sort === "strand") return b.strand - a.strand || byPosition;
  if (sort === "mw") return b.molecularWeight - a.molecularWeight || byPosition;
  if (sort === "pi") return b.pI - a.pI || byPosition;
  return b.lengthAa - a.lengthAa || byPosition;
};

// ORF tab: every ORF (≥ 30 aa) as a clickable, sortable row. Rows jump to the
// inclusive span [start, end - 1] because onSelectRange (OVE selectionLayer)
// uses inclusive coordinates while findOrfs reports a half-open `end`.
const OrfTab = ({
  rows,
  onSelectRange,
}: {
  rows: OrfRow[] | undefined;
  onSelectRange: (start: number, end: number) => void;
}) => {
  const [sort, setSort] = useState<OrfSort>("length");
  const [query, setQuery] = useState("");
  if (rows === undefined) {
    return <div className="ibf-sidepanel__note">…</div>;
  }
  if (rows.length === 0) {
    return (
      <div className="ibf-sidepanel__note">
        {langFormat("sidepanel.orfs.none")}
      </div>
    );
  }
  const q = query.trim().toLowerCase();
  const displayedRows = rows
    .map(enrichOrf)
    .filter((orf) => {
      if (!q) return true;
      return (
        String(orf.lengthAa).includes(q) ||
        String(orf.frame + 1).includes(q) ||
        orf.rangeLabel.includes(q) ||
        orf.protein.toLowerCase().includes(q) ||
        (orf.strand === -1 ? "reverse" : "forward").includes(q)
      );
    })
    .sort((a, b) => compareOrfs(sort, a, b));
  return (
    <div className="ibf-sidepanel__feat">
      <div className="ibf-sidepanel__orf-tools">
        <InputGroup
          small
          leftIcon="search"
          value={query}
          placeholder={langFormat("sidepanel.orfs.search")}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            setQuery(event.currentTarget.value)
          }
        />
        <select
          className="ibf-sidepanel__orf-filter"
          value={sort}
          aria-label={langFormat("sidepanel.orfs.sortLabel")}
          title={langFormat("sidepanel.orfs.sortLabel")}
          onChange={(event) => setSort(event.currentTarget.value as OrfSort)}
        >
          {ORF_SORTS.map((s) => (
            <option key={s.id} value={s.id}>
              {langFormat(s.labelKey)}
            </option>
          ))}
        </select>
      </div>
      <div className="ibf-sidepanel__enz-summary">
        {langFormat("sidepanel.orfs.count", { count: rows.length })}
        {displayedRows.length !== rows.length
          ? ` · ${langFormat("sidepanel.orfs.filtered", {
              count: displayedRows.length,
            })}`
          : ""}
      </div>
      {displayedRows.length === 0 ? (
        <div className="ibf-sidepanel__note">
          {langFormat("sidepanel.orfs.noMatches")}
        </div>
      ) : (
        <div className="ibf-sidepanel__enz-list">
          {displayedRows.map((o, i) => {
            const rowTitle = langFormat("sidepanel.orfs.rowTitle", {
              aa: o.lengthAa,
              range: o.rangeLabel,
              frame: o.frame + 1,
              mass: formatMass(o.molecularWeight),
              pi: formatPi(o.pI),
            });
            return (
              <button
                type="button"
                key={`${o.strand}-${o.start}-${o.lengthNt}-${i}`}
                className="ibf-sidepanel__feat-row"
                onClick={() => onSelectRange(o.start, Math.max(0, o.end - 1))}
                title={rowTitle}
                aria-label={rowTitle}
              >
                <div className="ibf-sidepanel__enz-head">
                  <span className="ibf-sidepanel__enz-name">
                    {langFormat("sidepanel.orfs.aa", { aa: o.lengthAa })}
                  </span>
                  <span className="ibf-sidepanel__feat-strand">
                    {o.strand === -1 ? "−" : "+"}
                  </span>
                </div>
                <div className="ibf-sidepanel__feat-meta">
                  <span className="ibf-sidepanel__feat-type">
                    {langFormat("sidepanel.orfs.frame", { frame: o.frame + 1 })}
                  </span>
                  <span className="ibf-sidepanel__enz-pos">{o.rangeLabel}</span>
                </div>
                <div className="ibf-sidepanel__orf-props">
                  <span>{formatMass(o.molecularWeight)}</span>
                  <span>
                    {langFormat("sidepanel.orfs.pi", { pi: formatPi(o.pI) })}
                  </span>
                  {o.wrapsOrigin ? (
                    <span>{langFormat("sidepanel.orfs.wrapsOrigin")}</span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const ResultTrackTray = ({
  focusedId,
  onClear,
  onFocus,
  onRemove,
  onRerun,
  onToggle,
  tracks,
}: {
  focusedId?: string | null;
  onClear?: () => void;
  onFocus?: (id: string) => void;
  onRemove?: (id: string) => void;
  onRerun?: (id: string) => void;
  onToggle?: (id: string) => void;
  tracks: ToolResultTrack[];
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  if (!tracks.length) return null;
  const parameterLabel = (key: string) => {
    const localized = langFormat(`sidepanel.results.param.${key}`);
    return localized === "Not has key" ? key : localized;
  };
  const parameterValue = (key: string, value: boolean | number | string) =>
    key === "circular" && typeof value === "boolean"
      ? langFormat(value ? "library.topo.circular" : "library.topo.linear")
      : typeof value === "boolean"
        ? langFormat(
            value
              ? "sidepanel.results.value.yes"
              : "sidepanel.results.value.no",
          )
        : String(value);
  const provenanceToolName = (provenance: ToolRunProvenance) => {
    const tool = findToolJs(provenance.toolId) as {
      id: string;
      label: string;
    } | null;
    return tool ? toolLabel(tool) : provenance.toolId;
  };
  return (
    <section
      className="ibf-sidepanel__result-tray"
      aria-label={langFormat("sidepanel.results.title")}
    >
      <div className="ibf-sidepanel__result-head">
        <span>
          {langFormat("sidepanel.results.count", { count: tracks.length })}
        </span>
        <Button
          minimal
          small
          onClick={onClear}
          text={langFormat("sidepanel.results.clear")}
        />
      </div>
      <div className="ibf-sidepanel__result-list">
        {tracks.map((track) => {
          const expanded = expandedId === track.id;
          const provenance = track.provenance;
          return (
            <div className="ibf-sidepanel__result-item" key={track.id}>
              <div
                className={`ibf-sidepanel__result-row${track.visible ? "" : " is-hidden"}${
                  track.contextStatus && track.contextStatus !== "current"
                    ? ` is-${track.contextStatus}`
                    : ""
                }${focusedId === track.id ? " is-focused" : ""}`}
              >
                <button
                  type="button"
                  className="ibf-sidepanel__result-focus"
                  onClick={() => onFocus?.(track.id)}
                  title={track.label}
                >
                  <span
                    className="ibf-sidepanel__result-swatch"
                    style={{ background: track.color }}
                  />
                  <span className="ibf-sidepanel__result-label">
                    {track.label}
                  </span>
                  {track.contextStatus && track.contextStatus !== "current" ? (
                    <span className="ibf-sidepanel__result-status">
                      {langFormat(
                        `sidepanel.results.status.${track.contextStatus}`,
                      )}
                    </span>
                  ) : null}
                  <span className="ibf-sidepanel__result-range">
                    {track.start + 1}–{track.end + 1}
                    {track.start > track.end ? " ↻" : ""}
                  </span>
                </button>
                <Button
                  minimal
                  small
                  icon="info-sign"
                  active={expanded}
                  onClick={() => setExpandedId(expanded ? null : track.id)}
                  title={langFormat("sidepanel.results.details")}
                  aria-label={langFormat("sidepanel.results.details")}
                />
                {track.contextStatus === "stale" && provenance ? (
                  <Button
                    minimal
                    small
                    icon="repeat"
                    onClick={() => onRerun?.(track.id)}
                    title={langFormat("sidepanel.results.rerun")}
                    aria-label={langFormat("sidepanel.results.rerun")}
                  />
                ) : (
                  <Button
                    minimal
                    small
                    disabled={
                      Boolean(track.contextStatus) &&
                      track.contextStatus !== "current"
                    }
                    icon={track.visible ? "eye-open" : "eye-off"}
                    onClick={() => onToggle?.(track.id)}
                    title={langFormat(
                      track.visible
                        ? "sidepanel.results.hide"
                        : "sidepanel.results.show",
                    )}
                    aria-label={langFormat(
                      track.visible
                        ? "sidepanel.results.hide"
                        : "sidepanel.results.show",
                    )}
                  />
                )}
                <Button
                  minimal
                  small
                  icon="cross"
                  onClick={() => onRemove?.(track.id)}
                  title={langFormat("sidepanel.results.remove")}
                  aria-label={langFormat("sidepanel.results.remove")}
                />
              </div>
              {expanded ? (
                <div className="ibf-sidepanel__result-details">
                  {provenance ? (
                    <>
                      <span>{langFormat("sidepanel.results.detail.tool")}</span>
                      <strong>{provenanceToolName(provenance)}</strong>
                      <span>
                        {langFormat("sidepanel.results.detail.input")}
                      </span>
                      <strong>
                        {langFormat(
                          `toolContext.scope.${provenance.inputScope}`,
                        )}
                        {` · ${provenance.inputLength.toLocaleString()} bp`}
                      </strong>
                    </>
                  ) : null}
                  <span>{langFormat("sidepanel.results.detail.source")}</span>
                  <strong>
                    {provenance?.documentName ?? track.context.documentId}
                    {provenance?.documentVersion !== undefined
                      ? ` · v${provenance.documentVersion}`
                      : ""}
                    {` · ${langFormat(
                      track.context.circular
                        ? "library.topo.circular"
                        : "library.topo.linear",
                    )}`}
                  </strong>
                  {provenance?.feature ? (
                    <>
                      <span>
                        {langFormat("sidepanel.results.detail.feature")}
                      </span>
                      <strong>
                        {provenance.feature.name ??
                          provenance.feature.id ??
                          "—"}
                        {provenance.feature.type
                          ? ` · ${provenance.feature.type}`
                          : ""}
                      </strong>
                    </>
                  ) : null}
                  {provenance?.inputRange ? (
                    <>
                      <span>
                        {langFormat("sidepanel.results.detail.inputRange")}
                      </span>
                      <strong>
                        {provenance.inputRange.start + 1}–
                        {provenance.inputRange.end + 1}
                        {provenance.inputRange.start > provenance.inputRange.end
                          ? " ↻"
                          : ""}
                      </strong>
                    </>
                  ) : null}
                  {provenance?.strand ? (
                    <>
                      <span>
                        {langFormat(
                          provenance.frame !== null &&
                            provenance.frame !== undefined
                            ? "sidepanel.results.detail.coding"
                            : "sidepanel.results.detail.strand",
                        )}
                      </span>
                      <strong>
                        {provenance.strand === -1 ? "−" : "+"}
                        {provenance.frame !== null &&
                        provenance.frame !== undefined
                          ? ` / ${provenance.strand === -1 ? "−" : "+"}${provenance.frame + 1}`
                          : ""}
                      </strong>
                    </>
                  ) : null}
                  {Object.entries(provenance?.parameters ?? {}).map(
                    ([key, value]) => (
                      <span className="ibf-sidepanel__result-param" key={key}>
                        <span>{parameterLabel(key)}</span>
                        <strong>{parameterValue(key, value)}</strong>
                      </span>
                    ),
                  )}
                  {provenance ? (
                    <>
                      <span>{langFormat("sidepanel.results.detail.time")}</span>
                      <strong>
                        {new Date(provenance.createdAt).toLocaleString()}
                      </strong>
                    </>
                  ) : null}
                  <span>{langFormat("sidepanel.results.detail.checksum")}</span>
                  <code>{track.context.checksum.slice(7, 19)}…</code>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
};

const SidePanel = ({
  store,
  editorName,
  verificationContextKey,
  verificationReferenceContext,
  verificationResult,
  alignmentId,
  selectedTab,
  onOpenFull,
  onOpenDigest,
  onOpenTool,
  onClearSelection,
  onSelectRange,
  onTabChange,
  onShowAlignment,
  onClearAlignment,
  canSaveVerification,
  savingVerification,
  verificationRecords = [],
  onSaveVerification,
  currentSequenceVersion,
  onOpenVerificationRecord,
  toolWorkspace,
  toolWorkspaceTitle,
  onCloseToolWorkspace,
  resultTracks = [],
  focusedResultTrackId,
  onClearResultTracks,
  onFocusResultTrack,
  onRemoveResultTrack,
  onRerunResultTrack,
  onToggleResultTrack,
  dockWidth,
  tabsExpanded = true,
  onDockResizeBy,
  onDockResizeStart,
  onTabsExpandedChange,
}: {
  store: StoreLike;
  editorName: string;
  verificationContextKey: string;
  verificationReferenceContext?: ToolInputContext;
  verificationResult?: VerifyResult | null;
  alignmentId: string;
  selectedTab?: SidePanelTab;
  onOpenFull: () => void;
  onOpenDigest: (initialEnzymes?: string[]) => void;
  onOpenTool: (toolId: string) => void;
  onClearSelection: () => void;
  onSelectRange: (
    start: number,
    end: number,
    options?: EditorSelectionLayerOptions,
  ) => void;
  onTabChange?: (tab: SidePanelTab) => void;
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
  canSaveVerification?: boolean;
  savingVerification?: boolean;
  verificationRecords?: VerificationRecordSummary[];
  onSaveVerification?: () => void;
  currentSequenceVersion?: number;
  onOpenVerificationRecord?: (id: string) => Promise<VerificationRecord>;
  toolWorkspace?: ReactNode;
  toolWorkspaceTitle?: string;
  onCloseToolWorkspace?: () => void;
  resultTracks?: ToolResultTrack[];
  focusedResultTrackId?: string | null;
  onClearResultTracks?: () => void;
  onFocusResultTrack?: (id: string) => void;
  onRemoveResultTrack?: (id: string) => void;
  onRerunResultTrack?: (id: string) => void;
  onToggleResultTrack?: (id: string) => void;
  dockWidth: number;
  tabsExpanded?: boolean;
  onDockResizeBy?: (delta: number) => void;
  onDockResizeStart?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onTabsExpandedChange?: (expanded: boolean) => void;
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [localTab, setLocalTab] = useState<SidePanelTab>("analysis");
  const tab = selectedTab ?? localTab;

  useEffect(() => {
    if (selectedTab || toolWorkspace) setCollapsed(false);
  }, [selectedTab, toolWorkspace]);

  const selectTab = (nextTab: SidePanelTab) => {
    onCloseToolWorkspace?.();
    if (selectedTab === undefined) setLocalTab(nextTab);
    onTabChange?.(nextTab);
  };

  // Summary is cheap, so keep it live always. Restriction scan is heavy, so only
  // compute it while the Enzymes tab is open.
  const summary =
    useLiveStore(
      store,
      editorName,
      () => {
        const { sequence, circular } = seqOf(store, editorName);
        return analyzeSummary(sequence, circular);
      },
      true,
      250,
    ) ?? analyzeSummary("", false);

  const restriction = useLiveStore(
    store,
    editorName,
    () => {
      const { sequence, circular } = seqOf(store, editorName);
      return restrictionScan(sequence, circular);
    },
    tab === "enzymes",
    400,
  );

  const enzymeSelection = useLiveStore(
    store,
    editorName,
    () => readEnzymeSelectionContext(store, editorName),
    tab === "enzymes",
    80,
  );

  const features = useLiveStore(
    store,
    editorName,
    () => annotationList(store, editorName, "features"),
    tab === "features",
    250,
  );

  const analysisWorkflow = useLiveStore(
    store,
    editorName,
    () => {
      const sequenceData =
        store.getState()?.VectorEditor?.[editorName]?.sequenceData ?? {};
      const featureRows = annotationList(store, editorName, "features");
      const primerRows = annotationList(store, editorName, "primers");
      const commonFeatureCandidates = buildCommonFeatureAnnotationsWithOptions(
        {
          circular: Boolean(sequenceData.circular),
          features: sequenceData.features,
          sequence: sequenceData.sequence ?? "",
        },
        { skipExisting: true },
      ).map((feature) => ({
        hiddenByType: false,
        hidden: false,
        individuallyHidden: false,
        name: feature.name,
        type: feature.type,
        start: feature.start,
        end: feature.end,
        strand: feature.strand ?? (feature.forward === false ? -1 : 1),
      }));
      return {
        commonFeatureCandidates,
        nextActions: suggestEditorNextActions({
          commonFeatureCandidateCount: commonFeatureCandidates.length,
          featureCount: featureRows.length,
          primerCount: primerRows.length,
          sequenceLength: String(sequenceData.sequence ?? "").length,
        }) as NextAction[],
      };
    },
    tab === "analysis",
    300,
  );

  const primers = useLiveStore(
    store,
    editorName,
    () => annotationList(store, editorName, "primers"),
    tab === "primers",
    250,
  );

  // ORF finding is O(n) but not free, so only run it while the ORF tab is open.
  const orfs = useLiveStore(
    store,
    editorName,
    () => {
      const { sequence, circular } = seqOf(store, editorName);
      return findOrfs(sequence, { minAminoAcids: 30, circular }) as OrfRow[];
    },
    tab === "orfs",
    300,
  );
  const activeTabMeta = TABS.find((item) => item.id === tab) ?? FALLBACK_TAB;

  if (collapsed) {
    return (
      <button
        type="button"
        className="ibf-editor__rail-handle"
        onClick={() => setCollapsed(false)}
        title={langFormat("sidepanel.expand")}
        aria-label={langFormat("sidepanel.expand")}
      >
        <span className="bp3-icon bp3-icon-panel-stats" />
      </button>
    );
  }

  const tabButton = ({ id, icon, labelKey }: (typeof TABS)[number]) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={tab === id}
      aria-label={langFormat(labelKey)}
      className={`ibf-sidepanel__tab${tab === id ? " is-active" : ""}`}
      onClick={() => selectTab(id)}
      title={langFormat(labelKey)}
    >
      <Icon icon={icon} size={16} />
      <span>{langFormat(labelKey)}</span>
    </button>
  );

  const showingToolWorkspace = Boolean(toolWorkspace);
  const panelTitle = showingToolWorkspace
    ? toolWorkspaceTitle || langFormat("sidepanel.toolWorkspace")
    : tab === "verify"
      ? langFormat("verify.workspace.title")
      : langFormat(activeTabMeta.labelKey);

  return (
    <aside
      className={`ibf-editor__rail${showingToolWorkspace ? " is-tool-workspace" : ""}`}
    >
      <div
        className="ibf-sidepanel__resize-handle"
        role="separator"
        aria-label={langFormat("editor.layout.resizeDock")}
        aria-orientation="vertical"
        aria-valuemin={280}
        aria-valuemax={520}
        aria-valuenow={dockWidth}
        tabIndex={0}
        onPointerDown={onDockResizeStart}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            onDockResizeBy?.(20);
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            onDockResizeBy?.(-20);
          } else if (event.key === "Home") {
            event.preventDefault();
            onDockResizeBy?.(280 - dockWidth);
          } else if (event.key === "End") {
            event.preventDefault();
            onDockResizeBy?.(520 - dockWidth);
          }
        }}
      />
      <nav
        className={`ibf-sidepanel__tabs${tabsExpanded ? " is-expanded" : ""}`}
        role="tablist"
        aria-label={langFormat("sidepanel.tabs")}
      >
        {TABS.map(tabButton)}
      </nav>
      <section className="ibf-sidepanel__content">
        <div className="ibf-sidepanel__header">
          <div className="ibf-sidepanel__title">
            <span className="ibf-sidepanel__title-icon">
              <Icon
                icon={showingToolWorkspace ? "wrench" : activeTabMeta.icon}
                size={15}
              />
            </span>
            <strong>{panelTitle}</strong>
          </div>
          <ButtonGroup>
            <Button
              minimal
              small
              icon={tabsExpanded ? "chevron-left" : "chevron-right"}
              onClick={() => onTabsExpandedChange?.(!tabsExpanded)}
              title={langFormat(
                tabsExpanded
                  ? "editor.layout.collapseTabs"
                  : "editor.layout.expandTabs",
              )}
              aria-label={langFormat(
                tabsExpanded
                  ? "editor.layout.collapseTabs"
                  : "editor.layout.expandTabs",
              )}
            />
            <Button
              minimal
              small
              icon={showingToolWorkspace ? "cross" : "chevron-right"}
              onClick={() =>
                showingToolWorkspace
                  ? onCloseToolWorkspace?.()
                  : setCollapsed(true)
              }
              title={langFormat(
                showingToolWorkspace
                  ? "sidepanel.closeToolWorkspace"
                  : "sidepanel.collapse",
              )}
              aria-label={langFormat(
                showingToolWorkspace
                  ? "sidepanel.closeToolWorkspace"
                  : "sidepanel.collapse",
              )}
            />
          </ButtonGroup>
        </div>
        <ResultTrackTray
          focusedId={focusedResultTrackId}
          tracks={resultTracks}
          onClear={onClearResultTracks}
          onFocus={onFocusResultTrack}
          onRemove={onRemoveResultTrack}
          onRerun={onRerunResultTrack}
          onToggle={onToggleResultTrack}
        />
        <div
          className={`ibf-sidepanel__body${showingToolWorkspace ? " ibf-sidepanel__body--tool" : ""}`}
          role="tabpanel"
          aria-label={panelTitle}
        >
          {showingToolWorkspace ? (
            toolWorkspace
          ) : tab === "analysis" ? (
            <AnalysisTab
              summary={summary}
              commonFeatureCandidates={
                analysisWorkflow?.commonFeatureCandidates
              }
              nextActions={analysisWorkflow?.nextActions}
              onAutoAnnotate={() =>
                onOpenTool("analyze.common-feature-annotation")
              }
              onOpenFull={onOpenFull}
              onOpenClonePlan={() => onOpenTool("clone.plan")}
              onOpenPrimerDesign={() => onOpenTool("primers.design-pcr")}
              onDrillOrfs={() => selectTab("orfs")}
              onOpenTool={onOpenTool}
              onSelectRange={onSelectRange}
            />
          ) : tab === "orfs" ? (
            <OrfTab rows={orfs} onSelectRange={onSelectRange} />
          ) : tab === "enzymes" ? (
            <EnzymesTab
              store={store}
              editorName={editorName}
              restriction={restriction}
              selectionContext={enzymeSelection}
              onClearSelection={onClearSelection}
              onSelectRange={onSelectRange}
              onOpenDigest={onOpenDigest}
            />
          ) : tab === "features" ? (
            <AnnotationTab
              key="features"
              rows={features}
              noneKey="sidepanel.features.none"
              countKey="sidepanel.features.count"
              kind="features"
              onSelectRange={onSelectRange}
              onResetFeatureVisibility={() =>
                resetFeatureVisibility(store, editorName)
              }
              onToggleFeatureType={(type, hidden) =>
                toggleFeatureTypeVisibility(store, editorName, type, hidden)
              }
              onToggleVisibility={(kind, row) =>
                toggleAnnotationVisibility(store, editorName, kind, row)
              }
            />
          ) : tab === "primers" ? (
            <AnnotationTab
              key="primers"
              rows={primers}
              noneKey="sidepanel.primers.none"
              countKey="sidepanel.primers.count"
              kind="primers"
              onSelectRange={onSelectRange}
              onResetPrimerVisibility={() =>
                resetPrimerVisibility(store, editorName)
              }
              onTogglePrimerRows={(rows, hidden) =>
                togglePrimerRowsVisibility(store, editorName, rows, hidden)
              }
              onToggleVisibility={(kind, row) =>
                toggleAnnotationVisibility(store, editorName, kind, row)
              }
            />
          ) : null}
          <div
            className="ibf-sidepanel__verify-host"
            hidden={showingToolWorkspace || tab !== "verify"}
          >
            <VerifyTab
              store={store}
              editorName={editorName}
              contextKey={verificationContextKey}
              currentResult={verificationResult}
              referenceContext={verificationReferenceContext}
              alignmentId={alignmentId}
              onShowAlignment={onShowAlignment}
              onClearAlignment={onClearAlignment}
              canSaveEvidence={canSaveVerification}
              savingEvidence={savingVerification}
              savedRecords={verificationRecords}
              onSaveEvidence={onSaveVerification}
              currentSequenceVersion={currentSequenceVersion}
              onOpenSavedRecord={onOpenVerificationRecord}
            />
          </div>
        </div>
      </section>
    </aside>
  );
};

export default SidePanel;
