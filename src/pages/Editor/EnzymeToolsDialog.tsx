import "./EnzymeToolsDialog.css";

import { Checkbox, Dialog } from "@blueprintjs/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { digestFragmentSelectionRange } from "@/features/analysis/digestFragments.js";
import {
  digest,
  restrictionSummary,
} from "@/features/analysis/restrictionMap.js";
import {
  formatPositions,
  RESTRICTION_MAX_BP,
} from "@/features/analysis/restrictionScan";
import { checkCompatibleEnds } from "@/features/enzymes/compatibleEnds.js";
import { customEnzymeLibrary } from "@/features/enzymes/customEnzymeLibrary.js";
import { findCutSites } from "@/features/enzymes/findCutSites.js";
import { methylationAwareRestrictionScan } from "@/features/enzymes/methylationRules.js";
import { ENZYMES } from "@/features/enzymes/restrictionEnzymes.js";
import { virtualGel } from "@/features/enzymes/virtualGel.js";
import { findTool as findToolJs } from "@/features/tools/toolCatalog.js";
import { chooseAvailableInputScope } from "@/features/tools/toolInputScope.js";
import { langFormat } from "@/lang";

import ToolInputContextHeader, {
  type ToolInputContext,
} from "./ToolInputContextHeader";
import { toolLabel } from "./toolLabel";
import type { ToolInputScope } from "./ToolsLauncher";

// Tools > Enzymes surface. This component is a thin UI over deterministic
// restriction/ligation engines; it only parses user fields and renders results.

const DialogBox = Dialog as unknown as (props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon: string;
  className: string;
  children: ReactNode;
}) => JSX.Element;

const ToolSurface = ({
  children,
  isOpen,
  onClose,
  presentation,
}: {
  children: ReactNode;
  isOpen: boolean;
  onClose: () => void;
  presentation: "dialog" | "dock";
}) =>
  presentation === "dock" ? (
    <section className="ibf-enzyme ibf-enzyme--dock ibf-tool-dock">
      {children}
    </section>
  ) : (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("enzymeTools.title")}
      icon="cut"
      className="ibf-enzyme"
    >
      {children}
    </DialogBox>
  );

const ENZYME_TOOLS = [
  {
    id: "enzymes.restriction-sites",
    label: "Restriction sites",
    mode: "restriction",
  },
  { id: "enzymes.digest-map", label: "Restriction digest map", mode: "digest" },
  {
    id: "enzymes.compatible-ends",
    label: "Compatible ends",
    mode: "compatible",
  },
  { id: "enzymes.virtual-gel", label: "Virtual gel", mode: "gel" },
  {
    id: "enzymes.custom-library",
    label: "Custom enzyme library",
    mode: "custom",
    internal: true,
  },
  {
    id: "enzymes.methylation-rules",
    label: "Methylation-aware restriction scan",
    mode: "methylation",
    internal: true,
  },
] as const;

type EnzymeTool = (typeof ENZYME_TOOLS)[number];
type EnzymeToolId = EnzymeTool["id"];
type EnzymeMode = EnzymeTool["mode"];
type EnzymeInputContract = {
  allowedInputScopes: ToolInputScope[];
  defaultInputScope: ToolInputScope;
};
const isVisibleEnzymeTool = (tool: EnzymeTool) =>
  !("internal" in tool && tool.internal);
const DEFAULT_ENZYME_TOOL = ENZYME_TOOLS[0]!;
const VISIBLE_ENZYME_TOOLS = ENZYME_TOOLS.filter(isVisibleEnzymeTool);

export const ENZYME_TOOL_IDS = new Set<string>(
  VISIBLE_ENZYME_TOOLS.map((tool) => tool.id),
);

type EndMode = "enzyme" | "manual" | "defined";
type EndKind = "5'" | "3'" | "blunt";

type EnzymeEntry = {
  name: string;
  site: string;
  cutTop: number;
  cutBottom: number;
  overhang: EndKind;
  length: number;
};

type CutRow = {
  name: string;
  cutCount: number;
  positions: number[];
};

type DigestFragment = {
  start: number;
  end: number;
  length: number;
  circular?: boolean;
};

type Summary = {
  enzymes: CutRow[];
  uniqueCutters: string[];
  nonCutters: string[];
};

type EndState = {
  enzyme: string;
  kind: EndKind;
  mode: EndMode;
  overhang: string;
};

type EndReport = {
  kind?: string | null;
  reason?: string | null;
  seq?: string;
  source?: { name?: string; type?: string };
};

type CompatibleReport = {
  compatible: boolean;
  left: EndReport;
  reason?: string | null;
  right: EndReport;
  warnings: string[];
};

type CustomEntry = {
  name: string;
  site: string;
  cutTop: number;
  cutBottom: number;
  overhang?: EndKind;
};

type CustomLibraryResult = {
  enzymes: EnzymeEntry[];
  errors: string[];
  ok: boolean;
  summary: {
    customCount: number;
    favoriteCount: number;
    panelCount: number;
    totalCount: number;
  };
  warnings: string[];
};

type GelResult = {
  bands: {
    position: number;
    relativeIntensity: number;
    size: number;
    sizes: number[];
    unresolved?: boolean;
  }[];
  fragments: unknown[];
  range: { maxSize: number; minSize: number } | null;
  reason?: string;
  warnings: string[];
};

type MethylationModification = {
  pos: number;
  strand: -1 | 0 | 1;
  type?: string;
};

type MethylationRule = {
  enzyme: string;
  id?: string;
  modification?: string;
  offsets: number[];
  strand?: -1 | 1;
};

type MethylationResult = {
  blockedSites: {
    blockedBy: { ruleId: string }[];
    cut: number;
    enzyme: string;
    strand: 1 | -1;
  }[];
  enzymeResults: {
    blockedCount: number;
    cutCount: number;
    cutPositions: number[];
    enzyme: string;
    totalSites: number;
  }[];
  ok: boolean;
  reason?: string;
  summary: {
    blockedCount: number;
    cutCount: number;
    ruleCount: number;
    totalSites: number;
  };
  warnings: string[];
};

const BUILT_IN_ENZYMES = ENZYMES as unknown as EnzymeEntry[];
const runCompatibleEnds = checkCompatibleEnds as unknown as (
  left: unknown,
  right: unknown,
) => CompatibleReport;
const buildCustomLibrary = customEnzymeLibrary as unknown as (
  entries: CustomEntry[],
  opts: {
    favoriteNames: string[];
    includeBuiltIns: boolean;
    panels: Record<string, string[]>;
  },
) => CustomLibraryResult;
const runVirtualGel = virtualGel as unknown as (
  fragments: unknown[],
  opts: { maxSize: number; minSize: number; resolution: number },
) => GelResult;
const runMethylationScan = methylationAwareRestrictionScan as unknown as (
  sequence: string,
  enzymes: EnzymeEntry[],
  opts: {
    circular: boolean;
    modifications: MethylationModification[];
    rules: MethylationRule[];
  },
) => MethylationResult;
const DEFAULT_SELECTED = ["EcoRI", "BamHI"];
const DEFAULT_SEQUENCE = "TTTTGAATTCAAAAAAAAAAGGATCCTTTTGAATTCTTTTCCCGGG";
const DEFAULT_CUSTOM = [
  "ProjectSticky GAATTC 1 5",
  "ProjectBlunt CCCGGG 3 3",
].join("\n");
const DEFAULT_PANELS = "cloning: ProjectSticky, ProjectBlunt";
const DEFAULT_MANUAL_FRAGMENTS = ["1200", "750", "480", "240"].join("\n");
const DEFAULT_MODIFICATIONS = "6 m6a";
const DEFAULT_RULES = "block-ecori EcoRI 2 m6a";

const cleanDna = (value: string) =>
  value
    .toUpperCase()
    .replace(/U/g, "T")
    .replace(/[^ACGTN]/g, "");

const lineCount = (value: string) =>
  value.trim() ? value.split(/\r?\n/).length : 0;

const sequenceMeta = (sequence: string) =>
  langFormat("enzymeTools.sequenceMeta", {
    count: String(cleanDna(sequence).length),
    lines: String(lineCount(sequence)),
  });

const enzymeByName = new Map(BUILT_IN_ENZYMES.map((e) => [e.name, e]));

const findEnzyme = (name: string): EnzymeEntry | null =>
  enzymeByName.get(name) ?? BUILT_IN_ENZYMES[0] ?? null;

const numberOr = (value: string, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const fmtBp = (value: number) => `${value.toLocaleString()} bp`;

const intervalLabel = (fragment: DigestFragment) => {
  const start = fragment.start + 1;
  const end = fragment.end;
  if (fragment.circular || fragment.end <= fragment.start) {
    return `${start}-${end} (${langFormat("enzymeTools.wrap")})`;
  }
  return `${start}-${end}`;
};

const parseFragmentSizes = (value: string) =>
  value
    .split(/[\s,;]+/)
    .map((part) => Number(part.trim()))
    .filter((size) => Number.isFinite(size) && size > 0)
    .map((size) => Math.trunc(size));

const parseNameList = (value: string) =>
  value
    .split(/[,\s]+/)
    .map((name) => name.trim())
    .filter(Boolean);

const parsePanels = (value: string) => {
  const panels: Record<string, string[]> = {};
  for (const line of value.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [rawName, rest = ""] = trimmed.split(/:/, 2);
    const panelName = (rawName ?? "").trim();
    if (!panelName) continue;
    panels[panelName] = parseNameList(rest);
  }
  return panels;
};

const parseCustomEntries = (value: string): CustomEntry[] =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, site, cutTop, cutBottom, overhang] = line
        .split(/[\t,\s]+/)
        .map((part) => part.trim());
      return {
        name: name ?? "",
        site: site ?? "",
        cutTop: Number(cutTop),
        cutBottom: Number(cutBottom),
        overhang: overhang as EndKind | undefined,
      };
    });

const parseModifications = (value: string): MethylationModification[] =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [pos, type, strand] = line.split(/[\t,\s]+/);
      const parsed = Number(pos);
      const strandValue = Number(strand);
      return {
        pos: Number.isFinite(parsed) ? Math.trunc(parsed) - 1 : Number.NaN,
        type: type || undefined,
        strand: strandValue === 1 || strandValue === -1 ? strandValue : 0,
      };
    });

const parseRules = (value: string): MethylationRule[] =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [id, enzyme, offsets, modification, strand] = line.split(/[\t\s]+/);
      const strandValue = Number(strand);
      return {
        id: id || undefined,
        enzyme: enzyme || "*",
        offsets: String(offsets || "")
          .split(/[,+;]/)
          .map((item) => Number(item))
          .filter((offset) => Number.isFinite(offset) && offset > 0)
          .map((offset) => Math.trunc(offset) - 1),
        modification: modification || undefined,
        strand:
          strandValue === 1 || strandValue === -1 ? strandValue : undefined,
      };
    });

const endInput = (state: EndState) => {
  if (state.mode === "manual") {
    return {
      kind: state.kind,
      seq: state.kind === "blunt" ? "" : state.overhang,
    };
  }
  if (state.mode === "defined") {
    return {
      enzyme: state.enzyme,
      kind: state.kind,
      overhangSeq: state.overhang,
    };
  }
  return state.enzyme;
};

const MetricGrid = ({
  items,
}: {
  items: { label: string; value: ReactNode }[];
}) => (
  <div className="ibf-enzyme__metrics">
    {items.map((item) => (
      <div key={item.label}>
        <span>{item.label}</span>
        <strong>{item.value}</strong>
      </div>
    ))}
  </div>
);

const WarningList = ({
  errors,
  warnings,
}: {
  errors?: string[];
  warnings?: string[];
}) => {
  const items = [...(errors ?? []), ...(warnings ?? [])];
  if (!items.length) {
    return (
      <div className="ibf-enzyme__ok">
        {langFormat("enzymeTools.noWarnings")}
      </div>
    );
  }
  return (
    <div className="ibf-enzyme__warnings">
      <strong>
        {langFormat(
          errors?.length ? "enzymeTools.errors" : "enzymeTools.warnings",
        )}
      </strong>
      <ul>
        {items.map((warning, index) => (
          <li key={`${warning}:${index}`}>{warning}</li>
        ))}
      </ul>
    </div>
  );
};

const SequenceInput = ({
  circular,
  readOnly = false,
  sequence,
  setCircular,
  setSequence,
}: {
  circular: boolean;
  readOnly?: boolean;
  sequence: string;
  setCircular: (value: boolean) => void;
  setSequence: (value: string) => void;
}) => (
  <>
    <label className="ibf-enzyme__field">
      <span className="ibf-enzyme__field-head">
        <span>{langFormat("enzymeTools.sequence")}</span>
        <span className="ibf-enzyme__field-meta">{sequenceMeta(sequence)}</span>
      </span>
      <textarea
        value={sequence}
        readOnly={readOnly}
        aria-readonly={readOnly}
        title={
          readOnly ? langFormat("toolContext.mapSequenceLocked") : undefined
        }
        onChange={(event) => setSequence(event.currentTarget.value)}
      />
    </label>
    {readOnly ? null : (
      <div className="ibf-enzyme__controls">
        <Checkbox
          checked={circular}
          label={langFormat("enzymeTools.circular")}
          onChange={(event) =>
            setCircular((event.currentTarget as HTMLInputElement).checked)
          }
        />
      </div>
    )}
  </>
);

const EnzymeChips = ({
  selected,
  setSelected,
}: {
  selected: Set<string>;
  setSelected: (value: Set<string>) => void;
}) => {
  const toggle = (name: string) => {
    const next = new Set(selected);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setSelected(next);
  };
  return (
    <div
      className="ibf-enzyme__chips"
      aria-label={langFormat("enzymeTools.enzymeSet")}
    >
      {BUILT_IN_ENZYMES.map((enzyme) => (
        <button
          type="button"
          key={enzyme.name}
          className={`ibf-enzyme__chip${selected.has(enzyme.name) ? " is-on" : ""}`}
          onClick={() => toggle(enzyme.name)}
        >
          {enzyme.name}
          <span>{enzyme.overhang}</span>
        </button>
      ))}
    </div>
  );
};

const RestrictionSitesView = ({
  cutters,
  scanLimited,
  sequenceLength,
  summary,
}: {
  cutters: CutRow[];
  scanLimited: boolean;
  sequenceLength: number;
  summary: Summary | null;
}) => {
  if (scanLimited) {
    return (
      <div className="ibf-enzyme__result ibf-enzyme__result--invalid">
        {langFormat("enzymeTools.sequenceTooLarge", {
          count: String(RESTRICTION_MAX_BP),
        })}
      </div>
    );
  }
  if (!sequenceLength) {
    return (
      <div className="ibf-enzyme__result ibf-enzyme__result--invalid">
        {langFormat("enzymeTools.needSequence")}
      </div>
    );
  }
  return (
    <div className="ibf-enzyme__result">
      <MetricGrid
        items={[
          {
            label: langFormat("enzymeTools.metric.length"),
            value: fmtBp(sequenceLength),
          },
          {
            label: langFormat("enzymeTools.metric.cutters"),
            value: cutters.length,
          },
          {
            label: langFormat("enzymeTools.metric.unique"),
            value: summary?.uniqueCutters.length ?? 0,
          },
          {
            label: langFormat("enzymeTools.metric.nonCutters"),
            value: summary?.nonCutters.length ?? 0,
          },
        ]}
      />
      <div className="ibf-enzyme__table-wrap">
        <table className="ibf-enzyme__table">
          <thead>
            <tr>
              <th>{langFormat("enzymeTools.col.enzyme")}</th>
              <th>{langFormat("enzymeTools.col.site")}</th>
              <th>{langFormat("enzymeTools.col.end")}</th>
              <th>{langFormat("enzymeTools.col.cuts")}</th>
              <th>{langFormat("enzymeTools.col.positions")}</th>
            </tr>
          </thead>
          <tbody>
            {cutters.slice(0, 80).map((row) => {
              const enzyme = findEnzyme(row.name);
              return (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td>{enzyme?.site ?? ""}</td>
                  <td>{enzyme?.overhang ?? ""}</td>
                  <td>{row.cutCount}</td>
                  <td>{formatPositions(row.positions)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {cutters.length > 80 ? (
        <div className="ibf-enzyme__note">
          {langFormat("enzymeTools.rowsShown", {
            shown: "80",
            total: String(cutters.length),
          })}
        </div>
      ) : null}
    </div>
  );
};

const DigestView = ({
  digestResult,
  onShowOnMap,
  selected,
  setSelected,
}: {
  digestResult: {
    fragments: DigestFragment[];
    sizes: number[];
    cutCount: number;
  } | null;
  onShowOnMap?: () => void;
  selected: Set<string>;
  setSelected: (value: Set<string>) => void;
}) => (
  <div className="ibf-enzyme__result">
    <EnzymeChips selected={selected} setSelected={setSelected} />
    {digestResult ? (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("enzymeTools.metric.selected"),
              value: selected.size,
            },
            {
              label: langFormat("enzymeTools.metric.cuts"),
              value: digestResult.cutCount,
            },
            {
              label: langFormat("enzymeTools.metric.fragments"),
              value: digestResult.fragments.length,
            },
            {
              label: langFormat("enzymeTools.metric.largest"),
              value: digestResult.sizes[0] ? fmtBp(digestResult.sizes[0]) : "-",
            },
          ]}
        />
        {onShowOnMap ? (
          <button
            type="button"
            className="ibf-enzyme__show-map"
            onClick={onShowOnMap}
          >
            {langFormat("enzymeTools.showFragmentsOnMap")}
          </button>
        ) : null}
        <div className="ibf-enzyme__table-wrap">
          <table className="ibf-enzyme__table">
            <thead>
              <tr>
                <th>{langFormat("enzymeTools.col.fragment")}</th>
                <th>{langFormat("enzymeTools.col.range")}</th>
                <th>{langFormat("enzymeTools.col.length")}</th>
              </tr>
            </thead>
            <tbody>
              {digestResult.fragments.map((fragment, index) => (
                <tr key={`${fragment.start}:${fragment.end}:${index}`}>
                  <td>{index + 1}</td>
                  <td>{intervalLabel(fragment)}</td>
                  <td>{fmtBp(fragment.length)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    ) : (
      <div className="ibf-enzyme__result--invalid">
        {langFormat("enzymeTools.needSequence")}
      </div>
    )}
  </div>
);

const VirtualGelView = ({
  digestFragments,
  gel,
  manualFragments,
  maxSize,
  minSize,
  onShowOnMap,
  resolution,
  selected,
  setManualFragments,
  setMaxSize,
  setMinSize,
  setResolution,
  setSelected,
}: {
  digestFragments: DigestFragment[];
  gel: GelResult;
  manualFragments: string;
  maxSize: string;
  minSize: string;
  onShowOnMap?: () => void;
  resolution: string;
  selected: Set<string>;
  setManualFragments: (value: string) => void;
  setMaxSize: (value: string) => void;
  setMinSize: (value: string) => void;
  setResolution: (value: string) => void;
  setSelected: (value: Set<string>) => void;
}) => (
  <div className="ibf-enzyme__result">
    <EnzymeChips selected={selected} setSelected={setSelected} />
    <div className="ibf-enzyme__controls ibf-enzyme__controls--wide">
      <label>
        <span>{langFormat("enzymeTools.minSize")}</span>
        <input
          value={minSize}
          onChange={(e) => setMinSize(e.currentTarget.value)}
        />
      </label>
      <label>
        <span>{langFormat("enzymeTools.maxSize")}</span>
        <input
          value={maxSize}
          onChange={(e) => setMaxSize(e.currentTarget.value)}
        />
      </label>
      <label>
        <span>{langFormat("enzymeTools.resolution")}</span>
        <input
          value={resolution}
          onChange={(e) => setResolution(e.currentTarget.value)}
        />
      </label>
    </div>
    <label className="ibf-enzyme__field">
      <span className="ibf-enzyme__field-head">
        <span>{langFormat("enzymeTools.manualFragments")}</span>
        <span className="ibf-enzyme__field-meta">
          {langFormat("enzymeTools.manualFragmentsMeta", {
            count: String(parseFragmentSizes(manualFragments).length),
            digest: String(digestFragments.length),
          })}
        </span>
      </span>
      <textarea
        value={manualFragments}
        onChange={(event) => setManualFragments(event.currentTarget.value)}
      />
    </label>
    {gel.reason ? (
      <div className="ibf-enzyme__result--invalid">{gel.reason}</div>
    ) : (
      <>
        {onShowOnMap ? (
          <button
            type="button"
            className="ibf-enzyme__show-map"
            onClick={onShowOnMap}
          >
            {langFormat("enzymeTools.showFragmentsOnMap")}
          </button>
        ) : null}
        <div className="ibf-enzyme__gel-row">
          <svg className="ibf-enzyme__gel" viewBox="0 0 220 320" role="img">
            <rect
              className="ibf-enzyme__gel-lane"
              x="42"
              y="18"
              width="136"
              height="284"
              rx="5"
            />
            {gel.bands.map((band, index) => {
              const y = 28 + band.position * 258;
              const alpha = Math.max(0.22, Math.min(1, band.relativeIntensity));
              const width = 34 + alpha * 86;
              return (
                <g key={`${band.size}:${index}`}>
                  <line
                    className="ibf-enzyme__gel-band"
                    x1={110 - width / 2}
                    x2={110 + width / 2}
                    y1={y}
                    y2={y}
                    style={{ opacity: alpha }}
                  />
                  <text className="ibf-enzyme__gel-label" x="184" y={y + 3}>
                    {band.unresolved
                      ? `${band.sizes.join("/")} bp`
                      : `${band.size} bp`}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="ibf-enzyme__gel-summary">
            <MetricGrid
              items={[
                {
                  label: langFormat("enzymeTools.metric.bands"),
                  value: gel.bands.length,
                },
                {
                  label: langFormat("enzymeTools.metric.fragments"),
                  value: gel.fragments.length,
                },
                {
                  label: langFormat("enzymeTools.metric.range"),
                  value: gel.range
                    ? `${fmtBp(gel.range.minSize)}-${fmtBp(gel.range.maxSize)}`
                    : "-",
                },
              ]}
            />
            <WarningList warnings={gel.warnings} />
          </div>
        </div>
      </>
    )}
  </div>
);

const EndEditor = ({
  label,
  setState,
  state,
}: {
  label: string;
  state: EndState;
  setState: (value: EndState) => void;
}) => (
  <div className="ibf-enzyme__end-editor">
    <strong>{label}</strong>
    <div className="ibf-enzyme__controls ibf-enzyme__controls--wide">
      <label>
        <span>{langFormat("enzymeTools.endMode")}</span>
        <select
          value={state.mode}
          onChange={(event) =>
            setState({ ...state, mode: event.currentTarget.value as EndMode })
          }
        >
          <option value="enzyme">
            {langFormat("enzymeTools.endMode.enzyme")}
          </option>
          <option value="defined">
            {langFormat("enzymeTools.endMode.defined")}
          </option>
          <option value="manual">
            {langFormat("enzymeTools.endMode.manual")}
          </option>
        </select>
      </label>
      {state.mode !== "manual" ? (
        <label>
          <span>{langFormat("enzymeTools.enzyme")}</span>
          <select
            value={state.enzyme}
            onChange={(event) =>
              setState({ ...state, enzyme: event.currentTarget.value })
            }
          >
            {BUILT_IN_ENZYMES.map((enzyme) => (
              <option key={enzyme.name} value={enzyme.name}>
                {enzyme.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {state.mode !== "enzyme" ? (
        <>
          <label>
            <span>{langFormat("enzymeTools.endKind")}</span>
            <select
              value={state.kind}
              onChange={(event) =>
                setState({
                  ...state,
                  kind: event.currentTarget.value as EndKind,
                })
              }
            >
              <option value="5'">{"5'"}</option>
              <option value="3'">{"3'"}</option>
              <option value="blunt">{langFormat("enzymeTools.blunt")}</option>
            </select>
          </label>
          <label>
            <span>{langFormat("enzymeTools.overhang")}</span>
            <input
              disabled={state.kind === "blunt"}
              value={state.kind === "blunt" ? "" : state.overhang}
              onChange={(event) =>
                setState({ ...state, overhang: event.currentTarget.value })
              }
            />
          </label>
        </>
      ) : null}
    </div>
  </div>
);

const CompatibleView = ({
  left,
  result,
  right,
  setLeft,
  setRight,
}: {
  left: EndState;
  right: EndState;
  result: CompatibleReport;
  setLeft: (value: EndState) => void;
  setRight: (value: EndState) => void;
}) => (
  <div className="ibf-enzyme__result">
    <div className="ibf-enzyme__end-grid">
      <EndEditor
        label={langFormat("enzymeTools.leftEnd")}
        state={left}
        setState={setLeft}
      />
      <EndEditor
        label={langFormat("enzymeTools.rightEnd")}
        state={right}
        setState={setRight}
      />
    </div>
    <div
      className={`ibf-enzyme__compat ${result.compatible ? "is-compatible" : "is-incompatible"}`}
    >
      <strong>
        {result.compatible
          ? langFormat("enzymeTools.compatible")
          : langFormat("enzymeTools.incompatible")}
      </strong>
      {result.reason ? <span>{result.reason}</span> : null}
    </div>
    <div className="ibf-enzyme__cards">
      {[
        { label: langFormat("enzymeTools.leftEnd"), end: result.left },
        { label: langFormat("enzymeTools.rightEnd"), end: result.right },
      ].map(({ label, end }) => (
        <div className="ibf-enzyme__card" key={label}>
          <strong>{label}</strong>
          <div>
            {langFormat("enzymeTools.endKind")}: {end.kind ?? "-"}
          </div>
          <div>
            {langFormat("enzymeTools.overhang")}: {end.seq || "-"}
          </div>
          <div>
            {langFormat("enzymeTools.source")}:{" "}
            {end.source?.name ?? end.source?.type ?? "-"}
          </div>
          {end.reason ? (
            <div className="ibf-enzyme__reason">{end.reason}</div>
          ) : null}
        </div>
      ))}
    </div>
    <WarningList warnings={result.warnings} />
  </div>
);

const CustomLibraryView = ({
  entriesText,
  favoritesText,
  includeBuiltIns,
  library,
  panelsText,
  setEntriesText,
  setFavoritesText,
  setIncludeBuiltIns,
  setPanelsText,
}: {
  entriesText: string;
  favoritesText: string;
  includeBuiltIns: boolean;
  library: CustomLibraryResult;
  panelsText: string;
  setEntriesText: (value: string) => void;
  setFavoritesText: (value: string) => void;
  setIncludeBuiltIns: (value: boolean) => void;
  setPanelsText: (value: string) => void;
}) => (
  <div className="ibf-enzyme__result">
    <div className="ibf-enzyme__controls">
      <Checkbox
        checked={includeBuiltIns}
        label={langFormat("enzymeTools.includeBuiltIns")}
        onChange={(event) =>
          setIncludeBuiltIns((event.currentTarget as HTMLInputElement).checked)
        }
      />
    </div>
    <label className="ibf-enzyme__field">
      <span className="ibf-enzyme__field-head">
        <span>{langFormat("enzymeTools.customEntries")}</span>
        <span className="ibf-enzyme__field-meta">
          {langFormat("enzymeTools.customEntriesMeta", {
            count: String(parseCustomEntries(entriesText).length),
          })}
        </span>
      </span>
      <textarea
        value={entriesText}
        onChange={(event) => setEntriesText(event.currentTarget.value)}
      />
    </label>
    <div className="ibf-enzyme__field-grid">
      <label className="ibf-enzyme__field">
        <span>{langFormat("enzymeTools.favorites")}</span>
        <textarea
          value={favoritesText}
          onChange={(event) => setFavoritesText(event.currentTarget.value)}
        />
      </label>
      <label className="ibf-enzyme__field">
        <span>{langFormat("enzymeTools.panels")}</span>
        <textarea
          value={panelsText}
          onChange={(event) => setPanelsText(event.currentTarget.value)}
        />
      </label>
    </div>
    <MetricGrid
      items={[
        {
          label: langFormat("enzymeTools.metric.custom"),
          value: library.summary.customCount,
        },
        {
          label: langFormat("enzymeTools.metric.total"),
          value: library.summary.totalCount,
        },
        {
          label: langFormat("enzymeTools.metric.favorites"),
          value: library.summary.favoriteCount,
        },
        {
          label: langFormat("enzymeTools.metric.panels"),
          value: library.summary.panelCount,
        },
      ]}
    />
    {library.enzymes.length ? (
      <div className="ibf-enzyme__table-wrap">
        <table className="ibf-enzyme__table">
          <thead>
            <tr>
              <th>{langFormat("enzymeTools.col.enzyme")}</th>
              <th>{langFormat("enzymeTools.col.site")}</th>
              <th>{langFormat("enzymeTools.col.cutTop")}</th>
              <th>{langFormat("enzymeTools.col.cutBottom")}</th>
              <th>{langFormat("enzymeTools.col.end")}</th>
            </tr>
          </thead>
          <tbody>
            {library.enzymes.slice(0, 60).map((enzyme) => (
              <tr key={enzyme.name}>
                <td>{enzyme.name}</td>
                <td>{enzyme.site}</td>
                <td>{enzyme.cutTop}</td>
                <td>{enzyme.cutBottom}</td>
                <td>{enzyme.overhang}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : null}
    <WarningList errors={library.errors} warnings={library.warnings} />
  </div>
);

const MethylationView = ({
  modificationsText,
  result,
  rulesText,
  selected,
  setModificationsText,
  setRulesText,
  setSelected,
}: {
  modificationsText: string;
  result: MethylationResult;
  rulesText: string;
  selected: Set<string>;
  setModificationsText: (value: string) => void;
  setRulesText: (value: string) => void;
  setSelected: (value: Set<string>) => void;
}) => (
  <div className="ibf-enzyme__result">
    <EnzymeChips selected={selected} setSelected={setSelected} />
    <div className="ibf-enzyme__field-grid">
      <label className="ibf-enzyme__field">
        <span>{langFormat("enzymeTools.modifications")}</span>
        <textarea
          value={modificationsText}
          onChange={(event) => setModificationsText(event.currentTarget.value)}
        />
      </label>
      <label className="ibf-enzyme__field">
        <span>{langFormat("enzymeTools.rules")}</span>
        <textarea
          value={rulesText}
          onChange={(event) => setRulesText(event.currentTarget.value)}
        />
      </label>
    </div>
    {!result.ok ? (
      <div className="ibf-enzyme__result--invalid">{result.reason}</div>
    ) : (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("enzymeTools.metric.totalSites"),
              value: result.summary.totalSites,
            },
            {
              label: langFormat("enzymeTools.metric.cuttable"),
              value: result.summary.cutCount,
            },
            {
              label: langFormat("enzymeTools.metric.blocked"),
              value: result.summary.blockedCount,
            },
            {
              label: langFormat("enzymeTools.metric.rules"),
              value: result.summary.ruleCount,
            },
          ]}
        />
        <div className="ibf-enzyme__table-wrap">
          <table className="ibf-enzyme__table">
            <thead>
              <tr>
                <th>{langFormat("enzymeTools.col.enzyme")}</th>
                <th>{langFormat("enzymeTools.col.totalSites")}</th>
                <th>{langFormat("enzymeTools.col.cuttable")}</th>
                <th>{langFormat("enzymeTools.col.blocked")}</th>
                <th>{langFormat("enzymeTools.col.cutPositions")}</th>
              </tr>
            </thead>
            <tbody>
              {result.enzymeResults.map((row) => (
                <tr key={row.enzyme}>
                  <td>{row.enzyme}</td>
                  <td>{row.totalSites}</td>
                  <td>{row.cutCount}</td>
                  <td>{row.blockedCount}</td>
                  <td>{formatPositions(row.cutPositions)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {result.blockedSites.length ? (
          <div className="ibf-enzyme__table-wrap">
            <table className="ibf-enzyme__table">
              <thead>
                <tr>
                  <th>{langFormat("enzymeTools.col.enzyme")}</th>
                  <th>{langFormat("enzymeTools.col.position")}</th>
                  <th>{langFormat("enzymeTools.col.strand")}</th>
                  <th>{langFormat("enzymeTools.col.rule")}</th>
                </tr>
              </thead>
              <tbody>
                {result.blockedSites.map((site, index) => (
                  <tr key={`${site.enzyme}:${site.cut}:${index}`}>
                    <td>{site.enzyme}</td>
                    <td>{site.cut + 1}</td>
                    <td>{site.strand === 1 ? "+" : "-"}</td>
                    <td>
                      {site.blockedBy.map((rule) => rule.ruleId).join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <WarningList warnings={result.warnings} />
      </>
    )}
  </div>
);

const needsSequence = (mode: EnzymeMode) =>
  mode === "restriction" ||
  mode === "digest" ||
  mode === "gel" ||
  mode === "methylation";

const EnzymeToolsDialog = ({
  initialSequence,
  initialCircular,
  inputContext,
  initialTool,
  isOpen,
  onClose,
  onPublishResult,
  presentation = "dialog",
}: {
  initialSequence?: string | null;
  initialCircular?: boolean;
  inputContext?: ToolInputContext;
  initialTool?: string | null;
  isOpen: boolean;
  onClose: () => void;
  onPublishResult?: (
    start: number,
    end: number,
    result: {
      color?: string;
      focus?: boolean;
      id: string;
      inputScope: "manual" | "whole_sequence";
      kind: "digest";
      label: string;
      parameters: Record<string, boolean | string[]>;
      sourceCircular: boolean;
      sourceSequence: string;
      toolId: string;
    },
  ) => void;
  presentation?: "dialog" | "dock";
}) => {
  const [activeId, setActiveId] = useState<EnzymeToolId>(
    "enzymes.restriction-sites",
  );
  const [inputScope, setInputScope] = useState<ToolInputScope>("manual");
  const [sequence, setSequence] = useState(initialSequence || DEFAULT_SEQUENCE);
  const [circular, setCircular] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(
    new Set(DEFAULT_SELECTED),
  );
  const [left, setLeft] = useState<EndState>({
    enzyme: "EcoRI",
    kind: "5'",
    mode: "enzyme",
    overhang: "AATT",
  });
  const [right, setRight] = useState<EndState>({
    enzyme: "MfeI",
    kind: "5'",
    mode: "enzyme",
    overhang: "AATT",
  });
  const [manualFragments, setManualFragments] = useState(
    DEFAULT_MANUAL_FRAGMENTS,
  );
  const [minSize, setMinSize] = useState("100");
  const [maxSize, setMaxSize] = useState("10000");
  const [resolution, setResolution] = useState("0.025");
  const [entriesText, setEntriesText] = useState(DEFAULT_CUSTOM);
  const [favoritesText, setFavoritesText] = useState("ProjectSticky");
  const [panelsText, setPanelsText] = useState(DEFAULT_PANELS);
  const [includeBuiltIns, setIncludeBuiltIns] = useState(false);
  const [modificationsText, setModificationsText] = useState(
    DEFAULT_MODIFICATIONS,
  );
  const [rulesText, setRulesText] = useState(DEFAULT_RULES);

  useEffect(() => {
    if (
      isOpen &&
      initialTool &&
      VISIBLE_ENZYME_TOOLS.some((tool) => tool.id === initialTool)
    ) {
      setActiveId(initialTool as EnzymeToolId);
    }
  }, [initialTool, isOpen]);

  useEffect(() => {
    if (!isOpen || !initialSequence) return;
    const cleaned = cleanDna(initialSequence);
    if (cleaned) {
      setSequence(cleaned);
      // In the editor, the virtual gel should describe the open map by default.
      // Manual fragment sizes remain available as an explicit override.
      setManualFragments("");
    }
  }, [initialSequence, isOpen]);

  useEffect(() => {
    if (!isOpen || typeof initialCircular !== "boolean") return;
    setCircular(initialCircular);
  }, [initialCircular, isOpen]);

  const active =
    VISIBLE_ENZYME_TOOLS.find((tool) => tool.id === activeId) ??
    DEFAULT_ENZYME_TOOL;
  const inputContract = findToolJs(active.id) as EnzymeInputContract | null;
  const allowedInputScopes = inputContract?.allowedInputScopes ?? ["manual"];
  const availableScopes = {
    feature: false,
    manual: true,
    selection: false,
    whole_sequence: Boolean(inputContext?.document && initialSequence),
  };
  const preferredInputScope = chooseAvailableInputScope({
    allowedInputScopes,
    availableScopes,
    defaultInputScope: inputContract?.defaultInputScope,
  }) as ToolInputScope;

  useEffect(() => {
    if (!isOpen || !needsSequence(active.mode)) return;
    setInputScope(preferredInputScope);
    if (preferredInputScope === "whole_sequence") {
      const currentSequence = cleanDna(initialSequence ?? "");
      if (currentSequence) setSequence(currentSequence);
      if (typeof initialCircular === "boolean") setCircular(initialCircular);
    }
  }, [
    active.id,
    active.mode,
    initialCircular,
    initialSequence,
    isOpen,
    preferredInputScope,
  ]);

  const changeInputScope = (nextScope: ToolInputScope) => {
    setInputScope(nextScope);
    if (nextScope === "whole_sequence") {
      const currentSequence = cleanDna(initialSequence ?? "");
      if (currentSequence) setSequence(currentSequence);
      if (typeof initialCircular === "boolean") setCircular(initialCircular);
    }
  };
  const changeSequence = (value: string) => {
    setInputScope("manual");
    setSequence(value);
  };
  const changeCircular = (value: boolean) => {
    setInputScope("manual");
    setCircular(value);
  };
  const cleanSequence = cleanDna(sequence);
  const scanLimited = cleanSequence.length > RESTRICTION_MAX_BP;

  const cutRows = useMemo(
    () =>
      !cleanSequence || scanLimited
        ? []
        : BUILT_IN_ENZYMES.map((enzyme) => ({
            name: enzyme.name,
            positions: findCutSites(cleanSequence, enzyme, { circular }),
          })),
    [circular, cleanSequence, scanLimited],
  );
  const summary = useMemo<Summary | null>(() => {
    if (!cleanSequence || scanLimited) return null;
    return restrictionSummary(cleanSequence.length, cutRows) as Summary;
  }, [cleanSequence, cutRows, scanLimited]);
  const cutters = useMemo(
    () => (summary?.enzymes ?? []).filter((row) => row.cutCount > 0),
    [summary],
  );
  const selectedCutRows = useMemo(
    () => cutRows.filter((row) => selected.has(row.name)),
    [cutRows, selected],
  );
  const digestResult = useMemo(() => {
    if (!cleanSequence || scanLimited) return null;
    return digest(cleanSequence.length, selectedCutRows, [...selected], {
      circular,
    }) as { fragments: DigestFragment[]; sizes: number[]; cutCount: number };
  }, [circular, cleanSequence, scanLimited, selected, selectedCutRows]);
  const manualSizes = useMemo(
    () => parseFragmentSizes(manualFragments),
    [manualFragments],
  );
  const gel = useMemo(
    () =>
      runVirtualGel(
        manualSizes.length ? manualSizes : (digestResult?.fragments ?? []),
        {
          maxSize: numberOr(maxSize, 10000),
          minSize: numberOr(minSize, 100),
          resolution: numberOr(resolution, 0.025),
        },
      ),
    [digestResult, manualSizes, maxSize, minSize, resolution],
  );
  const mapLinked = Boolean(
    onPublishResult &&
      initialSequence &&
      cleanDna(initialSequence) === cleanSequence &&
      Boolean(initialCircular) === circular,
  );
  const showDigestFragmentsOnMap = mapLinked
    ? () => {
        (digestResult?.fragments ?? []).forEach((fragment, index) => {
          const range = digestFragmentSelectionRange(
            cleanSequence.length,
            fragment,
            { circular },
          ) as { start: number; end: number } | null;
          if (!range) return;
          onPublishResult?.(range.start, range.end, {
            color: ["#2563eb", "#0891b2", "#0d9488", "#4f46e5"][index % 4],
            focus: false,
            id: `enzyme-tool-fragment-${index + 1}-${fragment.start}-${fragment.end}`,
            inputScope: inputScope === "manual" ? "manual" : "whole_sequence",
            kind: "digest",
            label: `${langFormat("enzymeTools.result.fragment")} ${index + 1} · ${fmtBp(fragment.length)}`,
            parameters: {
              circular,
              enzymes: [...selected],
            },
            sourceCircular: circular,
            sourceSequence: cleanSequence,
            toolId: active.id,
          });
        });
      }
    : undefined;
  const compatibleResult = useMemo(
    () => runCompatibleEnds(endInput(left), endInput(right)),
    [left, right],
  );
  const library = useMemo(
    () =>
      buildCustomLibrary(parseCustomEntries(entriesText), {
        favoriteNames: parseNameList(favoritesText),
        includeBuiltIns,
        panels: parsePanels(panelsText),
      }),
    [entriesText, favoritesText, includeBuiltIns, panelsText],
  );
  const methylationResult = useMemo(() => {
    const enzymeList = BUILT_IN_ENZYMES.filter((enzyme) =>
      selected.has(enzyme.name),
    );
    return runMethylationScan(cleanSequence, enzymeList, {
      circular,
      modifications: parseModifications(modificationsText),
      rules: parseRules(rulesText),
    });
  }, [circular, cleanSequence, modificationsText, rulesText, selected]);

  return (
    <ToolSurface isOpen={isOpen} onClose={onClose} presentation={presentation}>
      <div className="ibf-enzyme__body">
        <nav
          className="ibf-enzyme__nav"
          aria-label={langFormat("enzymeTools.title")}
        >
          {VISIBLE_ENZYME_TOOLS.map((tool) => (
            <button
              type="button"
              key={tool.id}
              className={`ibf-enzyme__nav-item${tool.id === active.id ? " is-active" : ""}`}
              onClick={() => setActiveId(tool.id)}
            >
              {toolLabel({ id: tool.id, label: tool.label })}
            </button>
          ))}
        </nav>
        <div className="ibf-enzyme__panel">
          {needsSequence(active.mode) ? (
            <>
              <ToolInputContextHeader
                allowedScopes={allowedInputScopes}
                availableScopes={availableScopes}
                context={inputContext}
                onScopeChange={changeInputScope}
                scope={inputScope}
              />
              <SequenceInput
                circular={circular}
                readOnly={inputScope !== "manual"}
                sequence={sequence}
                setCircular={changeCircular}
                setSequence={changeSequence}
              />
            </>
          ) : null}
          {active.mode === "restriction" ? (
            <RestrictionSitesView
              cutters={cutters}
              scanLimited={scanLimited}
              sequenceLength={cleanSequence.length}
              summary={summary}
            />
          ) : null}
          {active.mode === "digest" ? (
            <DigestView
              digestResult={digestResult}
              onShowOnMap={showDigestFragmentsOnMap}
              selected={selected}
              setSelected={setSelected}
            />
          ) : null}
          {active.mode === "gel" ? (
            <VirtualGelView
              digestFragments={digestResult?.fragments ?? []}
              gel={gel}
              manualFragments={manualFragments}
              maxSize={maxSize}
              minSize={minSize}
              onShowOnMap={
                manualSizes.length ? undefined : showDigestFragmentsOnMap
              }
              resolution={resolution}
              selected={selected}
              setManualFragments={setManualFragments}
              setMaxSize={setMaxSize}
              setMinSize={setMinSize}
              setResolution={setResolution}
              setSelected={setSelected}
            />
          ) : null}
          {active.mode === "compatible" ? (
            <CompatibleView
              left={left}
              result={compatibleResult}
              right={right}
              setLeft={setLeft}
              setRight={setRight}
            />
          ) : null}
          {active.mode === "custom" ? (
            <CustomLibraryView
              entriesText={entriesText}
              favoritesText={favoritesText}
              includeBuiltIns={includeBuiltIns}
              library={library}
              panelsText={panelsText}
              setEntriesText={setEntriesText}
              setFavoritesText={setFavoritesText}
              setIncludeBuiltIns={setIncludeBuiltIns}
              setPanelsText={setPanelsText}
            />
          ) : null}
          {active.mode === "methylation" ? (
            <MethylationView
              modificationsText={modificationsText}
              result={methylationResult}
              rulesText={rulesText}
              selected={selected}
              setModificationsText={setModificationsText}
              setRulesText={setRulesText}
              setSelected={setSelected}
            />
          ) : null}
        </div>
      </div>
    </ToolSurface>
  );
};

export default EnzymeToolsDialog;
