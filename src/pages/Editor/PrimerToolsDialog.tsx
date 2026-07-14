import "./PrimerToolsDialog.css";

import { Checkbox } from "@blueprintjs/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import ToolWorkspaceDialog from "@/components/ToolWorkspaceDialog";
import { reverseComplement } from "@/features/analysis/codonTable.js";
import { designMutagenesisPrimers } from "@/features/primers/designMutagenesisPrimers.js";
import { designPrimers } from "@/features/primers/designPrimers.js";
import { analyzePrimerBatch } from "@/features/primers/primerBatch.js";
import { primerProperties } from "@/features/primers/primerProperties.js";
import { sequencingPrimerPicker } from "@/features/primers/sequencingPrimerPicker.js";
import { simulatePcr } from "@/features/primers/simulatePcr.js";
import { findTool as findToolJs } from "@/features/tools/toolCatalog.js";
import { chooseAvailableInputScope } from "@/features/tools/toolInputScope.js";
import { langFormat } from "@/lang";

import ToolInputContextHeader, {
  type ToolInputContext,
} from "./ToolInputContextHeader";
import { toolLabel } from "./toolLabel";
import type { ToolInputScope } from "./ToolsLauncher";

// Tools > Primers surface. This is a thin UI over deterministic primer engines
// in src/features/primers; it parses form fields and renders engine output, but
// it does not implement Tm, GC, binding, mutagenesis, or coverage logic itself.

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
    <section className="ibf-primer ibf-primer--dock ibf-tool-dock">
      {children}
    </section>
  ) : (
    <ToolWorkspaceDialog
      windowId="primers"
      defaultPreset="standard"
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("primerTools.title")}
      icon="lab-test"
      className="ibf-primer"
    >
      {children}
    </ToolWorkspaceDialog>
  );

const PRIMER_TOOLS = [
  { id: "primers.properties", label: "Primer properties", mode: "single" },
  { id: "primers.batch-qc", label: "Primer batch QC", mode: "batch" },
  { id: "primers.design-pcr", label: "PCR primer design", mode: "design" },
  { id: "primers.simulate-pcr", label: "Simulate PCR", mode: "simulate" },
  {
    id: "primers.mutagenesis",
    label: "Mutagenesis primers",
    mode: "mutagenesis",
  },
  {
    id: "primers.sequencing-primer-picker",
    label: "Sequencing primer picker",
    mode: "sequencing",
  },
] as const;

type PrimerTool = (typeof PRIMER_TOOLS)[number];
type PrimerToolId = PrimerTool["id"];
type PrimerMode = PrimerTool["mode"];
type MutationMode = "snv" | "replacement" | "insertion" | "deletion";
type PrimerInputContract = {
  allowedInputScopes: ToolInputScope[];
  defaultInputScope: ToolInputScope;
};

const TARGET_SCOPED_MODES = new Set<PrimerMode>([
  "design",
  "mutagenesis",
  "sequencing",
]);

type PrimerPropsResult = ReturnType<typeof primerProperties>;
type PrimerBatchResult = ReturnType<typeof analyzePrimerBatch>;
type DesignResult = ReturnType<typeof designPrimers>;
type PcrResult = ReturnType<typeof simulatePcr>;
type MutagenesisResult = ReturnType<typeof designMutagenesisPrimers>;
type SequencingResult = ReturnType<typeof sequencingPrimerPicker>;

type PrimerLike = {
  seq: string;
  start?: number;
  end?: number;
  tm?: number | null;
  gc?: number | null;
  length?: number;
  strand?: 1 | -1;
  distanceFromTarget?: number;
  mutationOffset?: number;
  mutationLength?: number;
  targetCoverage?: { start: number; end: number; length: number }[];
};

type PcrBindingLike = {
  primerSeq: string;
  templateSeq?: string;
  strand?: 1 | -1;
  start: number;
  end: number;
};
type PcrProductLike = {
  start: number;
  end: number;
  length: number;
  circular?: boolean;
  sequence: string;
  warnings?: string[];
  forwardBinding?: PcrBindingLike;
  reverseBinding?: PcrBindingLike;
};
type Reasoned = { reason?: string | null };

// A primer handed to the editor to draw on the plasmid map. Coordinates are the
// engine's half-open [start, end) forward-template interval; `oligo` is the
// actual 5'→3' primer sequence (already reverse-complemented for reverse
// primers) and `forward` marks the strand it primes.
export type MapPrimerInput = {
  name: string;
  oligo: string;
  forward: boolean;
  start: number;
  end: number;
};

export type ToolRangeResultMeta = {
  color?: string;
  feature?: { id?: string; name?: string; type?: string };
  focus?: boolean;
  frame?: number;
  id: string;
  inputRange?: { end: number; start: number };
  inputLength?: number;
  inputScope?: "feature" | "manual" | "selection" | "whole_sequence";
  kind: "comparison" | "coverage" | "digest" | "junction" | "pcr" | "variant";
  label: string;
  parameters?: Record<string, boolean | number | string | string[]>;
  sourceCircular?: boolean;
  sourceSequence?: string;
  strand?: 1 | -1;
  toolId?: string;
};

const LEFT_FLANK = "TTGACCGTACGATCGTACGCTAGCTGACGATCGTACGCTG";
const DEFAULT_TARGET = "ATGAAACCCGGGTTTAAACCCGGGAAATTTCCCGGGAAATTTCCCGGG";
const RIGHT_FLANK = "CGATCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAAT";
const DEFAULT_TEMPLATE = LEFT_FLANK + DEFAULT_TARGET + RIGHT_FLANK;
const DEFAULT_FORWARD = "GCTAGCTGACGATCGTACGCTG";
const DEFAULT_REVERSE = "CGATCGTACGCTAACGTACGATCG";
const DEFAULT_SINGLE = "ATGACCATGATTACGCCAAG";
const DEFAULT_BATCH = [
  "forward ATGACCATGATTACGCCAAG",
  "reverse CGTACGTTAGCCATGACCAA",
].join("\n");

const DEFAULT_TARGET_START = String(LEFT_FLANK.length + 1);
const DEFAULT_TARGET_END = String(LEFT_FLANK.length + DEFAULT_TARGET.length);
const DEFAULT_MUTATION_POS = String(LEFT_FLANK.length + 28);

const compactLength = (value: string) => value.replace(/\s/g, "").length;
const lineCount = (value: string) =>
  value.trim() ? value.split(/\r?\n/).length : 0;

const cleanDna = (value: string) =>
  value
    .toUpperCase()
    .replace(/U/g, "T")
    .replace(/[^ACGTN]/g, "");

const fmt = (value: number | null | undefined, suffix = "") =>
  typeof value === "number" && Number.isFinite(value)
    ? `${Number(value.toFixed(2))}${suffix}`
    : "-";

const fmtPercent = (value: number | null | undefined) => fmt(value, "%");

const parsePositiveInt = (value: string): number | null => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  const integer = Math.trunc(parsed);
  return integer > 0 ? integer : null;
};

const intervalLabel = (start?: number, end?: number) => {
  if (typeof start !== "number" || typeof end !== "number") return "-";
  const startLabel = start + 1;
  if (end >= start) return `${startLabel}-${end}`;
  return `${startLabel}-${end} (${langFormat("primerTools.wrap")})`;
};

const targetCoords = ({
  circular,
  end,
  sequenceLength,
  start,
}: {
  circular: boolean;
  end: string;
  sequenceLength: number;
  start: string;
}) => {
  const startOne = parsePositiveInt(start);
  const endOne = parsePositiveInt(end);
  if (!sequenceLength || startOne == null || endOne == null) return null;
  if (startOne > sequenceLength || endOne > sequenceLength) return null;
  const targetStart = startOne - 1;
  const targetEnd = circular && endOne === sequenceLength ? 0 : endOne;
  return { targetStart, targetEnd };
};

const defaultRangeFor = (sequence: string) => {
  const length = cleanDna(sequence).length;
  if (length < 80) return { start: "1", end: String(Math.max(1, length)) };
  const start = Math.max(20, Math.floor(length * 0.25));
  const end = Math.min(
    length - 20,
    start + Math.min(500, Math.floor(length / 3)),
  );
  return {
    start: String(Math.max(1, start)),
    end: String(Math.max(start + 1, end)),
  };
};

const parseBatchInput = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const comma = line.split(/[\t,]/).map((part) => part.trim());
      if (comma.length >= 2 && comma[1]) {
        return { id: comma[0] || `primer-${index + 1}`, sequence: comma[1] };
      }
      const parts = line.split(/\s+/);
      const sequencePart = parts[1] ?? "";
      if (parts.length >= 2 && /[ACGTUNacgtun]/.test(sequencePart)) {
        return { id: parts[0], sequence: parts.slice(1).join("") };
      }
      return { id: `primer-${index + 1}`, sequence: line };
    });

const WarningList = ({ warnings }: { warnings?: string[] }) =>
  warnings?.length ? (
    <div className="ibf-primer__warnings">
      <strong>{langFormat("primerTools.warnings")}</strong>
      <ul>
        {warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
    </div>
  ) : (
    <div className="ibf-primer__ok">{langFormat("primerTools.noWarnings")}</div>
  );

const primerBatchWarningDetails = (result: PrimerBatchResult) => [
  ...result.warnings,
  ...result.primers.flatMap((primer) =>
    primer.warnings.map((warning) => `${String(primer.id)}: ${warning}`),
  ),
  ...result.pairs.flatMap((pair) =>
    pair.warnings.map(
      (warning) =>
        `${String(pair.leftId)} + ${String(pair.rightId)}: ${warning}`,
    ),
  ),
];

// Engine errors are formatted "functionName: message" for developers. Strip the
// leading function-name prefix so the dialog shows a plain sentence instead of
// debug-looking output (e.g. "designMutagenesisPrimers: ref mismatch at 670-671"
// → "ref mismatch at 670-671"), which read as if the tool were broken.
const humanizeReason = (reason?: string | null): string => {
  if (!reason) return langFormat("primerTools.invalid");
  const stripped = reason.replace(/^[a-z][A-Za-z0-9]*:\s*/, "").trim();
  if (!stripped) return langFormat("primerTools.invalid");
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
};

const InvalidResult = ({ reason }: { reason?: string | null }) => (
  <div className="ibf-primer__result ibf-primer__result--invalid">
    {humanizeReason(reason)}
  </div>
);

const MetricGrid = ({
  items,
}: {
  items: { label: string; value: ReactNode }[];
}) => (
  <div className="ibf-primer__metrics">
    {items.map((item) => (
      <div key={item.label}>
        <span>{item.label}</span>
        <strong>{item.value}</strong>
      </div>
    ))}
  </div>
);

const PrimerCards = ({
  primers,
}: {
  primers: { label: string; primer: PrimerLike | null }[];
}) => (
  <div className="ibf-primer__cards">
    {primers.map(({ label, primer }) =>
      primer ? (
        <div className="ibf-primer__card" key={label}>
          <div className="ibf-primer__card-head">
            <strong>{label}</strong>
            <span>{intervalLabel(primer.start, primer.end)}</span>
          </div>
          <textarea readOnly value={primer.seq} />
          <div className="ibf-primer__mini-metrics">
            <span>{primer.length ?? primer.seq.length} nt</span>
            <span>{fmtPercent(primer.gc)}</span>
            <span>{fmt(primer.tm, " C")}</span>
            {typeof primer.strand === "number" ? (
              <span>{primer.strand === 1 ? "+" : "-"}</span>
            ) : null}
            {typeof primer.distanceFromTarget === "number" ? (
              <span>
                {langFormat("primerTools.distance", {
                  count: String(primer.distanceFromTarget),
                })}
              </span>
            ) : null}
          </div>
          {primer.targetCoverage?.length ? (
            <div className="ibf-primer__coverage-ranges">
              {primer.targetCoverage.map((range, index) => (
                <span key={`${range.start}:${range.end}:${index}`}>
                  {range.start + 1}-{range.end}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null,
    )}
  </div>
);

const SequencePreview = ({
  label,
  sequence,
}: {
  label: string;
  sequence: string;
}) => (
  <label className="ibf-primer__field">
    <span className="ibf-primer__field-head">
      <span>{label}</span>
      <span className="ibf-primer__field-meta">
        {langFormat("primerTools.sequenceMeta", {
          count: String(sequence.length),
          lines: String(lineCount(sequence)),
        })}
      </span>
    </span>
    <textarea readOnly value={sequence} />
  </label>
);

const SinglePrimerResult = ({ result }: { result: PrimerPropsResult }) => (
  <div className="ibf-primer__result">
    <MetricGrid
      items={[
        {
          label: langFormat("primerTools.metric.length"),
          value: result.length,
        },
        {
          label: langFormat("primerTools.metric.gc"),
          value: fmtPercent(result.gc),
        },
        {
          label: langFormat("primerTools.metric.tm"),
          value: fmt(result.tm.recommended, " C"),
        },
        {
          label: langFormat("primerTools.metric.mass"),
          value: fmt(result.mass.ssDa, " Da"),
        },
      ]}
    />
    <SequencePreview
      label={langFormat("primerTools.revcomp")}
      sequence={result.reverseComplement}
    />
    <WarningList warnings={result.warnings} />
  </div>
);

const BatchPrimerResult = ({ result }: { result: PrimerBatchResult }) => {
  if (!result.ok)
    return <InvalidResult reason={(result as { reason?: string }).reason} />;
  const warningDetails = primerBatchWarningDetails(result);
  return (
    <div className="ibf-primer__result">
      <MetricGrid
        items={[
          {
            label: langFormat("primerTools.metric.valid"),
            value: `${result.summary.validPrimers}/${result.summary.totalPrimers}`,
          },
          {
            label: langFormat("primerTools.metric.tmSpread"),
            value: fmt(result.summary.tmSpread, " C"),
          },
          {
            label: langFormat("primerTools.metric.warnings"),
            value: warningDetails.length,
          },
        ]}
      />
      <div className="ibf-primer__table-wrap">
        <table className="ibf-primer__table">
          <thead>
            <tr>
              <th>{langFormat("primerTools.col.name")}</th>
              <th>{langFormat("primerTools.col.length")}</th>
              <th>{langFormat("primerTools.col.gc")}</th>
              <th>{langFormat("primerTools.col.tm")}</th>
              <th>{langFormat("primerTools.col.notes")}</th>
            </tr>
          </thead>
          <tbody>
            {result.primers.map((primer, index) => (
              <tr key={`${String(primer.id)}:${index}`}>
                <td>{String(primer.id)}</td>
                <td>{primer.length}</td>
                <td>{fmtPercent(primer.gc)}</td>
                <td>{fmt(primer.tm.recommended, " C")}</td>
                <td>{primer.warnings.join("; ") || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <WarningList warnings={warningDetails} />
    </div>
  );
};

const DesignPrimerResult = ({ result }: { result: DesignResult }) => {
  const reason = (result as Reasoned).reason;
  if (reason) return <InvalidResult reason={reason} />;
  return (
    <div className="ibf-primer__result">
      <MetricGrid
        items={[
          {
            label: langFormat("primerTools.metric.pairTmDiff"),
            value: fmt(result.pairTmDiff, " C"),
          },
        ]}
      />
      <PrimerCards
        primers={[
          { label: langFormat("primerTools.forward"), primer: result.forward },
          { label: langFormat("primerTools.reverse"), primer: result.reverse },
        ]}
      />
      <WarningList warnings={result.warnings} />
    </div>
  );
};

const PcrResultView = ({ result }: { result: PcrResult }) => {
  const reason = (result as Reasoned).reason;
  const products = result.products as PcrProductLike[];
  const firstProduct = products[0];
  if (reason) return <InvalidResult reason={reason} />;
  return (
    <div className="ibf-primer__result">
      <MetricGrid
        items={[
          {
            label: langFormat("primerTools.metric.products"),
            value: result.summary.productCount,
          },
          {
            label: langFormat("primerTools.metric.forwardBindings"),
            value: result.summary.forwardBindingCount,
          },
          {
            label: langFormat("primerTools.metric.reverseBindings"),
            value: result.summary.reverseBindingCount,
          },
        ]}
      />
      <div className="ibf-primer__table-wrap">
        <table className="ibf-primer__table">
          <thead>
            <tr>
              <th>{langFormat("primerTools.col.product")}</th>
              <th>{langFormat("primerTools.col.range")}</th>
              <th>{langFormat("primerTools.col.length")}</th>
              <th>{langFormat("primerTools.col.notes")}</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product, index) => (
              <tr key={`${product.start}:${product.end}:${index}`}>
                <td>{index + 1}</td>
                <td>{intervalLabel(product.start, product.end)}</td>
                <td>{product.length}</td>
                <td>{product.warnings?.join("; ") || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {firstProduct ? (
        <SequencePreview
          label={langFormat("primerTools.productSequence")}
          sequence={firstProduct.sequence}
        />
      ) : null}
      <WarningList warnings={result.warnings} />
    </div>
  );
};

const MutagenesisResultView = ({ result }: { result: MutagenesisResult }) => {
  const reason = (result as Reasoned).reason;
  if (reason) return <InvalidResult reason={reason} />;
  return (
    <div className="ibf-primer__result">
      <MetricGrid
        items={[
          {
            label: langFormat("primerTools.metric.mutation"),
            value: result.mutation?.type ?? "-",
          },
          {
            label: langFormat("primerTools.metric.mutatedLength"),
            value: result.mutatedSequence?.length ?? "-",
          },
          {
            label: langFormat("primerTools.metric.pairTmDiff"),
            value: fmt(result.pairTmDiff, " C"),
          },
        ]}
      />
      <PrimerCards
        primers={[
          { label: langFormat("primerTools.forward"), primer: result.forward },
          { label: langFormat("primerTools.reverse"), primer: result.reverse },
        ]}
      />
      {result.mutatedSequence ? (
        <SequencePreview
          label={langFormat("primerTools.mutatedSequence")}
          sequence={result.mutatedSequence}
        />
      ) : null}
      <WarningList warnings={result.warnings} />
    </div>
  );
};

const SequencingResultView = ({ result }: { result: SequencingResult }) => {
  const reason = (result as Reasoned).reason;
  if (reason) return <InvalidResult reason={reason} />;
  return (
    <div className="ibf-primer__result">
      <MetricGrid
        items={[
          {
            label: langFormat("primerTools.metric.coverage"),
            value: fmt((result.coverage?.fraction ?? 0) * 100, "%"),
          },
          {
            label: langFormat("primerTools.metric.coveredBases"),
            value: result.coverage
              ? `${result.coverage.coveredBases}/${result.coverage.targetLength}`
              : "-",
          },
          {
            label: langFormat("primerTools.metric.gaps"),
            value: result.coverage?.gaps.length ?? 0,
          },
        ]}
      />
      <PrimerCards
        primers={[
          { label: langFormat("primerTools.forward"), primer: result.forward },
          { label: langFormat("primerTools.reverse"), primer: result.reverse },
        ]}
      />
      {result.coverage?.gaps.length ? (
        <div className="ibf-primer__coverage-ranges is-gap">
          {result.coverage.gaps.map((gap, index) => (
            <span key={`${gap.start}:${gap.end}:${index}`}>
              {gap.start + 1}-{gap.end}
            </span>
          ))}
        </div>
      ) : null}
      <WarningList warnings={result.warnings} />
    </div>
  );
};

const TemplateInput = ({
  circular,
  onCircularChange,
  onTemplateChange,
  readOnly = false,
  template,
}: {
  circular: boolean;
  onCircularChange: (value: boolean) => void;
  onTemplateChange: (value: string) => void;
  readOnly?: boolean;
  template: string;
}) => (
  <>
    <label className="ibf-primer__field">
      <span className="ibf-primer__field-head">
        <span>{langFormat("primerTools.template")}</span>
        <span className="ibf-primer__field-meta">
          {langFormat("primerTools.templateMeta", {
            count: String(cleanDna(template).length),
            lines: String(lineCount(template)),
          })}
        </span>
      </span>
      <textarea
        value={template}
        readOnly={readOnly}
        aria-readonly={readOnly}
        title={
          readOnly ? langFormat("toolContext.primerTemplateLocked") : undefined
        }
        onChange={(e) => onTemplateChange(e.currentTarget.value)}
      />
    </label>
    {readOnly ? null : (
      <Checkbox
        checked={circular}
        label={langFormat("primerTools.circular")}
        onChange={(e) =>
          onCircularChange(
            e.currentTarget instanceof HTMLInputElement &&
              e.currentTarget.checked,
          )
        }
      />
    )}
  </>
);

const RangeFields = ({
  end,
  onEnd,
  onStart,
  start,
}: {
  end: string;
  onEnd: (value: string) => void;
  onStart: (value: string) => void;
  start: string;
}) => (
  <div className="ibf-primer__controls">
    <label>
      <span>{langFormat("primerTools.targetStart")}</span>
      <input value={start} onChange={(e) => onStart(e.currentTarget.value)} />
    </label>
    <label>
      <span>{langFormat("primerTools.targetEnd")}</span>
      <input value={end} onChange={(e) => onEnd(e.currentTarget.value)} />
    </label>
  </div>
);

const PrimerToolsDialog = ({
  isOpen,
  onClose,
  initialTool,
  initialSequence,
  initialCircular,
  inputContext,
  selectionStart = -1,
  selectionEnd = -1,
  onAddPrimersToMap,
  onPreviewRange,
  presentation = "dialog",
}: {
  isOpen: boolean;
  onClose: () => void;
  initialTool?: string | null;
  initialSequence?: string | null;
  initialCircular?: boolean;
  inputContext?: ToolInputContext;
  selectionStart?: number;
  selectionEnd?: number;
  onAddPrimersToMap?: (primers: MapPrimerInput[], template: string) => void;
  onPreviewRange?: (
    start: number,
    end: number,
    result?: ToolRangeResultMeta,
  ) => void;
  presentation?: "dialog" | "dock";
}) => {
  const [activeId, setActiveId] = useState<PrimerToolId>("primers.properties");
  const [inputScope, setInputScope] = useState<ToolInputScope>("manual");
  const [singleSeq, setSingleSeq] = useState(DEFAULT_SINGLE);
  const [batchText, setBatchText] = useState(DEFAULT_BATCH);
  const [template, setTemplate] = useState(DEFAULT_TEMPLATE);
  const [lastInitialSequence, setLastInitialSequence] = useState<string | null>(
    null,
  );
  const [circular, setCircular] = useState(false);
  const [targetStart, setTargetStart] = useState(DEFAULT_TARGET_START);
  const [targetEnd, setTargetEnd] = useState(DEFAULT_TARGET_END);
  const [forwardPrimer, setForwardPrimer] = useState(DEFAULT_FORWARD);
  const [reversePrimer, setReversePrimer] = useState(DEFAULT_REVERSE);
  const [mutationMode, setMutationMode] = useState<MutationMode>("snv");
  const [mutationStart, setMutationStart] = useState(DEFAULT_MUTATION_POS);
  const [mutationEnd, setMutationEnd] = useState(DEFAULT_MUTATION_POS);
  const [mutationRef, setMutationRef] = useState("C");
  const [mutationAlt, setMutationAlt] = useState("A");
  const [maxAmpliconLength, setMaxAmpliconLength] = useState("50000");

  useEffect(() => {
    if (
      isOpen &&
      initialTool &&
      PRIMER_TOOLS.some((tool) => tool.id === initialTool)
    ) {
      setActiveId(initialTool as PrimerToolId);
    }
  }, [isOpen, initialTool]);

  // A current-map tool must inherit the map topology. Defaulting every editor
  // sequence to linear silently breaks origin-crossing primer/PCR workflows.
  // Standalone Tools-page use keeps its explicit linear default because it has
  // no editor context to inherit.
  useEffect(() => {
    if (!isOpen || typeof initialCircular !== "boolean") return;
    setCircular(initialCircular);
  }, [initialCircular, isOpen]);

  useEffect(() => {
    const next = cleanDna(initialSequence ?? "");
    if (!isOpen || !next || next === lastInitialSequence) return;
    setTemplate(next);
    const range = defaultRangeFor(next);
    setTargetStart(range.start);
    setTargetEnd(range.end);
    setMutationStart(range.start);
    setMutationEnd(range.start);
    // Seed the SNV reference base from the template at the mutation position so
    // the mutagenesis tool opens with a self-consistent edit instead of a "ref
    // mismatch" error on first use.
    const mutIndex = parsePositiveInt(range.start);
    const refBase = mutIndex ? next[mutIndex - 1] : undefined;
    if (refBase) setMutationRef(refBase);
    // Seed Simulate-PCR primers that actually bind this template (forward at the
    // target start, reverse-complement at the target end) so the tool shows a
    // real product on first open instead of a "no binding site" error.
    const fStart = parsePositiveInt(range.start);
    const rEnd = parsePositiveInt(range.end);
    if (fStart && next.length >= fStart + 19) {
      setForwardPrimer(next.slice(fStart - 1, fStart - 1 + 20));
    }
    if (rEnd && rEnd >= 20 && rEnd <= next.length) {
      setReversePrimer(reverseComplement(next.slice(rEnd - 20, rEnd)));
    }
    setLastInitialSequence(next);
  }, [initialSequence, isOpen, lastInitialSequence]);

  // Seed the target range from the current map selection so the primer and
  // sequencing tools design around the region highlighted on the map
  // (SnapGene-style). Declared after the sequence-seed effect so it wins; keyed
  // on the primitive selection bounds so editing the target fields afterwards is
  // not clobbered. A cleared selection (start < 0) leaves the default range.
  useEffect(() => {
    if (inputContext) return;
    if (!isOpen || selectionStart < 0 || selectionEnd < selectionStart) return;
    const length = cleanDna(initialSequence ?? "").length;
    if (!length || selectionEnd >= length) return;
    setTargetStart(String(selectionStart + 1));
    setTargetEnd(String(selectionEnd + 1));
    setMutationStart(String(selectionStart + 1));
    setMutationEnd(String(selectionEnd + 1));
    const base = cleanDna(initialSequence ?? "")[selectionStart];
    if (base) setMutationRef(base);
  }, [inputContext, isOpen, selectionStart, selectionEnd, initialSequence]);

  const active =
    PRIMER_TOOLS.find((tool) => tool.id === activeId) ?? PRIMER_TOOLS[0];
  const inputContract = findToolJs(active.id) as PrimerInputContract | null;
  const usesTargetScope = TARGET_SCOPED_MODES.has(active.mode);
  const showsContextHeader = usesTargetScope || active.mode === "simulate";
  const allowedInputScopes = inputContract?.allowedInputScopes ?? ["manual"];
  const availableScopes = {
    feature: Boolean(inputContext?.feature),
    manual: true,
    selection: Boolean(inputContext?.selection),
    whole_sequence: Boolean(inputContext?.document && initialSequence),
  };
  const preferredInputScope = chooseAvailableInputScope({
    allowedInputScopes,
    availableScopes,
    defaultInputScope: inputContract?.defaultInputScope,
  }) as ToolInputScope;

  useEffect(() => {
    if (!isOpen || !showsContextHeader) return;
    setInputScope(preferredInputScope);
    if (preferredInputScope !== "manual" || usesTargetScope) {
      const currentTemplate = cleanDna(initialSequence ?? "");
      if (currentTemplate) setTemplate(currentTemplate);
      if (typeof initialCircular === "boolean") setCircular(initialCircular);
    }
  }, [
    active.id,
    initialCircular,
    initialSequence,
    isOpen,
    preferredInputScope,
    showsContextHeader,
    usesTargetScope,
  ]);

  useEffect(() => {
    if (!isOpen || !usesTargetScope) return;
    const target =
      inputScope === "feature"
        ? inputContext?.feature
        : inputScope === "selection"
          ? inputContext?.selection
          : null;
    if (!target) return;
    setTargetStart(String(target.start + 1));
    setTargetEnd(String(target.end + 1));
    setMutationStart(String(target.start + 1));
    setMutationEnd(String(target.end + 1));
    const base = cleanDna(initialSequence ?? "")[target.start];
    if (base) setMutationRef(base);
  }, [
    inputContext?.feature,
    inputContext?.selection,
    inputScope,
    initialSequence,
    isOpen,
    usesTargetScope,
  ]);

  const changeInputScope = (nextScope: ToolInputScope) => {
    setInputScope(nextScope);
    if (nextScope !== "manual" || usesTargetScope) {
      const currentTemplate = cleanDna(initialSequence ?? "");
      if (currentTemplate) setTemplate(currentTemplate);
      if (typeof initialCircular === "boolean") setCircular(initialCircular);
    }
  };
  const templateReadOnly = Boolean(
    inputContext?.document && (usesTargetScope || inputScope !== "manual"),
  );
  const manualTargetDetail = inputContext?.document
    ? langFormat("toolContext.primerManualTarget")
    : langFormat("toolContext.primerStandaloneTarget");
  const changeCircular = (value: boolean) => {
    setInputScope("manual");
    setCircular(value);
  };
  const changeTargetStart = (value: string) => {
    setInputScope("manual");
    setTargetStart(value);
  };
  const changeTargetEnd = (value: string) => {
    setInputScope("manual");
    setTargetEnd(value);
  };
  const changeMutationStart = (value: string) => {
    setInputScope("manual");
    setMutationStart(value);
  };
  const changeMutationEnd = (value: string) => {
    setInputScope("manual");
    setMutationEnd(value);
  };
  const cleanedTemplate = useMemo(() => cleanDna(template), [template]);
  const resultMapLinked = Boolean(
    initialSequence &&
      cleanDna(initialSequence) === cleanedTemplate &&
      Boolean(initialCircular) === circular,
  );
  const singleResult = useMemo(() => primerProperties(singleSeq), [singleSeq]);
  const batchPrimers = useMemo(() => parseBatchInput(batchText), [batchText]);
  const batchResult = useMemo(
    () => analyzePrimerBatch(batchPrimers),
    [batchPrimers],
  );
  const coords = useMemo(
    () =>
      targetCoords({
        circular,
        end: targetEnd,
        sequenceLength: cleanedTemplate.length,
        start: targetStart,
      }),
    [circular, cleanedTemplate.length, targetEnd, targetStart],
  );
  const designResult = useMemo(
    () =>
      coords
        ? designPrimers(cleanedTemplate, {
            ...coords,
            circular,
          })
        : {
            forward: null,
            reverse: null,
            pairTmDiff: null,
            warnings: [],
            reason: langFormat("primerTools.invalidRange"),
          },
    [circular, cleanedTemplate, coords],
  );
  const pcrResult = useMemo(() => {
    const maxAmplicon = Number(maxAmpliconLength);
    return simulatePcr(
      cleanedTemplate,
      { forward: forwardPrimer, reverse: reversePrimer },
      {
        circular,
        maxAmpliconLength: Number.isFinite(maxAmplicon) ? maxAmplicon : 50000,
      },
    );
  }, [
    circular,
    cleanedTemplate,
    forwardPrimer,
    maxAmpliconLength,
    reversePrimer,
  ]);
  const mutagenesisResult = useMemo(() => {
    const start = parsePositiveInt(mutationStart);
    const end = parsePositiveInt(mutationEnd);
    const pos = parsePositiveInt(mutationStart);
    if (mutationMode === "insertion") {
      return pos == null
        ? {
            forward: null,
            reverse: null,
            mutatedSequence: null,
            mutation: null,
            pairTmDiff: null,
            warnings: [],
            reason: langFormat("primerTools.invalidRange"),
          }
        : designMutagenesisPrimers(
            cleanedTemplate,
            { pos, insert: mutationAlt },
            { circular },
          );
    }
    if (start == null || end == null || end < start) {
      return {
        forward: null,
        reverse: null,
        mutatedSequence: null,
        mutation: null,
        pairTmDiff: null,
        warnings: [],
        reason: langFormat("primerTools.invalidRange"),
      };
    }
    if (mutationMode === "deletion") {
      return designMutagenesisPrimers(
        cleanedTemplate,
        { start: start - 1, end, alt: "" },
        { circular },
      );
    }
    if (mutationMode === "replacement") {
      return designMutagenesisPrimers(
        cleanedTemplate,
        { start: start - 1, end, alt: mutationAlt },
        { circular },
      );
    }
    return designMutagenesisPrimers(
      cleanedTemplate,
      { pos: start - 1, ref: mutationRef, alt: mutationAlt },
      { circular },
    );
  }, [
    circular,
    cleanedTemplate,
    mutationAlt,
    mutationEnd,
    mutationMode,
    mutationRef,
    mutationStart,
  ]);
  const sequencingResult = useMemo(
    () =>
      coords
        ? sequencingPrimerPicker(cleanedTemplate, {
            ...coords,
            circular,
          })
        : {
            forward: null,
            reverse: null,
            primers: [],
            coverage: null,
            warnings: [],
            reason: langFormat("primerTools.invalidRange"),
          },
    [circular, cleanedTemplate, coords],
  );

  const setTemplateAndResetRange = (value: string) => {
    setInputScope("manual");
    setTemplate(value);
    setLastInitialSequence(null);
  };

  // Collect a designed forward/reverse pair as map-drawable primers. Skips
  // primers without coordinates (e.g. an unsatisfiable engine result).
  const pairToMapPrimers = (
    forward: { seq: string; start?: number; end?: number } | null | undefined,
    reverse: { seq: string; start?: number; end?: number } | null | undefined,
  ): MapPrimerInput[] => {
    const primers: MapPrimerInput[] = [];
    if (
      forward &&
      typeof forward.start === "number" &&
      typeof forward.end === "number"
    ) {
      primers.push({
        name: langFormat("primerTools.mapForward"),
        oligo: forward.seq,
        forward: true,
        start: forward.start,
        end: forward.end,
      });
    }
    if (
      reverse &&
      typeof reverse.start === "number" &&
      typeof reverse.end === "number"
    ) {
      primers.push({
        name: langFormat("primerTools.mapReverse"),
        oligo: reverse.seq,
        forward: false,
        start: reverse.start,
        end: reverse.end,
      });
    }
    return primers;
  };

  const AddToMapButton = ({ primers }: { primers: MapPrimerInput[] }) =>
    onAddPrimersToMap && primers.length ? (
      <div className="ibf-primer__map-action">
        <button
          type="button"
          className="ibf-primer__add-map"
          onClick={() => onAddPrimersToMap(primers, cleanedTemplate)}
        >
          {langFormat("primerTools.addToMap")}
        </button>
      </div>
    ) : null;

  const PreviewRangeButton = ({
    end,
    result,
    start,
  }: {
    end?: number;
    result: ToolRangeResultMeta;
    start?: number;
  }) => {
    if (
      !onPreviewRange ||
      typeof start !== "number" ||
      typeof end !== "number" ||
      cleanedTemplate.length <= 0
    ) {
      return null;
    }
    const inclusiveEnd =
      (((end - 1) % cleanedTemplate.length) + cleanedTemplate.length) %
      cleanedTemplate.length;
    const scopedTarget =
      inputScope === "feature"
        ? inputContext?.feature
        : inputScope === "selection"
          ? inputContext?.selection
          : null;
    const provenanceRange =
      active.mode === "simulate"
        ? undefined
        : scopedTarget
          ? { end: scopedTarget.end, start: scopedTarget.start }
          : { end: inclusiveEnd, start };
    const provenanceLength =
      scopedTarget?.length ??
      (active.mode === "simulate"
        ? cleanedTemplate.length
        : start <= inclusiveEnd
          ? inclusiveEnd - start + 1
          : cleanedTemplate.length - start + inclusiveEnd + 1);
    return (
      <button
        type="button"
        className="ibf-primer__preview-map"
        disabled={!resultMapLinked}
        title={
          resultMapLinked
            ? undefined
            : langFormat("primerTools.resultMapMismatch")
        }
        onClick={() =>
          resultMapLinked &&
          onPreviewRange(start, inclusiveEnd, {
            ...result,
            feature:
              inputScope === "feature" && inputContext?.feature
                ? {
                    id: inputContext.feature.id,
                    name: inputContext.feature.name,
                    type: inputContext.feature.type,
                  }
                : undefined,
            inputRange: provenanceRange,
            inputLength: provenanceLength,
            inputScope,
            parameters: {
              circular,
              ...(active.mode === "simulate"
                ? {
                    maxAmpliconLength:
                      Number(maxAmpliconLength) || maxAmpliconLength,
                  }
                : {}),
            },
            strand:
              inputScope === "feature"
                ? inputContext?.feature?.strand
                : undefined,
            toolId: active.id,
          })
        }
      >
        {langFormat("primerTools.previewOnMap")}
      </button>
    );
  };

  const renderActivePanel = (mode: PrimerMode) => {
    if (mode === "single") {
      return (
        <>
          <label className="ibf-primer__field">
            <span className="ibf-primer__field-head">
              <span>{langFormat("primerTools.singleInput")}</span>
              <span className="ibf-primer__field-meta">
                {langFormat("primerTools.singleMeta", {
                  count: String(compactLength(singleSeq)),
                  lines: String(lineCount(singleSeq)),
                })}
              </span>
            </span>
            <textarea
              value={singleSeq}
              onChange={(e) => setSingleSeq(e.currentTarget.value)}
            />
          </label>
          <SinglePrimerResult result={singleResult} />
        </>
      );
    }

    if (mode === "batch") {
      return (
        <>
          <label className="ibf-primer__field">
            <span className="ibf-primer__field-head">
              <span>{langFormat("primerTools.batchInput")}</span>
              <span className="ibf-primer__field-meta">
                {langFormat("primerTools.batchMeta", {
                  count: String(batchPrimers.length),
                  lines: String(lineCount(batchText)),
                })}
              </span>
            </span>
            <textarea
              value={batchText}
              onChange={(e) => setBatchText(e.currentTarget.value)}
            />
          </label>
          <BatchPrimerResult result={batchResult} />
        </>
      );
    }

    if (mode === "design") {
      return (
        <>
          <TemplateInput
            circular={circular}
            onCircularChange={changeCircular}
            onTemplateChange={setTemplateAndResetRange}
            readOnly={templateReadOnly}
            template={template}
          />
          <RangeFields
            start={targetStart}
            end={targetEnd}
            onStart={changeTargetStart}
            onEnd={changeTargetEnd}
          />
          <DesignPrimerResult result={designResult} />
          <PreviewRangeButton
            start={coords?.targetStart}
            end={coords?.targetEnd}
            result={{
              id: "primer-design-target",
              kind: "pcr",
              label: langFormat("primerTools.result.designTarget"),
            }}
          />
          <AddToMapButton
            primers={pairToMapPrimers(
              designResult.forward,
              designResult.reverse,
            )}
          />
        </>
      );
    }

    if (mode === "simulate") {
      return (
        <>
          <TemplateInput
            circular={circular}
            onCircularChange={changeCircular}
            onTemplateChange={setTemplateAndResetRange}
            readOnly={templateReadOnly}
            template={template}
          />
          <div className="ibf-primer__controls ibf-primer__controls--wide">
            <label>
              <span>{langFormat("primerTools.forward")}</span>
              <input
                value={forwardPrimer}
                onChange={(e) => setForwardPrimer(e.currentTarget.value)}
              />
            </label>
            <label>
              <span>{langFormat("primerTools.reverse")}</span>
              <input
                value={reversePrimer}
                onChange={(e) => setReversePrimer(e.currentTarget.value)}
              />
            </label>
            <label>
              <span>{langFormat("primerTools.maxAmplicon")}</span>
              <input
                value={maxAmpliconLength}
                onChange={(e) => setMaxAmpliconLength(e.currentTarget.value)}
              />
            </label>
          </div>
          <PcrResultView result={pcrResult} />
          <PreviewRangeButton
            start={(pcrResult.products as PcrProductLike[])[0]?.start}
            end={(pcrResult.products as PcrProductLike[])[0]?.end}
            result={{
              id: "pcr-amplicon-1",
              kind: "pcr",
              label: langFormat("primerTools.result.amplicon"),
            }}
          />
          <AddToMapButton
            primers={(() => {
              const first = (pcrResult.products as PcrProductLike[])[0];
              if (!first) return [];
              const bindingToPrimer = (binding?: PcrBindingLike) =>
                binding
                  ? {
                      seq: binding.primerSeq,
                      start: binding.start,
                      end: binding.end,
                    }
                  : null;
              return pairToMapPrimers(
                bindingToPrimer(first.forwardBinding),
                bindingToPrimer(first.reverseBinding),
              );
            })()}
          />
        </>
      );
    }

    if (mode === "mutagenesis") {
      return (
        <>
          <TemplateInput
            circular={circular}
            onCircularChange={changeCircular}
            onTemplateChange={setTemplateAndResetRange}
            readOnly={templateReadOnly}
            template={template}
          />
          <div className="ibf-primer__controls ibf-primer__controls--wide">
            <label>
              <span>{langFormat("primerTools.mutationType")}</span>
              <select
                value={mutationMode}
                onChange={(e) =>
                  setMutationMode(e.currentTarget.value as MutationMode)
                }
              >
                <option value="snv">
                  {langFormat("primerTools.mutation.snv")}
                </option>
                <option value="replacement">
                  {langFormat("primerTools.mutation.replacement")}
                </option>
                <option value="insertion">
                  {langFormat("primerTools.mutation.insertion")}
                </option>
                <option value="deletion">
                  {langFormat("primerTools.mutation.deletion")}
                </option>
              </select>
            </label>
            <label>
              <span>
                {mutationMode === "insertion"
                  ? langFormat("primerTools.insertAfter")
                  : langFormat("primerTools.targetStart")}
              </span>
              <input
                value={mutationStart}
                onChange={(e) => changeMutationStart(e.currentTarget.value)}
              />
            </label>
            {mutationMode === "replacement" || mutationMode === "deletion" ? (
              <label>
                <span>{langFormat("primerTools.targetEnd")}</span>
                <input
                  value={mutationEnd}
                  onChange={(e) => changeMutationEnd(e.currentTarget.value)}
                />
              </label>
            ) : null}
            {mutationMode === "snv" ? (
              <label>
                <span>{langFormat("primerTools.refBase")}</span>
                <input
                  value={mutationRef}
                  onChange={(e) => setMutationRef(e.currentTarget.value)}
                />
              </label>
            ) : null}
            {mutationMode !== "deletion" ? (
              <label>
                <span>{langFormat("primerTools.altBases")}</span>
                <input
                  value={mutationAlt}
                  onChange={(e) => setMutationAlt(e.currentTarget.value)}
                />
              </label>
            ) : null}
          </div>
          <MutagenesisResultView result={mutagenesisResult} />
          <AddToMapButton
            primers={pairToMapPrimers(
              mutagenesisResult.forward,
              mutagenesisResult.reverse,
            )}
          />
        </>
      );
    }

    return (
      <>
        <TemplateInput
          circular={circular}
          onCircularChange={changeCircular}
          onTemplateChange={setTemplateAndResetRange}
          readOnly={templateReadOnly}
          template={template}
        />
        <RangeFields
          start={targetStart}
          end={targetEnd}
          onStart={changeTargetStart}
          onEnd={changeTargetEnd}
        />
        <SequencingResultView result={sequencingResult} />
        <PreviewRangeButton
          start={coords?.targetStart}
          end={coords?.targetEnd}
          result={{
            id: "sequencing-coverage-target",
            kind: "pcr",
            label: langFormat("primerTools.result.sequencingTarget"),
          }}
        />
        <AddToMapButton
          primers={pairToMapPrimers(
            sequencingResult.forward,
            sequencingResult.reverse,
          )}
        />
      </>
    );
  };

  return (
    <ToolSurface isOpen={isOpen} onClose={onClose} presentation={presentation}>
      <div className="ibf-primer__body">
        <nav
          className="ibf-primer__nav"
          aria-label={langFormat("primerTools.title")}
        >
          {PRIMER_TOOLS.map((tool) => (
            <button
              type="button"
              key={tool.id}
              className={`ibf-primer__nav-item${tool.id === active.id ? " is-active" : ""}`}
              onClick={() => setActiveId(tool.id)}
            >
              {toolLabel({ id: tool.id, label: tool.label })}
            </button>
          ))}
        </nav>
        <div className="ibf-primer__panel">
          {showsContextHeader ? (
            <ToolInputContextHeader
              allowedScopes={allowedInputScopes}
              availableScopes={availableScopes}
              context={inputContext}
              onScopeChange={changeInputScope}
              scope={inputScope}
              scopeDetails={
                usesTargetScope
                  ? {
                      manual: manualTargetDetail,
                    }
                  : undefined
              }
              scopeLabel={
                usesTargetScope
                  ? langFormat("toolContext.targetLabel")
                  : undefined
              }
              scopeNames={
                usesTargetScope
                  ? {
                      manual: langFormat("toolContext.scope.manualTarget"),
                    }
                  : undefined
              }
            />
          ) : null}
          {renderActivePanel(active.mode)}
        </div>
      </div>
    </ToolSurface>
  );
};

export default PrimerToolsDialog;
