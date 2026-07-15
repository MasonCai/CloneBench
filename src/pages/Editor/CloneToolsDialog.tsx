import "./CloneToolsDialog.css";

import { Checkbox } from "@blueprintjs/core";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import ToolWorkspaceDialog from "@/components/ToolWorkspaceDialog";
import {
  appendCloneHistory,
  buildCloneHistoryEntry,
  summarizeCloneHistory,
} from "@/features/cloning/cloneHistory.js";
import {
  buildConstructionHistory,
  createCloneInputSource,
} from "@/features/cloning/cloneInputProvenance.js";
import { planClone } from "@/features/cloning/clonePlan.js";
import { buildCloneWorkflow } from "@/features/cloning/cloneWorkflow.js";
import { fromBlunt, length as dseqLength } from "@/features/cloning/dseq.js";
import { mutagenesisWorkflow } from "@/features/cloning/mutagenesisWorkflow.js";
import { recombinationAssembly } from "@/features/cloning/recombinationAssembly.js";
import { taOverhangClone } from "@/features/cloning/taOverhangClone.js";
import { ENZYMES } from "@/features/enzymes/restrictionEnzymes.js";
import { langFormat } from "@/lang";

import { PlasmidGlyph } from "../Library/PlasmidGlyph";
import { toolLabel } from "./toolLabel";

// Tools > Clone surface. It is a thin UI over deterministic clone engines in
// src/features/cloning; the component only parses form fields and renders engine
// output, including explicit failure reasons.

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
    <section className="ibf-clone-tools ibf-clone-tools--dock ibf-tool-dock">
      {children}
    </section>
  ) : (
    <ToolWorkspaceDialog
      windowId="clone"
      defaultPreset="wide"
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("cloneTools.title")}
      icon="git-branch"
      className="ibf-clone-tools"
    >
      {children}
    </ToolWorkspaceDialog>
  );

const CLONE_TOOLS = [
  { id: "clone.plan", label: "Plan cloning", mode: "plan" },
  {
    id: "clone.workflow",
    label: "Clone workflow graph",
    mode: "workflow",
    internal: true,
  },
  {
    id: "clone.history",
    label: "Clone history",
    mode: "history",
    internal: true,
  },
  {
    id: "clone.restriction",
    label: "Restriction cloning",
    mode: "restriction",
  },
  {
    id: "clone.terminal-homology",
    label: "Homology assembly",
    mode: "homology",
  },
  {
    id: "clone.type-iis",
    label: "Type IIS assembly",
    mode: "typeIis",
  },
  { id: "clone.overhang-ta", label: "A/T overhang cloning", mode: "ta" },
  {
    id: "clone.recombination-assembly",
    label: "Site-specific recombination assembly",
    mode: "recombination",
  },
  {
    id: "clone.mutagenesis-workflow",
    label: "Mutagenesis workflow",
    mode: "mutagenesis",
  },
] as const;

type CloneTool = (typeof CLONE_TOOLS)[number];
type CloneToolId = CloneTool["id"];
type CloneMode = CloneTool["mode"];
const isVisibleCloneTool = (tool: CloneTool) =>
  !("internal" in tool && tool.internal);
const DEFAULT_CLONE_TOOL = CLONE_TOOLS[0]!;
const VISIBLE_CLONE_TOOLS = CLONE_TOOLS.filter(isVisibleCloneTool);

export const CLONE_TOOL_IDS = new Set<string>(
  VISIBLE_CLONE_TOOLS.map((tool) => tool.id),
);

type ActiveCloneTool = CloneTool & { mode: CloneMode };
type CloneStrategy = "restriction" | "gibson" | "goldenGate";
type MutationMode = "snv" | "insertion" | "deletion" | "replacement";

type EnzymeEntry = {
  name: string;
  site: string;
  cutBottom: number;
  cutTop: number;
  length: number;
  overhang: string;
};

type CloneJunction = {
  leftEnzyme?: string | null;
  pos?: number;
  rightEnzyme?: string | null;
};

type Dseq = {
  circular?: boolean;
  crick?: string;
  junctions?: CloneJunction[];
  ovhg?: number;
  watson: string;
};

export type CloneProductMapInput = {
  circular: boolean;
  constructionHistory?: Record<string, unknown>;
  junctions?: CloneJunction[];
  name: string;
  primers?: Array<{
    end: number;
    name: string;
    sequence: string;
    start: number;
    strand: 1 | -1;
  }>;
  sequence: string;
};

type CloneProductSaveHandler = (
  product: CloneProductMapInput,
) => Promise<void> | void;

type CloneInputRole = "vector" | "insert" | "part" | "template";

type CloneInputSource = {
  circular: boolean;
  documentId: string | null;
  documentName: string;
  documentVersion: number | null;
  end: number;
  length: number;
  role: CloneInputRole;
  sequence: string;
  sourceKind: "library" | "draft" | "manual";
  start: number;
};

const makeCloneInputSource = createCloneInputSource as unknown as (input: {
  circular: boolean;
  documentId?: string | null;
  documentName: string;
  documentVersion?: number | null;
  role: CloneInputRole;
  sequence: string;
  sourceKind: "library" | "draft" | "manual";
}) => CloneInputSource;

const makeConstructionHistory = buildConstructionHistory as unknown as (input: {
  assumptions?: string[];
  enzymes?: string[];
  junctions?: Record<string, unknown>[];
  method: string;
  primers?: CloneProductMapInput["primers"];
  sources?: CloneInputSource[];
  steps?: Array<Record<string, unknown>>;
  warnings?: string[];
}) => Record<string, unknown>;

type ProductEntry = {
  junctions?: unknown[];
  orientation?: string;
  product: Dseq;
};

type CloneEngineResult = {
  junctions?: unknown[];
  order?: number[];
  orientations?: number[];
  overlaps?: { len: number; seq: string }[];
  product: Dseq | null;
  products?: ProductEntry[];
  reason?: string;
  summary?: Record<string, unknown> | null;
  steps?: { note?: string; op?: string }[];
  warnings?: string[];
};

type PlanResult = CloneEngineResult & {
  ok: boolean;
  provenance?: { assumptions?: string[] };
  steps?: { note?: string; op?: string }[];
  strategy: string;
};

type WorkflowResult = {
  ok: boolean;
  reason?: string;
  workflow: {
    checklist: { label: string; op: string; status: string }[];
    edges: { from: string; kind: string; to: string }[];
    nodes: { id: string; label: string; status: string; type: string }[];
    reason?: string;
    status: string;
    title: string;
    warnings: string[];
  } | null;
};

type HistoryEntry = {
  id: string;
  label: string;
  product: {
    circular: boolean | null;
    digest: string | null;
    length: number | null;
  };
  status: string;
  strategy: string;
};

type HistoryResult = {
  entry: HistoryEntry | null;
  ok: boolean;
  reason?: string;
};

const runPlanClone = planClone as unknown as (params: unknown) => PlanResult;
const runWorkflow = buildCloneWorkflow as unknown as (
  planOrHistory: unknown,
  opts?: unknown,
) => WorkflowResult;
const runHistoryEntry = buildCloneHistoryEntry as unknown as (
  plan: unknown,
  opts?: unknown,
) => HistoryResult;
const runAppendHistory = appendCloneHistory as unknown as (
  history: HistoryEntry[],
  entry: HistoryEntry | null,
) => { added: boolean; history: HistoryEntry[]; ok: boolean; reason?: string };
const runHistorySummary = summarizeCloneHistory as unknown as (
  history: HistoryEntry[],
) => { failures: number; successes: number; total: number };
const runTaOverhangClone = taOverhangClone as unknown as (
  params: unknown,
) => CloneEngineResult;
const runRecombinationAssembly = recombinationAssembly as unknown as (
  parts: string[],
  sites: { name: string; sequence: string }[],
  opts: { circular: boolean },
) => CloneEngineResult;
const runMutagenesisWorkflow = mutagenesisWorkflow as unknown as (
  params: unknown,
) => PlanResult & {
  mutation?: { type?: string } | null;
  primers?: {
    forward?: {
      end?: number;
      seq?: string;
      start?: number;
      tm?: number;
    } | null;
    pairTmDiff?: number | null;
    reverse?: {
      end?: number;
      seq?: string;
      start?: number;
      tm?: number;
    } | null;
  };
};

const ALL_ENZYMES = ENZYMES as unknown as EnzymeEntry[];
const COMMON_RE_NAMES = [
  "EcoRI",
  "BamHI",
  "HindIII",
  "XhoI",
  "SalI",
  "XbaI",
  "SpeI",
  "NheI",
  "NotI",
  "NcoI",
  "NdeI",
  "KpnI",
  "PstI",
];
const COMMON_RE = COMMON_RE_NAMES.map((name) =>
  ALL_ENZYMES.find((enzyme) => enzyme.name === name),
).filter((enzyme): enzyme is EnzymeEntry => Boolean(enzyme));
const TYPE_IIS = ALL_ENZYMES.filter(
  (enzyme) => Math.max(enzyme.cutTop, enzyme.cutBottom) > enzyme.length,
);
const byName = new Map(ALL_ENZYMES.map((enzyme) => [enzyme.name, enzyme]));

const BSAI = (byName.get("BsaI") ?? TYPE_IIS[0] ?? ALL_ENZYMES[0]) as
  | EnzymeEntry
  | undefined;
const BSAI_RC_SITE = "GAGACC";
const bsaIPart = (left: string, cargo: string, right: string) =>
  `${BSAI?.site ?? "GGTCTC"}A${left}${cargo}${right}T${BSAI_RC_SITE}`;

const EXAMPLE_RE_VECTOR = "GAATTCAA" + "GGATCC" + "TTTTCCCCAAAAGGGG";
const EXAMPLE_RE_INSERT = "GAATTC" + "ATGAAACCCGGGTTT" + "GGATCC";
const EXAMPLE_GIBSON_FRAGMENTS = [
  "ACGTACGTACGTACGTACGT" + "GCATGCATGCATGCAT" + "TTGGCCAATTGGCCAATTGG",
  "TTGGCCAATTGGCCAATTGG" + "TTAATTAATTAATTAA" + "ACGTACGTACGTACGTACGT",
].join("\n");
const EXAMPLE_GG_PARTS = [
  bsaIPart("AATG", "CCCAAATTT", "GCTT"),
  bsaIPart("GCTT", "GGGTTTAAA", "AATG"),
].join("\n");
const EXAMPLE_RECOMBINATION_SITES = [
  "RS1 AAGGTTCC",
  "RS2 CCGGAATT",
  "RS3 TTCCAAGG",
].join("\n");
const EXAMPLE_RECOMBINATION_PARTS = [
  "TTCCAAGGAAAACCCCAAGGTTCC",
  "AAGGTTCCGGGGTTTTCCGGAATT",
  "CCGGAATTCCCCAAAATTCCAAGG",
].join("\n");
const EXAMPLE_MUT_TEMPLATE =
  "TTGACCGTACGATCGTACGCTAGCTGACGATCGTACGCTGATGAAACCCGGGTTTAAACCCGGGAAATTTCCCGGGAAATTTCCCGGGCGATCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAAT";

const buildRestrictionInsertExample = (left: EnzymeEntry, right: EnzymeEntry) =>
  `${left.site}ATGAAACCCGGGTTT${right.site}`;

const cleanDna = (value: string) =>
  value
    .toUpperCase()
    .replace(/U/g, "T")
    .replace(/[^ACGTN]/g, "");

const lineCount = (value: string) =>
  value.trim() ? value.split(/\r?\n/).length : 0;

const splitLines = (value: string) =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

const parsePositiveInt = (value: string, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
};

const parseOneBased = (value: string) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  const integer = Math.trunc(parsed);
  return integer > 0 ? integer - 1 : null;
};

const formatBp = (value?: number | null) =>
  typeof value === "number" && Number.isFinite(value)
    ? `${value.toLocaleString()} bp`
    : "-";

const fmt = (value: number | null | undefined, suffix = "") =>
  typeof value === "number" && Number.isFinite(value)
    ? `${Number(value.toFixed(2))}${suffix}`
    : "-";

const productLength = (product?: Dseq | null) => {
  if (!product) return null;
  try {
    return dseqLength(product);
  } catch {
    return product.watson?.length ?? null;
  }
};

const sequenceMeta = (value: string) =>
  langFormat("cloneTools.sequenceMeta", {
    count: String(cleanDna(value).length),
    lines: String(lineCount(value)),
  });

const listMeta = (value: string) =>
  langFormat("cloneTools.listMeta", {
    count: String(splitLines(value).length),
    lines: String(lineCount(value)),
  });

const strategyLabel = (strategy: string) =>
  langFormat(`cloneTools.strategy.${strategy}`);

const WORKFLOW_LABEL_KEYS: Record<string, string> = {
  "digest-vector": "cloneTools.workflow.digestVector",
  "digest-insert": "cloneTools.workflow.digestInsert",
  "find-terminal-overlaps": "cloneTools.workflow.findTerminalOverlaps",
  "assemble-overlaps": "cloneTools.workflow.assembleOverlaps",
  "type-iis-digest": "cloneTools.workflow.typeIisDigest",
  "overhang-order": "cloneTools.workflow.overhangOrder",
  "scarless-ligate": "cloneTools.workflow.scarlessLigate",
  ligate: "cloneTools.workflow.ligate",
  "validate-mutation": "cloneTools.workflow.validateMutation",
  "design-mutagenic-primers": "cloneTools.workflow.designMutagenicPrimers",
  "assemble-edited-template": "cloneTools.workflow.assembleEditedTemplate",
  "review-qc-warnings": "cloneTools.workflow.reviewQcWarnings",
  "Digest vector": "cloneTools.workflow.digestVector",
  "Digest insert": "cloneTools.workflow.digestInsert",
  "Find terminal overlaps": "cloneTools.workflow.findTerminalOverlaps",
  "Assemble overlaps": "cloneTools.workflow.assembleOverlaps",
  "Digest Type IIS parts": "cloneTools.workflow.typeIisDigest",
  "Resolve overhang order": "cloneTools.workflow.overhangOrder",
  "Ligate scarless product": "cloneTools.workflow.scarlessLigate",
  "Ligate compatible ends": "cloneTools.workflow.ligate",
  "No valid product": "cloneTools.workflow.noValidProduct",
  Product: "cloneTools.workflow.product",
  "Workflow failed": "cloneTools.workflow.failed",
};

const WARNING_LABEL_KEYS: Record<string, string> = {
  "A/T overhang cloning is non-directional; multiple insert orientations were produced":
    "cloneTools.warning.taNonDirectional",
  "forward: possible hairpin complementarity":
    "cloneTools.warning.forwardHairpin",
  "forward: possible self-dimer complementarity":
    "cloneTools.warning.forwardSelfDimer",
  "forward: GC-rich 3' tail may increase nonspecific priming":
    "cloneTools.warning.forwardGcTail",
  "reverse: possible hairpin complementarity":
    "cloneTools.warning.reverseHairpin",
  "reverse: possible self-dimer complementarity":
    "cloneTools.warning.reverseSelfDimer",
};

const keyedLabel = (prefix: string, value: string) => {
  const key = `${prefix}.${value}`;
  const translated = langFormat(key);
  return translated === key ? value : translated;
};

const workflowLabel = (value: string) => {
  const key = WORKFLOW_LABEL_KEYS[value];
  return key ? langFormat(key) : value;
};

const stepNote = (step: { note?: string; op?: string }) => {
  if (!step.op) return step.note ?? "-";
  const key = `cloneTools.stepNote.${step.op}`;
  const translated = langFormat(key);
  return translated === key ? (step.note ?? "-") : translated;
};

const warningLabel = (value: string) => {
  const key = WARNING_LABEL_KEYS[value];
  return key ? langFormat(key) : value;
};

const statusLabel = (status: string) => keyedLabel("cloneTools.status", status);

const nodeTypeLabel = (type: string) => keyedLabel("cloneTools.node", type);

const mutationFrom = ({
  alt,
  end,
  mode,
  position,
  ref,
  start,
}: {
  alt: string;
  end: string;
  mode: MutationMode;
  position: string;
  ref: string;
  start: string;
}) => {
  if (mode === "snv") {
    const pos = parseOneBased(position);
    return {
      pos: pos ?? Number.NaN,
      ref: cleanDna(ref).slice(0, 1),
      alt: cleanDna(alt).slice(0, 1),
    };
  }
  if (mode === "insertion") {
    const pos = parseOneBased(position);
    return { pos: pos == null ? Number.NaN : pos + 1, insert: cleanDna(alt) };
  }
  const startZero = parseOneBased(start);
  const endOne = Number(end);
  return {
    start: startZero ?? Number.NaN,
    end: Number.isFinite(endOne) ? Math.trunc(endOne) : Number.NaN,
    alt: mode === "replacement" ? cleanDna(alt) : "",
  };
};

const parseSites = (value: string) =>
  splitLines(value).map((line) => {
    const [name = "", sequence = ""] = line.split(/[\s,]+/);
    return { name, sequence };
  });

const WarningList = ({
  assumptions,
  reason,
  warnings,
}: {
  assumptions?: string[];
  reason?: string | null;
  warnings?: string[];
}) => {
  const items = [...(reason ? [reason] : []), ...(warnings ?? [])];
  if (!items.length && !assumptions?.length) {
    return (
      <div className="ibf-clone-tools__ok">
        {langFormat("cloneTools.noWarnings")}
      </div>
    );
  }
  return (
    <>
      {items.length ? (
        <div className="ibf-clone-tools__warnings">
          <strong>
            {langFormat(reason ? "cloneTools.reason" : "cloneTools.warnings")}
          </strong>
          <ul>
            {items.map((item, index) => (
              <li key={`${item}:${index}`}>{warningLabel(item)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {assumptions?.length ? (
        <div className="ibf-clone-tools__assumptions">
          <strong>{langFormat("cloneTools.assumptions")}</strong>
          <ul>
            {assumptions.map((item, index) => (
              <li key={`${item}:${index}`}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
};

const SourceIdentity = ({ source }: { source: CloneInputSource }) => (
  <div className="ibf-clone-tools__source" data-role={source.role}>
    <strong>{langFormat(`cloneTools.sourceRole.${source.role}`)}</strong>
    <span>
      {source.documentName}
      {source.sourceKind !== "manual" && source.documentVersion
        ? ` · ${langFormat("cloneTools.sourceVersion", {
            version: source.documentVersion,
          })}`
        : source.sourceKind === "manual"
          ? ` · ${langFormat("cloneTools.sourceManual")}`
          : ` · ${langFormat("cloneTools.sourceCurrent")}`}
    </span>
    <small>
      {langFormat("cloneTools.sourceCoordinates", {
        end: source.end + 1,
        length: source.length,
        start: source.start + 1,
      })}
    </small>
  </div>
);

const MetricGrid = ({
  items,
}: {
  items: { label: string; value: ReactNode }[];
}) => (
  <div className="ibf-clone-tools__metrics">
    {items.map((item) => (
      <div key={item.label}>
        <span>{item.label}</span>
        <strong>{item.value}</strong>
      </div>
    ))}
  </div>
);

const productMapInput = (
  product: Dseq,
  title: string,
): CloneProductMapInput => ({
  circular: Boolean(product.circular),
  junctions: product.junctions,
  name: title,
  sequence: product.watson,
});

const ProductActions = ({
  onOpenProduct,
  onSaveProduct,
  product,
  title,
}: {
  onOpenProduct?: (product: CloneProductMapInput) => void;
  onSaveProduct?: CloneProductSaveHandler;
  product: Dseq;
  title: string;
}) => {
  const savingRef = useRef(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const payload = productMapInput(product, title);
  const saveProduct = async () => {
    if (!onSaveProduct || savingRef.current) return;
    savingRef.current = true;
    setSaveBusy(true);
    try {
      await onSaveProduct(payload);
    } finally {
      savingRef.current = false;
      setSaveBusy(false);
    }
  };
  return (
    <div className="ibf-clone-tools__product-actions">
      {onOpenProduct ? (
        <button
          type="button"
          className="ibf-clone-tools__open-product"
          onClick={() => onOpenProduct(payload)}
        >
          {langFormat("cloneTools.openProductMap")}
        </button>
      ) : null}
      {onSaveProduct ? (
        <button
          type="button"
          className="ibf-clone-tools__open-product"
          aria-busy={saveBusy}
          disabled={saveBusy}
          onClick={() => void saveProduct()}
        >
          {langFormat("cloneTools.saveProductToLibrary")}
          {saveBusy ? "…" : ""}
        </button>
      ) : null}
    </div>
  );
};

const ProductCard = ({
  onOpenProduct,
  onSaveProduct,
  product,
  title,
}: {
  onOpenProduct?: (product: CloneProductMapInput) => void;
  onSaveProduct?: CloneProductSaveHandler;
  product: Dseq | null | undefined;
  title?: string;
}) => {
  const length = productLength(product);
  if (!product || length == null) {
    return (
      <div className="ibf-clone-tools__invalid">
        {langFormat("cloneTools.noProduct")}
      </div>
    );
  }
  const productTitle = title ?? langFormat("cloneTools.product");
  return (
    <div className="ibf-clone-tools__product">
      <PlasmidGlyph circular={Boolean(product.circular)} length={length} />
      <div className="ibf-clone-tools__product-copy">
        <strong>{productTitle}</strong>
        <span>
          {langFormat(
            product.circular ? "cloneTools.circular" : "cloneTools.linear",
          )}
          {" · "}
          {formatBp(length)}
        </span>
        <ProductActions
          onOpenProduct={onOpenProduct}
          onSaveProduct={onSaveProduct}
          product={product}
          title={productTitle}
        />
        <textarea readOnly value={product.watson ?? ""} />
      </div>
    </div>
  );
};

const SequenceField = ({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) => (
  <label className="ibf-clone-tools__field">
    <span className="ibf-clone-tools__field-head">
      <span>{label}</span>
      <span className="ibf-clone-tools__field-meta">{sequenceMeta(value)}</span>
    </span>
    <textarea
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  </label>
);

const ListField = ({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) => (
  <label className="ibf-clone-tools__field">
    <span className="ibf-clone-tools__field-head">
      <span>{label}</span>
      <span className="ibf-clone-tools__field-meta">{listMeta(value)}</span>
    </span>
    <textarea
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  </label>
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
    <div className="ibf-clone-tools__chips">
      {COMMON_RE.map((enzyme) => (
        <button
          type="button"
          key={enzyme.name}
          className={`ibf-clone-tools__chip${
            selected.has(enzyme.name) ? " is-on" : ""
          }`}
          onClick={() => toggle(enzyme.name)}
        >
          {enzyme.name}
        </button>
      ))}
    </div>
  );
};

const EngineResultView = ({
  onOpenProduct,
  onSaveProduct,
  result,
  title,
}: {
  onOpenProduct?: (product: CloneProductMapInput) => void;
  onSaveProduct?: CloneProductSaveHandler;
  result: CloneEngineResult | PlanResult;
  title?: string;
}) => {
  const products = result.products ?? [];
  const junctionCount = result.junctions?.length ?? 0;
  const overlapCount = result.overlaps?.length ?? 0;
  // Homology assembly (e.g. Gibson) joins parts by sequence overlap, not enzyme
  // junctions — reporting "Junctions 0" beside a filled overlaps list reads as a
  // failure when it is not. Show the metric that actually describes the join so
  // methods compare like-for-like.
  const joinMetric =
    overlapCount > 0 && junctionCount === 0
      ? { label: langFormat("cloneTools.metric.overlaps"), value: overlapCount }
      : {
          label: langFormat("cloneTools.metric.junctions"),
          value: junctionCount,
        };
  const primaryTitle =
    products.length > 1
      ? langFormat("cloneTools.productOption", {
          index: 1,
          title: title ?? langFormat("cloneTools.product"),
        })
      : title;
  return (
    <div className="ibf-clone-tools__result">
      <ProductCard
        onOpenProduct={onOpenProduct}
        onSaveProduct={onSaveProduct}
        product={result.product}
        title={primaryTitle}
      />
      <MetricGrid
        items={[
          {
            label: langFormat("cloneTools.metric.products"),
            value: products.length || (result.product ? 1 : 0),
          },
          joinMetric,
          {
            label: langFormat("cloneTools.metric.warnings"),
            value: result.warnings?.length ?? 0,
          },
        ]}
      />
      {products.length > 1 ? (
        <div className="ibf-clone-tools__table-wrap">
          <table className="ibf-clone-tools__table">
            <thead>
              <tr>
                <th>{langFormat("cloneTools.col.product")}</th>
                <th>{langFormat("cloneTools.col.length")}</th>
                <th>{langFormat("cloneTools.col.topology")}</th>
                <th>{langFormat("cloneTools.col.orientation")}</th>
                <th>{langFormat("cloneTools.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {products.map((entry, index) => (
                <tr key={`${entry.product.watson}:${index}`}>
                  <td>{index + 1}</td>
                  <td>{formatBp(productLength(entry.product))}</td>
                  <td>
                    {langFormat(
                      entry.product.circular
                        ? "cloneTools.circular"
                        : "cloneTools.linear",
                    )}
                  </td>
                  <td>{entry.orientation ?? "-"}</td>
                  <td>
                    <ProductActions
                      onOpenProduct={onOpenProduct}
                      onSaveProduct={onSaveProduct}
                      product={entry.product}
                      title={langFormat("cloneTools.productOption", {
                        index: index + 1,
                        title: title ?? langFormat("cloneTools.product"),
                      })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {result.overlaps?.length ? (
        <div className="ibf-clone-tools__mini-list">
          {result.overlaps.map((overlap, index) => (
            <span key={`${overlap.seq}:${index}`}>
              {overlap.len} bp · {overlap.seq}
            </span>
          ))}
        </div>
      ) : null}
      {result.junctions?.length ? (
        <div className="ibf-clone-tools__table-wrap">
          <table className="ibf-clone-tools__table">
            <thead>
              <tr>
                <th>{langFormat("cloneTools.col.junction")}</th>
                <th>{langFormat("cloneTools.col.boundaryIndex")}</th>
                <th>{langFormat("cloneTools.col.ends")}</th>
              </tr>
            </thead>
            <tbody>
              {result.junctions.map((rawJunction, index) => {
                const junction = rawJunction as CloneJunction;
                return (
                  <tr key={`${junction.pos ?? "unknown"}:${index}`}>
                    <td>{index + 1}</td>
                    <td>{junction.pos ?? "-"}</td>
                    <td>
                      {junction.leftEnzyme || "-"} →{" "}
                      {junction.rightEnzyme || "-"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {result.steps?.length ? (
        <div className="ibf-clone-tools__table-wrap">
          <table className="ibf-clone-tools__table">
            <thead>
              <tr>
                <th>{langFormat("cloneTools.col.step")}</th>
                <th>{langFormat("cloneTools.col.note")}</th>
              </tr>
            </thead>
            <tbody>
              {result.steps.map((step, index) => (
                <tr key={`${step.op ?? "step"}:${index}`}>
                  <td>{workflowLabel(step.op ?? "-")}</td>
                  <td>{stepNote(step)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <WarningList
        assumptions={
          "provenance" in result ? result.provenance?.assumptions : undefined
        }
        reason={result.reason}
        warnings={result.warnings}
      />
    </div>
  );
};

const WorkflowView = ({ result }: { result: WorkflowResult }) => {
  if (!result.ok || !result.workflow) {
    return <WarningList reason={result.reason} />;
  }
  const workflow = result.workflow;
  return (
    <div className="ibf-clone-tools__result">
      <MetricGrid
        items={[
          {
            label: langFormat("cloneTools.metric.status"),
            value: statusLabel(workflow.status),
          },
          {
            label: langFormat("cloneTools.metric.nodes"),
            value: workflow.nodes.length,
          },
          {
            label: langFormat("cloneTools.metric.edges"),
            value: workflow.edges.length,
          },
          {
            label: langFormat("cloneTools.metric.checks"),
            value: workflow.checklist.length,
          },
        ]}
      />
      <div className="ibf-clone-tools__workflow">
        {workflow.nodes.map((node) => (
          <div
            className={`ibf-clone-tools__node is-${node.status}`}
            key={node.id}
          >
            <span>{nodeTypeLabel(node.type)}</span>
            <strong>{workflowLabel(node.label)}</strong>
          </div>
        ))}
      </div>
      <div className="ibf-clone-tools__table-wrap">
        <table className="ibf-clone-tools__table">
          <thead>
            <tr>
              <th>{langFormat("cloneTools.col.step")}</th>
              <th>{langFormat("cloneTools.col.status")}</th>
            </tr>
          </thead>
          <tbody>
            {workflow.checklist.map((item) => (
              <tr key={item.op}>
                <td>{workflowLabel(item.label)}</td>
                <td>{statusLabel(item.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <WarningList reason={workflow.reason} warnings={workflow.warnings} />
    </div>
  );
};

const HistoryView = ({
  appended,
  entry,
}: {
  appended: { added: boolean; history: HistoryEntry[]; ok: boolean };
  entry: HistoryEntry | null;
}) => {
  const summary = runHistorySummary(appended.history);
  return (
    <div className="ibf-clone-tools__result">
      <MetricGrid
        items={[
          {
            label: langFormat("cloneTools.metric.historyTotal"),
            value: summary.total,
          },
          {
            label: langFormat("cloneTools.metric.successes"),
            value: summary.successes,
          },
          {
            label: langFormat("cloneTools.metric.failures"),
            value: summary.failures,
          },
          {
            label: langFormat("cloneTools.metric.added"),
            value: appended.added
              ? langFormat("cloneTools.yes")
              : langFormat("cloneTools.no"),
          },
        ]}
      />
      {entry ? (
        <div className="ibf-clone-tools__history-card">
          <strong>{entry.label}</strong>
          <span>{entry.id}</span>
          <span>
            {statusLabel(entry.status)} · {strategyLabel(entry.strategy)} ·{" "}
            {formatBp(entry.product.length)}
          </span>
          <span>{entry.product.digest ?? "-"}</span>
        </div>
      ) : null}
      <div className="ibf-clone-tools__table-wrap">
        <table className="ibf-clone-tools__table">
          <thead>
            <tr>
              <th>{langFormat("cloneTools.col.id")}</th>
              <th>{langFormat("cloneTools.col.strategy")}</th>
              <th>{langFormat("cloneTools.col.status")}</th>
              <th>{langFormat("cloneTools.col.length")}</th>
            </tr>
          </thead>
          <tbody>
            {appended.history.map((item) => (
              <tr key={item.id}>
                <td>{item.id}</td>
                <td>{strategyLabel(item.strategy)}</td>
                <td>{statusLabel(item.status)}</td>
                <td>{formatBp(item.product.length)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const CloneToolsDialog = ({
  initialCircular,
  initialDocumentId,
  initialDocumentVersion,
  initialName,
  initialSequence,
  initialTool,
  isOpen,
  onClose,
  onOpenProduct,
  onSaveProduct,
  presentation = "dialog",
}: {
  initialCircular?: boolean;
  initialDocumentId?: string | null;
  initialDocumentVersion?: number | null;
  initialName?: string | null;
  initialSequence?: string | null;
  initialTool?: string | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenProduct?: (product: CloneProductMapInput) => void;
  onSaveProduct?: CloneProductSaveHandler;
  presentation?: "dialog" | "dock";
}) => {
  const [activeId, setActiveId] = useState<CloneToolId>("clone.plan");
  const [planStrategy, setPlanStrategy] = useState<CloneStrategy>("goldenGate");
  const [vector, setVector] = useState(EXAMPLE_RE_VECTOR);
  const [vectorCircular, setVectorCircular] = useState(true);
  const [insert, setInsert] = useState(EXAMPLE_RE_INSERT);
  const [restrictionEnzymes, setRestrictionEnzymes] = useState<Set<string>>(
    new Set(["EcoRI", "BamHI"]),
  );
  const [gibsonFragments, setGibsonFragments] = useState(
    EXAMPLE_GIBSON_FRAGMENTS,
  );
  const [minOverlap, setMinOverlap] = useState("20");
  const [assemblyCircular, setAssemblyCircular] = useState(true);
  const [ggParts, setGgParts] = useState(EXAMPLE_GG_PARTS);
  const [typeIisEnzyme, setTypeIisEnzyme] = useState(BSAI?.name ?? "BsaI");
  const [taVector, setTaVector] = useState("CCCCGGGG");
  const [taInsert, setTaInsert] = useState("ATGCCCAA");
  const [vectorOverhang, setVectorOverhang] = useState("T");
  const [insertOverhang, setInsertOverhang] = useState("A");
  const [recombinationParts, setRecombinationParts] = useState(
    EXAMPLE_RECOMBINATION_PARTS,
  );
  const [recombinationSites, setRecombinationSites] = useState(
    EXAMPLE_RECOMBINATION_SITES,
  );
  const [mutTemplate, setMutTemplate] = useState(EXAMPLE_MUT_TEMPLATE);
  const [mutationMode, setMutationMode] = useState<MutationMode>("snv");
  const [mutationPosition, setMutationPosition] = useState("71");
  const [mutationStart, setMutationStart] = useState("63");
  const [mutationEnd, setMutationEnd] = useState("68");
  const [mutationRef, setMutationRef] = useState("C");
  const [mutationAlt, setMutationAlt] = useState("A");
  const loadedInitialSequenceRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      isOpen &&
      initialTool &&
      VISIBLE_CLONE_TOOLS.some((tool) => tool.id === initialTool)
    ) {
      setActiveId(initialTool as CloneToolId);
    }
  }, [initialTool, isOpen]);

  useEffect(() => {
    if (!isOpen || typeof initialCircular !== "boolean") return;
    setVectorCircular(initialCircular);
  }, [initialCircular, isOpen]);

  useEffect(() => {
    if (!isOpen || !cleanDna(initialSequence ?? "")) return;
    if (!initialTool || initialTool === "clone.plan") {
      // The generic "Plan cloning" entry should start with the strategy that
      // can actually consume the open map as its vector. Other strategies keep
      // their own explicit fragment/part inputs and are never silently filled
      // with unrelated example DNA.
      setPlanStrategy("restriction");
    }
  }, [initialSequence, initialTool, isOpen]);

  useEffect(() => {
    const cleaned = cleanDna(initialSequence ?? "");
    if (
      !isOpen ||
      cleaned.length < 20 ||
      cleaned === loadedInitialSequenceRef.current
    ) {
      return;
    }
    loadedInitialSequenceRef.current = cleaned;
    setVector(cleaned);
    setMutTemplate(cleaned);
    const matchingEnzymes = COMMON_RE.filter((enzyme) =>
      cleaned.includes(enzyme.site),
    );
    if (matchingEnzymes.length >= 2) {
      const left = matchingEnzymes[0];
      const right = matchingEnzymes[1];
      if (left && right) {
        setRestrictionEnzymes(new Set([left.name, right.name]));
        setInsert(buildRestrictionInsertExample(left, right));
      }
    }
  }, [initialSequence, isOpen]);

  const active = (VISIBLE_CLONE_TOOLS.find((tool) => tool.id === activeId) ??
    DEFAULT_CLONE_TOOL) as ActiveCloneTool;
  const selectedRestrictionEnzymes = useMemo(
    () =>
      [...restrictionEnzymes]
        .map((name) => byName.get(name))
        .filter((enzyme): enzyme is EnzymeEntry => Boolean(enzyme)),
    [restrictionEnzymes],
  );
  const typeIis = (byName.get(typeIisEnzyme) ??
    BSAI ??
    COMMON_RE[0]) as EnzymeEntry;
  const gibsonDseqFragments = useMemo(
    () => splitLines(gibsonFragments).map((fragment) => fromBlunt(fragment)),
    [gibsonFragments],
  );
  const ggPartList = useMemo(() => splitLines(ggParts), [ggParts]);
  const recombinationPartList = useMemo(
    () => splitLines(recombinationParts),
    [recombinationParts],
  );
  const recombinationSiteList = useMemo(
    () => parseSites(recombinationSites),
    [recombinationSites],
  );

  const restrictionResult = useMemo(
    () =>
      runPlanClone({
        strategy: "restriction",
        vector: { sequence: vector, circular: vectorCircular },
        insert: { sequence: insert, circular: false },
        enzymes: selectedRestrictionEnzymes,
      }),
    [insert, selectedRestrictionEnzymes, vector, vectorCircular],
  );
  const gibsonResult = useMemo(
    () =>
      runPlanClone({
        strategy: "gibson",
        fragments: gibsonDseqFragments,
        circular: assemblyCircular,
        minOverlap: parsePositiveInt(minOverlap, 20),
      }),
    [assemblyCircular, gibsonDseqFragments, minOverlap],
  );
  const goldenGateResult = useMemo(
    () =>
      runPlanClone({
        strategy: "goldenGate",
        parts: ggPartList,
        enzyme: typeIis,
        circular: assemblyCircular,
      }),
    [assemblyCircular, ggPartList, typeIis],
  );
  const taResult = useMemo(
    () =>
      runTaOverhangClone({
        vector: taVector,
        insert: taInsert,
        vectorOverhang,
        insertOverhang,
        circular: true,
      }),
    [insertOverhang, taInsert, taVector, vectorOverhang],
  );
  const recombinationResult = useMemo(
    () =>
      runRecombinationAssembly(recombinationPartList, recombinationSiteList, {
        circular: assemblyCircular,
      }),
    [assemblyCircular, recombinationPartList, recombinationSiteList],
  );
  const mutagenesisResult = useMemo(
    () =>
      runMutagenesisWorkflow({
        template: { sequence: mutTemplate, circular: assemblyCircular },
        mutation: mutationFrom({
          alt: mutationAlt,
          end: mutationEnd,
          mode: mutationMode,
          position: mutationPosition,
          ref: mutationRef,
          start: mutationStart,
        }),
        circular: assemblyCircular,
      }),
    [
      assemblyCircular,
      mutTemplate,
      mutationAlt,
      mutationEnd,
      mutationMode,
      mutationPosition,
      mutationRef,
      mutationStart,
    ],
  );
  const planResult = useMemo(() => {
    if (planStrategy === "restriction") {
      return runPlanClone({
        strategy: "restriction",
        vector: { sequence: vector, circular: vectorCircular },
        insert: { sequence: insert, circular: false },
        enzymes: selectedRestrictionEnzymes,
      });
    }
    if (planStrategy === "gibson") {
      return runPlanClone({
        strategy: "gibson",
        fragments: gibsonDseqFragments,
        minOverlap: parsePositiveInt(minOverlap, 20),
        circular: assemblyCircular,
      });
    }
    return runPlanClone({
      strategy: "goldenGate",
      parts: ggPartList,
      enzyme: typeIis,
      circular: assemblyCircular,
    });
  }, [
    assemblyCircular,
    ggPartList,
    gibsonDseqFragments,
    insert,
    minOverlap,
    planStrategy,
    selectedRestrictionEnzymes,
    typeIis,
    vector,
    vectorCircular,
  ]);
  const workflowResult = useMemo(
    () =>
      runWorkflow(planResult, {
        title: langFormat("cloneTools.workflowTitle", {
          strategy: strategyLabel(planStrategy),
        }),
      }),
    [planResult, planStrategy],
  );
  const historyResult = useMemo(
    () =>
      runHistoryEntry(planResult, {
        label: langFormat(
          planResult.ok
            ? "cloneTools.historyLabel.success"
            : "cloneTools.historyLabel.failed",
          { strategy: strategyLabel(planStrategy) },
        ),
        parentIds:
          planStrategy === "restriction"
            ? ["vector", "insert"]
            : planStrategy === "gibson"
              ? splitLines(gibsonFragments).map(
                  (_, index) => `fragment-${index + 1}`,
                )
              : ggPartList.map((_, index) => `part-${index + 1}`),
      }),
    [ggPartList, gibsonFragments, planResult, planStrategy],
  );
  const appendedHistory = useMemo(
    () => runAppendHistory([], historyResult.entry),
    [historyResult.entry],
  );

  const sourceFor = (
    role: CloneInputRole,
    sequence: string,
    circular = false,
    manualName?: string,
  ): CloneInputSource => {
    const cleaned = cleanDna(sequence);
    const isCurrentDocument =
      Boolean(cleaned) && cleaned === cleanDna(initialSequence ?? "");
    return makeCloneInputSource({
      circular,
      documentId: isCurrentDocument ? initialDocumentId : null,
      documentName: isCurrentDocument
        ? initialName || langFormat("editor.untitled")
        : manualName || langFormat("cloneTools.manualInput"),
      documentVersion: isCurrentDocument ? initialDocumentVersion : null,
      role,
      sequence: cleaned,
      sourceKind: isCurrentDocument
        ? initialDocumentId === "new"
          ? "draft"
          : "library"
        : "manual",
    });
  };

  const sourcesForActiveMethod = (): CloneInputSource[] => {
    const mode =
      active.mode === "plan" ||
      active.mode === "workflow" ||
      active.mode === "history"
        ? planStrategy
        : active.mode;
    if (mode === "restriction") {
      return [
        sourceFor("vector", vector, vectorCircular),
        sourceFor("insert", insert, false),
      ];
    }
    if (mode === "gibson" || mode === "homology") {
      return splitLines(gibsonFragments).map((fragment, index) =>
        sourceFor(
          index === 0 ? "vector" : "part",
          fragment,
          false,
          langFormat("cloneTools.manualPart", { index: index + 1 }),
        ),
      );
    }
    if (mode === "goldenGate" || mode === "typeIis") {
      return ggPartList.map((part, index) =>
        sourceFor(
          index === 0 ? "vector" : "part",
          part,
          false,
          langFormat("cloneTools.manualPart", { index: index + 1 }),
        ),
      );
    }
    if (mode === "ta") {
      return [
        sourceFor("vector", taVector, false),
        sourceFor("insert", taInsert, false),
      ];
    }
    if (mode === "recombination") {
      return recombinationPartList.map((part, index) =>
        sourceFor(
          index === 0 ? "vector" : "part",
          part,
          false,
          langFormat("cloneTools.manualPart", { index: index + 1 }),
        ),
      );
    }
    return [sourceFor("template", mutTemplate, assemblyCircular)];
  };

  const productWithContext = (
    product: CloneProductMapInput,
  ): CloneProductMapInput => {
    const isPlanSurface =
      active.mode === "plan" ||
      active.mode === "workflow" ||
      active.mode === "history";
    const method = isPlanSurface ? planStrategy : active.mode;
    const result = isPlanSurface
      ? planResult
      : active.mode === "restriction"
        ? restrictionResult
        : active.mode === "homology"
          ? gibsonResult
          : active.mode === "typeIis"
            ? goldenGateResult
            : active.mode === "ta"
              ? taResult
              : active.mode === "recombination"
                ? recombinationResult
                : mutagenesisResult;
    const primerRows =
      active.mode === "mutagenesis"
        ? [
            {
              name: langFormat("cloneTools.forwardPrimer"),
              primer: mutagenesisResult.primers?.forward,
              strand: 1 as const,
            },
            {
              name: langFormat("cloneTools.reversePrimer"),
              primer: mutagenesisResult.primers?.reverse,
              strand: -1 as const,
            },
          ].flatMap(({ name, primer, strand }) =>
            primer?.seq && Number.isInteger(primer.start)
              ? [
                  {
                    end:
                      (((Number(primer.end) - 1) % product.sequence.length) +
                        product.sequence.length) %
                      product.sequence.length,
                    name,
                    sequence: primer.seq,
                    start: Number(primer.start),
                    strand,
                  },
                ]
              : [],
          )
        : [];
    const resultDetails = result as CloneEngineResult & {
      provenance?: { assumptions?: string[] };
      steps?: Array<Record<string, unknown>>;
    };
    const enzymes =
      method === "restriction"
        ? selectedRestrictionEnzymes.map((enzyme) => enzyme.name)
        : method === "goldenGate" || method === "typeIis"
          ? [typeIis.name]
          : [];
    return {
      ...product,
      constructionHistory: makeConstructionHistory({
        assumptions: resultDetails.provenance?.assumptions ?? [],
        enzymes,
        junctions: (product.junctions ??
          resultDetails.junctions ??
          []) as Record<string, unknown>[],
        method,
        primers: primerRows,
        sources: sourcesForActiveMethod(),
        steps: resultDetails.steps ?? [],
        warnings: resultDetails.warnings ?? [],
      }),
      primers: primerRows,
    };
  };
  const openProductWithContext = onOpenProduct
    ? (product: CloneProductMapInput) =>
        onOpenProduct(productWithContext(product))
    : undefined;
  const saveProductWithContext = onSaveProduct
    ? (product: CloneProductMapInput) =>
        onSaveProduct(productWithContext(product))
    : undefined;

  const renderPlanControls = () => (
    <div className="ibf-clone-tools__controls">
      <label>
        <span>{langFormat("cloneTools.strategy")}</span>
        <select
          value={planStrategy}
          onChange={(event) =>
            setPlanStrategy(event.currentTarget.value as CloneStrategy)
          }
        >
          <option value="goldenGate">
            {langFormat("cloneTools.strategy.goldenGate")}
          </option>
          <option value="gibson">
            {langFormat("cloneTools.strategy.gibson")}
          </option>
          <option value="restriction">
            {langFormat("cloneTools.strategy.restriction")}
          </option>
        </select>
      </label>
      <Checkbox
        checked={assemblyCircular}
        label={langFormat("cloneTools.circularProduct")}
        onChange={(event) =>
          setAssemblyCircular((event.currentTarget as HTMLInputElement).checked)
        }
      />
    </div>
  );

  const renderRestrictionInputs = () => (
    <>
      <div className="ibf-clone-tools__controls">
        <Checkbox
          checked={vectorCircular}
          label={langFormat("cloneTools.vectorCircular")}
          onChange={(event) =>
            setVectorCircular((event.currentTarget as HTMLInputElement).checked)
          }
        />
      </div>
      <div className="ibf-clone-tools__field-grid">
        <SequenceField
          label={langFormat("cloneTools.vector")}
          value={vector}
          onChange={setVector}
        />
        <SourceIdentity source={sourceFor("vector", vector, vectorCircular)} />
        <SequenceField
          label={langFormat("cloneTools.insert")}
          value={insert}
          onChange={setInsert}
        />
        <SourceIdentity source={sourceFor("insert", insert, false)} />
      </div>
      <EnzymeChips
        selected={restrictionEnzymes}
        setSelected={setRestrictionEnzymes}
      />
    </>
  );

  const renderGibsonInputs = () => (
    <>
      <div className="ibf-clone-tools__controls">
        <label>
          <span>{langFormat("cloneTools.minOverlap")}</span>
          <input
            value={minOverlap}
            onChange={(event) => setMinOverlap(event.currentTarget.value)}
          />
        </label>
        <Checkbox
          checked={assemblyCircular}
          label={langFormat("cloneTools.circularProduct")}
          onChange={(event) =>
            setAssemblyCircular(
              (event.currentTarget as HTMLInputElement).checked,
            )
          }
        />
      </div>
      <ListField
        label={langFormat("cloneTools.fragments")}
        value={gibsonFragments}
        onChange={setGibsonFragments}
      />
      <div className="ibf-clone-tools__source-list">
        {splitLines(gibsonFragments).map((fragment, index) => (
          <SourceIdentity
            key={`${fragment}:${index}`}
            source={sourceFor(
              index === 0 ? "vector" : "part",
              fragment,
              false,
              langFormat("cloneTools.manualPart", { index: index + 1 }),
            )}
          />
        ))}
      </div>
    </>
  );

  const renderGoldenGateInputs = () => (
    <>
      <div className="ibf-clone-tools__controls">
        <label>
          <span>{langFormat("cloneTools.typeIisEnzyme")}</span>
          <select
            value={typeIisEnzyme}
            onChange={(event) => setTypeIisEnzyme(event.currentTarget.value)}
          >
            {TYPE_IIS.map((enzyme) => (
              <option key={enzyme.name} value={enzyme.name}>
                {enzyme.name}
              </option>
            ))}
          </select>
        </label>
        <Checkbox
          checked={assemblyCircular}
          label={langFormat("cloneTools.circularProduct")}
          onChange={(event) =>
            setAssemblyCircular(
              (event.currentTarget as HTMLInputElement).checked,
            )
          }
        />
      </div>
      <ListField
        label={langFormat("cloneTools.parts")}
        value={ggParts}
        onChange={setGgParts}
      />
      <div className="ibf-clone-tools__source-list">
        {ggPartList.map((part, index) => (
          <SourceIdentity
            key={`${part}:${index}`}
            source={sourceFor(
              index === 0 ? "vector" : "part",
              part,
              false,
              langFormat("cloneTools.manualPart", { index: index + 1 }),
            )}
          />
        ))}
      </div>
    </>
  );

  return (
    <ToolSurface isOpen={isOpen} onClose={onClose} presentation={presentation}>
      <div className="ibf-clone-tools__body">
        <nav
          className="ibf-clone-tools__nav"
          aria-label={langFormat("cloneTools.title")}
        >
          {VISIBLE_CLONE_TOOLS.map((tool) => (
            <button
              type="button"
              key={tool.id}
              className={`ibf-clone-tools__nav-item${
                tool.id === active.id ? " is-active" : ""
              }`}
              onClick={() => setActiveId(tool.id)}
            >
              {toolLabel({ id: tool.id, label: tool.label })}
            </button>
          ))}
        </nav>
        <div className="ibf-clone-tools__panel">
          {cleanDna(initialSequence ?? "") ? (
            <div className="ibf-clone-tools__context" role="status">
              <strong>{langFormat("cloneTools.currentMap")}</strong>
              <span>
                {initialName || langFormat("editor.untitled")} ·{" "}
                {cleanDna(initialSequence ?? "").length} bp ·{" "}
                {langFormat(
                  initialCircular ? "cloneTools.circular" : "cloneTools.linear",
                )}
              </span>
              <small>{langFormat("cloneTools.currentMapHint")}</small>
            </div>
          ) : null}
          <div className="ibf-clone-tools__verification-status" role="note">
            <strong>{langFormat("cloneTools.goldenVerified")}</strong>
            <span>{langFormat("cloneTools.unverifiedUnavailable")}</span>
          </div>
          {active.mode === "plan" ||
          active.mode === "workflow" ||
          active.mode === "history"
            ? renderPlanControls()
            : null}

          {active.mode === "plan" && (
            <>
              {planStrategy === "restriction"
                ? renderRestrictionInputs()
                : null}
              {planStrategy === "gibson" ? renderGibsonInputs() : null}
              {planStrategy === "goldenGate" ? renderGoldenGateInputs() : null}
              <EngineResultView
                onOpenProduct={openProductWithContext}
                onSaveProduct={saveProductWithContext}
                result={planResult}
                title={langFormat("cloneTools.validatedProduct")}
              />
              <WorkflowView result={workflowResult} />
            </>
          )}

          {active.mode === "workflow" && (
            <>
              <EngineResultView
                onOpenProduct={openProductWithContext}
                onSaveProduct={saveProductWithContext}
                result={planResult}
                title={langFormat("cloneTools.workflowSourceProduct")}
              />
              <WorkflowView result={workflowResult} />
            </>
          )}

          {active.mode === "history" && (
            <>
              <EngineResultView
                onOpenProduct={openProductWithContext}
                onSaveProduct={saveProductWithContext}
                result={planResult}
                title={langFormat("cloneTools.historySourceProduct")}
              />
              <HistoryView
                appended={appendedHistory}
                entry={historyResult.entry}
              />
            </>
          )}

          {active.mode === "restriction" && (
            <>
              {renderRestrictionInputs()}
              <EngineResultView
                onOpenProduct={openProductWithContext}
                onSaveProduct={saveProductWithContext}
                result={restrictionResult}
                title={langFormat("cloneTools.restrictionProduct")}
              />
            </>
          )}

          {active.mode === "homology" && (
            <>
              {renderGibsonInputs()}
              <EngineResultView
                onOpenProduct={openProductWithContext}
                onSaveProduct={saveProductWithContext}
                result={gibsonResult}
                title={langFormat("cloneTools.homologyProduct")}
              />
            </>
          )}

          {active.mode === "typeIis" && (
            <>
              {renderGoldenGateInputs()}
              <EngineResultView
                onOpenProduct={openProductWithContext}
                onSaveProduct={saveProductWithContext}
                result={goldenGateResult}
                title={langFormat("cloneTools.typeIisProduct")}
              />
            </>
          )}

          {active.mode === "ta" && (
            <>
              <div className="ibf-clone-tools__field-grid">
                <SequenceField
                  label={langFormat("cloneTools.vector")}
                  value={taVector}
                  onChange={setTaVector}
                />
                <SequenceField
                  label={langFormat("cloneTools.insert")}
                  value={taInsert}
                  onChange={setTaInsert}
                />
              </div>
              <div className="ibf-clone-tools__source-list">
                <SourceIdentity source={sourceFor("vector", taVector, false)} />
                <SourceIdentity source={sourceFor("insert", taInsert, false)} />
              </div>
              <div className="ibf-clone-tools__controls">
                <label>
                  <span>{langFormat("cloneTools.vectorOverhang")}</span>
                  <input
                    value={vectorOverhang}
                    onChange={(event) =>
                      setVectorOverhang(event.currentTarget.value)
                    }
                  />
                </label>
                <label>
                  <span>{langFormat("cloneTools.insertOverhang")}</span>
                  <input
                    value={insertOverhang}
                    onChange={(event) =>
                      setInsertOverhang(event.currentTarget.value)
                    }
                  />
                </label>
              </div>
              <EngineResultView
                onOpenProduct={openProductWithContext}
                onSaveProduct={saveProductWithContext}
                result={taResult}
                title={langFormat("cloneTools.taProduct")}
              />
            </>
          )}

          {active.mode === "recombination" && (
            <>
              <Checkbox
                checked={assemblyCircular}
                label={langFormat("cloneTools.circularProduct")}
                onChange={(event) =>
                  setAssemblyCircular(
                    (event.currentTarget as HTMLInputElement).checked,
                  )
                }
              />
              <div className="ibf-clone-tools__field-grid">
                <ListField
                  label={langFormat("cloneTools.recombinationParts")}
                  value={recombinationParts}
                  onChange={setRecombinationParts}
                />
                <ListField
                  label={langFormat("cloneTools.recombinationSites")}
                  value={recombinationSites}
                  onChange={setRecombinationSites}
                />
              </div>
              <div className="ibf-clone-tools__source-list">
                {recombinationPartList.map((part, index) => (
                  <SourceIdentity
                    key={`${part}:${index}`}
                    source={sourceFor(
                      index === 0 ? "vector" : "part",
                      part,
                      false,
                      langFormat("cloneTools.manualPart", {
                        index: index + 1,
                      }),
                    )}
                  />
                ))}
              </div>
              <EngineResultView
                onOpenProduct={openProductWithContext}
                onSaveProduct={saveProductWithContext}
                result={recombinationResult}
                title={langFormat("cloneTools.recombinationProduct")}
              />
            </>
          )}

          {active.mode === "mutagenesis" && (
            <>
              <SequenceField
                label={langFormat("cloneTools.template")}
                value={mutTemplate}
                onChange={setMutTemplate}
              />
              <SourceIdentity
                source={sourceFor("template", mutTemplate, assemblyCircular)}
              />
              <div className="ibf-clone-tools__controls">
                <Checkbox
                  checked={assemblyCircular}
                  label={langFormat("cloneTools.circularProduct")}
                  onChange={(event) =>
                    setAssemblyCircular(
                      (event.currentTarget as HTMLInputElement).checked,
                    )
                  }
                />
                <label>
                  <span>{langFormat("cloneTools.mutationType")}</span>
                  <select
                    value={mutationMode}
                    onChange={(event) =>
                      setMutationMode(event.currentTarget.value as MutationMode)
                    }
                  >
                    <option value="snv">
                      {langFormat("cloneTools.mutation.snv")}
                    </option>
                    <option value="insertion">
                      {langFormat("cloneTools.mutation.insertion")}
                    </option>
                    <option value="deletion">
                      {langFormat("cloneTools.mutation.deletion")}
                    </option>
                    <option value="replacement">
                      {langFormat("cloneTools.mutation.replacement")}
                    </option>
                  </select>
                </label>
                {mutationMode === "snv" || mutationMode === "insertion" ? (
                  <label>
                    <span>{langFormat("cloneTools.position")}</span>
                    <input
                      value={mutationPosition}
                      onChange={(event) =>
                        setMutationPosition(event.currentTarget.value)
                      }
                    />
                  </label>
                ) : (
                  <>
                    <label>
                      <span>{langFormat("cloneTools.start")}</span>
                      <input
                        value={mutationStart}
                        onChange={(event) =>
                          setMutationStart(event.currentTarget.value)
                        }
                      />
                    </label>
                    <label>
                      <span>{langFormat("cloneTools.end")}</span>
                      <input
                        value={mutationEnd}
                        onChange={(event) =>
                          setMutationEnd(event.currentTarget.value)
                        }
                      />
                    </label>
                  </>
                )}
                {mutationMode === "snv" ? (
                  <label>
                    <span>{langFormat("cloneTools.refBase")}</span>
                    <input
                      value={mutationRef}
                      onChange={(event) =>
                        setMutationRef(event.currentTarget.value)
                      }
                    />
                  </label>
                ) : null}
                {mutationMode !== "deletion" ? (
                  <label>
                    <span>{langFormat("cloneTools.altBases")}</span>
                    <input
                      value={mutationAlt}
                      onChange={(event) =>
                        setMutationAlt(event.currentTarget.value)
                      }
                    />
                  </label>
                ) : null}
              </div>
              <EngineResultView
                onOpenProduct={openProductWithContext}
                onSaveProduct={saveProductWithContext}
                result={mutagenesisResult}
                title={langFormat("cloneTools.mutagenesisProduct")}
              />
              {mutagenesisResult.primers?.forward ||
              mutagenesisResult.primers?.reverse ? (
                <div className="ibf-clone-tools__cards">
                  {[
                    {
                      label: langFormat("cloneTools.forwardPrimer"),
                      primer: mutagenesisResult.primers.forward,
                    },
                    {
                      label: langFormat("cloneTools.reversePrimer"),
                      primer: mutagenesisResult.primers.reverse,
                    },
                  ].map(({ label, primer }) =>
                    primer ? (
                      <div className="ibf-clone-tools__primer" key={label}>
                        <strong>{label}</strong>
                        <textarea readOnly value={primer.seq ?? ""} />
                        <span>{fmt(primer.tm, " C")}</span>
                      </div>
                    ) : null,
                  )}
                  <div className="ibf-clone-tools__primer">
                    <strong>{langFormat("cloneTools.pairTmDiff")}</strong>
                    <span>
                      {fmt(mutagenesisResult.primers.pairTmDiff, " C")}
                    </span>
                  </div>
                  <div className="ibf-clone-tools__primer-action-note">
                    {langFormat("cloneTools.primersOpenWithProduct")}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </ToolSurface>
  );
};

export default CloneToolsDialog;
