import "./DigestDialog.css";

import { Button, Dialog, InputGroup } from "@blueprintjs/core";
import {
  type ChangeEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  digestFragmentDetails,
  digestFragmentSelectionRange,
  digestFragmentSequence,
  digestFragmentSequenceData,
} from "@/features/analysis/digestFragments.js";
import {
  initialDigestSelection,
  MAX_DIGEST_ENZYMES,
  orderDigestCutters,
  toggleDigestSelection,
} from "@/features/analysis/digestSelection.js";
import {
  type EnzymeRow,
  restrictionScan,
} from "@/features/analysis/restrictionScan";
import { langFormat } from "@/lang";

import ToolInputContextHeader, {
  type ToolInputContext,
} from "./ToolInputContextHeader";

// Blueprint v3's Dialog typings omit `children`; cast as the app does elsewhere.
const DialogBox = Dialog as unknown as (props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon: string;
  className: string;
  children: ReactNode;
}) => JSX.Element;

type StoreLike = {
  getState: () => {
    VectorEditor?: Record<
      string,
      {
        sequenceData?: {
          circular?: boolean;
          name?: string;
          sequence?: string;
          [key: string]: unknown;
        };
      }
    >;
  };
};

type SelectionLayerOptions = {
  className?: string;
  color?: string;
  customTitle?: string;
  hideCarets?: boolean;
  style?: Record<string, number | string>;
};

const DIGEST_FRAGMENT_SELECTION: SelectionLayerOptions = {
  className: "clonebench-digest-fragment-selection",
  color: "#2563eb",
  hideCarets: true,
  style: {
    background: "rgba(37, 99, 235, 0.34)",
    fill: "rgba(37, 99, 235, 0.48)",
    opacity: 0.5,
  },
};

// A standard 1 kb DNA ladder (bp) — the reference lane on the virtual gel.
const LADDER = [
  10000, 8000, 6000, 5000, 4000, 3000, 2000, 1500, 1000, 750, 500, 250,
];

const GEL_TOP = 14;
const GEL_H = 300;

// Agarose migration: distance ~ -log10(size). Map a size to a y within the lane,
// using the full size range on the gel (ladder + sample) so every band fits.
const bandY = (size: number, lo: number, hi: number): number => {
  const lg = Math.log10;
  const span = lg(hi) - lg(lo) || 1;
  const t = (lg(hi) - lg(Math.max(size, 1))) / span;
  return GEL_TOP + Math.max(0, Math.min(1, t)) * GEL_H;
};

const formatBp = (size: number) => `${size.toLocaleString()} bp`;

type Snapshot = {
  cutters: EnzymeRow[];
  sequenceData: Record<string, unknown>;
  sequence: string;
  seqLength: number;
  circular: boolean;
};

type DigestFragment = {
  start: number;
  end: number;
  length: number;
  sourceIndex: number;
  startCuts: string[];
  endCuts: string[];
};

const read = (store: StoreLike, editorName: string): Snapshot => {
  const sd = store.getState()?.VectorEditor?.[editorName]?.sequenceData;
  const seq = sd?.sequence ?? "";
  const circular = Boolean(sd?.circular);
  const restriction = restrictionScan(seq, circular);
  return {
    cutters: restriction?.cutters ?? [],
    sequenceData: sd ?? {},
    sequence: seq,
    seqLength: seq.length,
    circular,
  };
};

// A small map of where the selected enzymes cut: a ring for a circular molecule
// (ticks + labels), a line for a linear one.
const DigestMap = ({
  seqLength,
  circular,
  cuts,
}: {
  seqLength: number;
  circular: boolean;
  cuts: { pos: number; name: string }[];
}) => {
  if (!seqLength) return null;
  const W = 220;
  const H = 150;
  if (circular) {
    const cx = W / 2;
    const cy = H / 2 + 4;
    const r = 42;
    const ang = (p: number) => (p / seqLength) * 2 * Math.PI - Math.PI / 2;
    return (
      <svg className="ibf-digest__map" viewBox={`0 0 ${W} ${H}`} role="img">
        <circle className="ibf-digest__map-ring" cx={cx} cy={cy} r={r} />
        {cuts.map((c, i) => {
          const a = ang(c.pos);
          const cos = Math.cos(a);
          const sin = Math.sin(a);
          const anchor = cos < -0.3 ? "end" : cos > 0.3 ? "start" : "middle";
          return (
            <g key={`${c.name}-${c.pos}-${i}`}>
              <line
                className="ibf-digest__map-tick"
                x1={cx + cos * (r - 5)}
                y1={cy + sin * (r - 5)}
                x2={cx + cos * (r + 6)}
                y2={cy + sin * (r + 6)}
              />
              <text
                className="ibf-digest__map-label"
                x={cx + cos * (r + 10)}
                y={cy + sin * (r + 10) + 3}
                textAnchor={anchor}
              >
                {c.name}
              </text>
            </g>
          );
        })}
        <text className="ibf-digest__map-center" x={cx} y={cy + 3}>
          {seqLength.toLocaleString()} bp
        </text>
      </svg>
    );
  }
  const pad = 34;
  const y = H / 2;
  const x = (p: number) => pad + (p / seqLength) * (W - 2 * pad);
  return (
    <svg className="ibf-digest__map" viewBox={`0 0 ${W} ${H}`} role="img">
      <line
        className="ibf-digest__map-line"
        x1={pad}
        x2={W - pad}
        y1={y}
        y2={y}
      />
      {cuts.map((c, i) => (
        <g key={`${c.name}-${c.pos}-${i}`}>
          <line
            className="ibf-digest__map-tick"
            x1={x(c.pos)}
            y1={y - 7}
            x2={x(c.pos)}
            y2={y + 7}
          />
          <text
            className="ibf-digest__map-label"
            x={x(c.pos)}
            y={y - 11}
            textAnchor="middle"
          >
            {c.name}
          </text>
        </g>
      ))}
    </svg>
  );
};

const DigestDialog = ({
  store,
  editorName,
  initialSelectedNames = [],
  inputContext,
  isOpen,
  onClose,
  onOpenFragment,
  onPublishResult,
  onSelectRange,
}: {
  store: StoreLike;
  editorName: string;
  initialSelectedNames?: string[];
  inputContext?: ToolInputContext;
  isOpen: boolean;
  onClose: () => void;
  onOpenFragment?: (sequenceData: Record<string, unknown>) => void;
  onPublishResult?: (
    start: number,
    end: number,
    result: {
      id: string;
      inputScope: "whole_sequence";
      kind: "digest";
      label: string;
      parameters: Record<string, boolean | string[]>;
      sourceCircular: boolean;
      sourceSequence: string;
      toolId: string;
    },
  ) => void;
  onSelectRange?: (
    start: number,
    end: number,
    options?: SelectionLayerOptions,
  ) => void;
}) => {
  const [snap, setSnap] = useState<Snapshot>({
    cutters: [],
    sequenceData: {},
    sequence: "",
    seqLength: 0,
    circular: false,
  });
  const [selectedNames, setSelectedNames] = useState<string[]>([]);
  const [enzymeQuery, setEnzymeQuery] = useState("");
  const [activeFragmentKey, setActiveFragmentKey] = useState<string | null>(
    null,
  );
  const [copiedFragmentKey, setCopiedFragmentKey] = useState<string | null>(
    null,
  );

  // Snapshot the live sequence each time the dialog opens; default-select the
  // first unique cutter so the gel isn't empty.
  useEffect(() => {
    if (!isOpen) return;
    const next = read(store, editorName);
    setSnap(next);
    setSelectedNames(
      initialDigestSelection(next.cutters, initialSelectedNames),
    );
    setEnzymeQuery("");
    setActiveFragmentKey(null);
    setCopiedFragmentKey(null);
  }, [isOpen, store, editorName, initialSelectedNames]);

  const selectedSet = useMemo(() => new Set(selectedNames), [selectedNames]);

  const selectedCuts = useMemo(
    () =>
      snap.cutters
        .filter((c) => selectedSet.has(c.name))
        .flatMap((c) => c.positions.map((pos) => ({ pos, name: c.name }))),
    [snap, selectedSet],
  );

  const fragments = useMemo(
    () =>
      digestFragmentDetails(snap.seqLength, selectedCuts, {
        circular: snap.circular,
      }) as DigestFragment[],
    [snap.seqLength, snap.circular, selectedCuts],
  );

  const sizes = useMemo(
    () => fragments.map((fragment) => fragment.length),
    [fragments],
  );

  const { lo, hi } = useMemo(() => {
    const all = [...sizes, ...LADDER].filter((s) => s > 0);
    return {
      lo: Math.max(50, Math.min(...all, 100)),
      hi: Math.max(...all, 1000),
    };
  }, [sizes]);

  const selectedCutters = useMemo(
    () =>
      selectedNames
        .map((name) => snap.cutters.find((cutter) => cutter.name === name))
        .filter((cutter): cutter is EnzymeRow => Boolean(cutter)),
    [snap.cutters, selectedNames],
  );

  const normalizedQuery = enzymeQuery.trim().toLowerCase();
  const orderedCutters = useMemo(
    () =>
      orderDigestCutters(snap.cutters, selectedNames).filter((cutter) => {
        if (!normalizedQuery || selectedSet.has(cutter.name)) return true;
        return (
          cutter.name.toLowerCase().includes(normalizedQuery) ||
          cutter.site.toLowerCase().includes(normalizedQuery)
        );
      }),
    [snap.cutters, selectedNames, normalizedQuery, selectedSet],
  );

  const toggle = (name: string) =>
    setSelectedNames((prev) => {
      setActiveFragmentKey(null);
      setCopiedFragmentKey(null);
      return toggleDigestSelection(prev, name);
    });

  const onSearchChange = (event: ChangeEvent<HTMLInputElement>) =>
    setEnzymeQuery(event.currentTarget.value);

  const selectedCount = selectedNames.length;

  const cutBoundaryLabel = (
    names: string[],
    pos: number,
    emptyLabel: string,
  ) =>
    names.length
      ? `${names.join("/")} ${(pos + 1).toLocaleString()}`
      : emptyLabel;

  const fragmentSummary = (fragment: DigestFragment) => {
    const start = cutBoundaryLabel(
      fragment.startCuts,
      fragment.start,
      langFormat("digest.fragment.start"),
    );
    const end = cutBoundaryLabel(
      fragment.endCuts,
      fragment.end,
      langFormat("digest.fragment.end"),
    );
    const boundary = langFormat("digest.fragment.boundary", { start, end });
    return {
      boundary,
      label: langFormat("digest.fragment.tooltip", {
        size: formatBp(fragment.length),
        boundary,
      }),
    };
  };

  const fragmentKey = (fragment: DigestFragment) =>
    `${fragment.start}:${fragment.end}:${fragment.length}:${fragment.sourceIndex}`;

  const selectFragment = (fragment: DigestFragment) => {
    const key = fragmentKey(fragment);
    const summary = fragmentSummary(fragment);
    setActiveFragmentKey(key);
    const range = digestFragmentSelectionRange(snap.seqLength, fragment, {
      circular: snap.circular,
    }) as { start: number; end: number } | null;
    if (!range) return;
    if (onPublishResult) {
      onPublishResult(range.start, range.end, {
        id: `digest-fragment-${key}`,
        inputScope: "whole_sequence",
        kind: "digest",
        label: summary.label,
        parameters: {
          circular: snap.circular,
          enzymes: selectedNames,
        },
        sourceCircular: snap.circular,
        sourceSequence: snap.sequence,
        toolId: "enzymes.digest-map",
      });
    } else {
      onSelectRange?.(range.start, range.end, {
        ...DIGEST_FRAGMENT_SELECTION,
        customTitle: summary.label,
      });
    }
  };

  const copyFragmentSequence = async (fragment: DigestFragment) => {
    const key = fragmentKey(fragment);
    selectFragment(fragment);
    const sequence = digestFragmentSequence(snap.sequence, fragment, {
      circular: snap.circular,
    });
    if (!sequence || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(sequence);
      setCopiedFragmentKey(key);
    } catch {
      // Clipboard permission can fail in some embedded shells; selection still works.
    }
  };

  const openFragmentSequence = (fragment: DigestFragment) => {
    const summary = fragmentSummary(fragment);
    selectFragment(fragment);
    const sequenceData = digestFragmentSequenceData(
      snap.sequenceData,
      fragment,
      {
        circular: snap.circular,
        label: summary.label,
      },
    ) as Record<string, unknown>;
    if (!sequenceData.sequence) return;
    onOpenFragment?.(sequenceData);
  };

  return (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("digest.title")}
      icon="exchange"
      className="ibf-digest"
    >
      <div className="ibf-digest__body">
        <ToolInputContextHeader
          allowedScopes={["whole_sequence"]}
          context={inputContext}
          onScopeChange={() => undefined}
          scope="whole_sequence"
        />
        {snap.cutters.length === 0 ? (
          <div className="ibf-digest__empty">
            {langFormat("digest.noCutters")}
          </div>
        ) : (
          <>
            <DigestMap
              seqLength={snap.seqLength}
              circular={snap.circular}
              cuts={selectedCuts}
            />
            <div className="ibf-digest__setup">
              <div className="ibf-digest__setup-head">
                <span>{langFormat("digest.cutWith")}</span>
                <span>
                  {langFormat("digest.selectedCount", {
                    count: selectedCount,
                    max: MAX_DIGEST_ENZYMES,
                  })}
                </span>
              </div>
              <div className="ibf-digest__slots">
                {selectedCutters.map((cutter) => (
                  <button
                    type="button"
                    key={cutter.name}
                    className="ibf-digest__slot is-filled"
                    onClick={() => toggle(cutter.name)}
                    title={langFormat("digest.removeEnzyme", {
                      name: cutter.name,
                    })}
                  >
                    {cutter.name}
                    <span>{cutter.cutCount}×</span>
                  </button>
                ))}
                {Array.from({
                  length: MAX_DIGEST_ENZYMES - selectedCutters.length,
                }).map((_, index) => (
                  <span
                    key={`empty-${index}`}
                    className="ibf-digest__slot"
                    aria-label={langFormat("digest.emptySlot")}
                  >
                    +
                  </span>
                ))}
              </div>
              <InputGroup
                small
                leftIcon="search"
                value={enzymeQuery}
                onChange={onSearchChange}
                placeholder={langFormat("digest.search")}
              />
            </div>
            <div className="ibf-digest__enzymes">
              {orderedCutters.length === 0 ? (
                <div className="ibf-digest__no-matches">
                  {langFormat("digest.noMatches")}
                </div>
              ) : (
                orderedCutters.map((c) => {
                  const isSelected = selectedSet.has(c.name);
                  const isAtLimit =
                    !isSelected && selectedCount >= MAX_DIGEST_ENZYMES;
                  return (
                    <button
                      type="button"
                      key={c.name}
                      className={`ibf-digest__chip${isSelected ? " is-on" : ""}`}
                      disabled={isAtLimit}
                      onClick={() => toggle(c.name)}
                      title={langFormat(
                        isSelected
                          ? "digest.removeEnzyme"
                          : isAtLimit
                            ? "digest.limitReached"
                            : "digest.addEnzyme",
                        isAtLimit
                          ? { count: MAX_DIGEST_ENZYMES }
                          : { name: c.name },
                      )}
                    >
                      {c.name}
                      <span className="ibf-digest__chip-cuts">
                        {c.cutCount}×
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="ibf-digest__result">
              <svg
                className="ibf-digest__gel"
                viewBox={`0 0 180 ${GEL_TOP * 2 + GEL_H}`}
                role="img"
                aria-label={langFormat("digest.gel")}
              >
                {/* lane backgrounds */}
                <rect
                  className="ibf-digest__lane"
                  x="14"
                  y={GEL_TOP}
                  width="64"
                  height={GEL_H}
                  rx="3"
                />
                <rect
                  className="ibf-digest__lane"
                  x="102"
                  y={GEL_TOP}
                  width="64"
                  height={GEL_H}
                  rx="3"
                />
                {/* ladder bands + labels */}
                {LADDER.map((s) => (
                  <g key={`l-${s}`}>
                    <line
                      className="ibf-digest__band ibf-digest__band--ladder"
                      x1="16"
                      x2="76"
                      y1={bandY(s, lo, hi)}
                      y2={bandY(s, lo, hi)}
                    />
                    <text
                      className="ibf-digest__band-label"
                      x="10"
                      y={bandY(s, lo, hi) + 3}
                      textAnchor="end"
                    >
                      {s >= 1000 ? `${s / 1000}k` : s}
                    </text>
                  </g>
                ))}
                {/* sample bands */}
                {fragments.map((fragment) => {
                  const key = fragmentKey(fragment);
                  const summary = fragmentSummary(fragment);
                  const isActive = activeFragmentKey === key;
                  return (
                    <line
                      key={`s-${key}`}
                      className={`ibf-digest__band ibf-digest__band--sample${isActive ? " is-active" : ""}`}
                      x1="104"
                      x2="164"
                      y1={bandY(fragment.length, lo, hi)}
                      y2={bandY(fragment.length, lo, hi)}
                      tabIndex={0}
                      role="img"
                      aria-label={summary.label}
                      onMouseEnter={() => setActiveFragmentKey(key)}
                      onMouseLeave={() => setActiveFragmentKey(null)}
                      onFocus={() => setActiveFragmentKey(key)}
                      onBlur={() => setActiveFragmentKey(null)}
                      onClick={() => selectFragment(fragment)}
                    >
                      <title>{summary.label}</title>
                    </line>
                  );
                })}
                <text className="ibf-digest__lane-label" x="46" y="10">
                  {langFormat("digest.ladder")}
                </text>
                <text className="ibf-digest__lane-label" x="134" y="10">
                  {langFormat("digest.sample")}
                </text>
              </svg>

              <div className="ibf-digest__sizes">
                <div className="ibf-digest__sizes-title">
                  {langFormat("digest.fragments", { count: fragments.length })}
                </div>
                <ol className="ibf-digest__sizes-list">
                  {fragments.map((fragment) => {
                    const key = fragmentKey(fragment);
                    const summary = fragmentSummary(fragment);
                    const isActive = activeFragmentKey === key;
                    const isCopied = copiedFragmentKey === key;
                    return (
                      <li key={`f-${key}`}>
                        <div
                          className={`ibf-digest__fragment${isActive ? " is-active" : ""}`}
                          onMouseEnter={() => setActiveFragmentKey(key)}
                          onMouseLeave={() => setActiveFragmentKey(null)}
                        >
                          <button
                            type="button"
                            className="ibf-digest__fragment-main"
                            title={summary.label}
                            aria-label={summary.label}
                            onFocus={() => setActiveFragmentKey(key)}
                            onBlur={() => setActiveFragmentKey(null)}
                            onClick={() => selectFragment(fragment)}
                          >
                            <span className="ibf-digest__fragment-size">
                              {formatBp(fragment.length)}
                            </span>
                            <span className="ibf-digest__fragment-source">
                              {summary.boundary}
                            </span>
                          </button>
                          <Button
                            small
                            minimal
                            icon={isCopied ? "tick" : "clipboard"}
                            className="ibf-digest__fragment-copy"
                            title={langFormat(
                              isCopied
                                ? "digest.copiedFragment"
                                : "digest.copyFragment",
                            )}
                            aria-label={langFormat(
                              isCopied
                                ? "digest.copiedFragment"
                                : "digest.copyFragment",
                            )}
                            onFocus={() => setActiveFragmentKey(key)}
                            onBlur={() => setActiveFragmentKey(null)}
                            onClick={() => void copyFragmentSequence(fragment)}
                          />
                          <Button
                            small
                            minimal
                            icon="document-open"
                            className="ibf-digest__fragment-open"
                            title={langFormat("digest.openFragment")}
                            aria-label={langFormat("digest.openFragment")}
                            onFocus={() => setActiveFragmentKey(key)}
                            onBlur={() => setActiveFragmentKey(null)}
                            onClick={() => openFragmentSequence(fragment)}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          </>
        )}
        <div className="ibf-digest__footer">
          <Button onClick={onClose}>{langFormat("digest.close")}</Button>
        </div>
      </div>
    </DialogBox>
  );
};

export default DigestDialog;
