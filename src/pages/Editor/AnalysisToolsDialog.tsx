import "./AnalysisToolsDialog.css";

import { Checkbox, Dialog } from "@blueprintjs/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { baseComposition } from "@/features/analysis/baseComposition.js";
import { codonUsage } from "@/features/analysis/codonUsage.js";
import {
  cumulativeGcSkew,
  gcContentTrack,
} from "@/features/analysis/gcTrack.js";
import { localSimilaritySearch } from "@/features/analysis/localSimilaritySearch.js";
import { nearestNeighborTm } from "@/features/analysis/nnTm.js";
import { findOrfs } from "@/features/analysis/orfFinder.js";
import { scanProteinMotifs } from "@/features/analysis/proteinMotifScan.js";
import { proteinStats } from "@/features/analysis/proteinStats.js";
import { sequenceComplexity } from "@/features/analysis/sequenceComplexity.js";
import { findMatches } from "@/features/analysis/sequenceSearch.js";
import { sequenceStats } from "@/features/analysis/sequenceStats.js";
import { translate, translateFrames } from "@/features/analysis/translate.js";
import { buildCommonFeatureAnnotations } from "@/features/annotation/commonFeatures.js";
import { parseFasta } from "@/features/formats/fastaTools.js";
import { findTool as findToolJs } from "@/features/tools/toolCatalog.js";
import { chooseAvailableInputScope } from "@/features/tools/toolInputScope.js";
import { createToolRunProvenance } from "@/features/tools/toolRunProvenance.js";
import { langFormat } from "@/lang";

import ToolInputContextHeader, {
  type ToolInputContext,
  type ToolInputFeatureContext,
} from "./ToolInputContextHeader";
import { toolLabel } from "./toolLabel";
import type { ToolInputScope } from "./ToolsLauncher";

// Tools > Analyze surface. Thin UI over deterministic engines in
// src/features/analysis and src/features/annotation; all biological
// calculations stay in those modules and remain covered by their golden tests.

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
    <section className="ibf-analysis-tools ibf-analysis-tools--dock ibf-tool-dock">
      {children}
    </section>
  ) : (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("analysisTools.title")}
      icon="chart"
      className="ibf-analysis-tools"
    >
      {children}
    </DialogBox>
  );

const ANALYSIS_TOOLS = [
  { id: "analyze.sequence-stats", label: "Sequence overview", mode: "stats" },
  {
    id: "analyze.base-composition",
    label: "Base composition",
    mode: "base",
    internal: true,
  },
  { id: "analyze.gc-track", label: "GC content and skew", mode: "gc" },
  { id: "analyze.orf-finder", label: "ORF finder", mode: "orf" },
  {
    id: "analyze.common-feature-annotation",
    label: "Auto-annotate common features",
    mode: "features",
  },
  {
    id: "analyze.translate-frames",
    label: "Translate DNA",
    mode: "translate",
  },
  { id: "analyze.codon-usage", label: "Codon usage", mode: "codon" },
  {
    id: "analyze.sequence-search",
    label: "Find sequence or motif",
    mode: "search",
  },
  {
    id: "analyze.local-similarity-search",
    label: "Local similarity search",
    mode: "similarity",
    internal: true,
  },
  {
    id: "analyze.sequence-complexity",
    label: "Sequence complexity",
    mode: "complexity",
    internal: true,
  },
  { id: "analyze.protein-stats", label: "Protein properties", mode: "protein" },
  {
    id: "analyze.protein-domain-motifs",
    label: "Protein domain motifs",
    mode: "motifs",
    internal: true,
  },
  {
    id: "analyze.nn-tm",
    label: "Nearest-neighbor Tm",
    mode: "tm",
    internal: true,
  },
] as const;

type AnalysisTool = (typeof ANALYSIS_TOOLS)[number];
type AnalysisToolId = AnalysisTool["id"];
type AnalysisMode = AnalysisTool["mode"];
type AnalysisInputContract = {
  allowedInputScopes: ToolInputScope[];
  defaultInputScope: ToolInputScope;
};
const isVisibleAnalysisTool = (tool: AnalysisTool) =>
  !("internal" in tool && tool.internal);
const DEFAULT_ANALYSIS_TOOL = ANALYSIS_TOOLS[0]!;
const VISIBLE_ANALYSIS_TOOLS = ANALYSIS_TOOLS.filter(isVisibleAnalysisTool);

type TableValue = string | number | null | undefined;
type SimilarityResult = {
  matches: {
    identity: number;
    name: string;
    strand: number;
    subjectEnd: number;
    subjectStart: number;
  }[];
  ok: boolean;
  reason?: string;
  summary: { recordCount: number; reportedCount: number };
  warnings?: string[];
};
type MotifScanResult = {
  matches: { end: number; name: string; sequence: string; start: number }[];
  ok: boolean;
  reason?: string;
  summary: { matchCount: number; validMotifCount: number };
  warnings?: string[];
};

export const ANALYSIS_TOOL_IDS = new Set<string>(
  VISIBLE_ANALYSIS_TOOLS.map((tool) => tool.id),
);

const DEFAULT_DNA = [
  "TAATACGACTCACTATAGGG",
  "ATGGCTAGCGTTAAAGGTGCTGATGCTGCTGCTGCTGCTGCTGCTGCTGCTGCTGCTTAA",
  "CAGGAAACAGCTATGAC",
].join("");
const DEFAULT_PROTEIN =
  "MALWMRLLPLLALLALWGPDPAAAFVNQHLCGSHLVEALYLVCGERGFFYTPKT";
const DEFAULT_MOTIF = "ATG";
const DEFAULT_LIBRARY = [
  ">local_match",
  "TTTTAATACGACTCACTATAGGGATGGCTAGCGTTAAAGGTGCT",
  ">reverse_candidate",
  "AGCACCTTTAACGCTAGCCATCCCTATAGTGAGTCGTATTA",
].join("\n");
const DEFAULT_PROTEIN_MOTIFS = [
  "signal_hydrophobic,Signal-like hydrophobic stretch,[LIVMA]{4}",
  "basic_patch,Basic patch,K[KR]",
].join("\n");

const fmt = (value: number | null | undefined, digits = 1, suffix = "") =>
  typeof value === "number" && Number.isFinite(value)
    ? `${Number(value.toFixed(digits))}${suffix}`
    : "-";

const pct = (fraction: number | null | undefined) =>
  fmt(typeof fraction === "number" ? fraction * 100 : null, 1, "%");

const bpRange = (start: number, end: number) => `${start + 1}-${end}`;
const compactLength = (value: string) => value.replace(/\s/g, "").length;
const lineCount = (value: string) =>
  value.trim() ? value.split(/\r?\n/).length : 0;

const inputMeta = (value: string) =>
  langFormat("analysisTools.inputMeta", {
    count: String(compactLength(value)),
    lines: String(lineCount(value)),
  });

const MetricGrid = ({
  items,
}: {
  items: { label: string; value: TableValue }[];
}) => (
  <div className="ibf-analysis-tools__metrics">
    {items.map((item) => (
      <div key={item.label}>
        <span>{item.label}</span>
        <strong>{item.value ?? "-"}</strong>
      </div>
    ))}
  </div>
);

const MiniTable = ({
  columns,
  rows,
  totalRows,
}: {
  columns: string[];
  rows: TableValue[][];
  totalRows?: number;
}) =>
  rows.length ? (
    <div className="ibf-analysis-tools__table-wrap">
      <table className="ibf-analysis-tools__table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.join(":")}:${index}`}>
              {row.map((value, cell) => (
                <td key={`${index}:${cell}`}>{value ?? "-"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {typeof totalRows === "number" && totalRows > rows.length ? (
        <div className="ibf-analysis-tools__table-note">
          {langFormat("analysisTools.rowsShown", {
            shown: String(rows.length),
            total: String(totalRows),
          })}
        </div>
      ) : null}
    </div>
  ) : (
    <div className="ibf-analysis-tools__empty">
      {langFormat("analysisTools.noRows")}
    </div>
  );

const WarningList = ({ warnings }: { warnings?: string[] }) =>
  warnings?.length ? (
    <div className="ibf-analysis-tools__warnings">
      <strong>{langFormat("analysisTools.warnings")}</strong>
      <ul>
        {warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
    </div>
  ) : null;

const ProteinPreview = ({ value }: { value: string }) => (
  <pre className="ibf-analysis-tools__protein">{value || "-"}</pre>
);

const inputLabelForMode = (mode: AnalysisMode) => {
  if (mode === "protein" || mode === "motifs") {
    return langFormat("analysisTools.input.protein");
  }
  if (mode === "tm") return langFormat("analysisTools.input.oligo");
  if (mode === "similarity") return langFormat("analysisTools.input.query");
  return langFormat("analysisTools.input.sequence");
};

const parseMotifDefinitions = (value: string) =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [id, name, pattern] = line.split(",").map((part) => part.trim());
      return {
        id: id || `motif-${index + 1}`,
        name: name || id || `motif-${index + 1}`,
        pattern: pattern || name || id || "",
      };
    });

// A protein tool fed a DNA/RNA sequence would analyze A/C/G/T as amino acids and
// report confident but meaningless numbers (Length/Mass/pI/GRAVY, an A/C/G/T-only
// "amino acid" table). Detect nucleotide input so the protein panels warn and
// guide the user to translate first, instead of showing a plausible-looking lie.
// Heuristic: non-empty (>=12 chars) and >=90% ACGTUN — a real >=12-residue
// protein being 90% those letters is astronomically unlikely.
const looksLikeNucleotide = (seq: string): boolean => {
  const cleaned = seq.toUpperCase().replace(/\s/g, "");
  if (cleaned.length < 12) return false;
  let nt = 0;
  for (const ch of cleaned) if ("ACGTUN".includes(ch)) nt += 1;
  return nt / cleaned.length >= 0.9;
};

const AnalysisResult = ({
  mode,
  sequence,
  motif,
  circular,
  frame,
  libraryText,
  minAa,
  motifDefinitions,
  windowSize,
  featureContext,
}: {
  mode: AnalysisMode;
  sequence: string;
  motif: string;
  circular: boolean;
  frame: number;
  libraryText: string;
  minAa: number;
  motifDefinitions: string;
  windowSize: number;
  featureContext?: ToolInputFeatureContext | null;
}) => {
  const stats = useMemo(() => sequenceStats(sequence), [sequence]);
  const composition = useMemo(() => baseComposition(sequence), [sequence]);
  const gcTrack = useMemo(
    () => gcContentTrack(sequence, { windowSize }),
    [sequence, windowSize],
  );
  const skewTrack = useMemo(
    () => cumulativeGcSkew(sequence, { windowSize }),
    [sequence, windowSize],
  );
  const orfs = useMemo(
    () => findOrfs(sequence, { minAminoAcids: minAa, circular }),
    [circular, minAa, sequence],
  );
  const features = useMemo(
    () => buildCommonFeatureAnnotations({ sequence, circular }),
    [circular, sequence],
  );
  const frames = useMemo(() => translateFrames(sequence), [sequence]);
  const featureProtein = useMemo(
    () =>
      featureContext
        ? translate(sequence, { frame: featureContext.codonStart })
        : "",
    [featureContext, sequence],
  );
  const codons = useMemo(
    () => codonUsage(sequence, { frame }),
    [frame, sequence],
  );
  const matches = useMemo(
    () => findMatches(sequence, motif, { circular, bothStrands: true }),
    [circular, motif, sequence],
  );
  const localRecords = useMemo(() => {
    const parsed = parseFasta(libraryText, { alphabet: "dna" });
    return parsed.ok ? parsed.records : [];
  }, [libraryText]);
  const similarity = useMemo<SimilarityResult>(
    () =>
      localSimilaritySearch(sequence, localRecords, {
        defaultCircular: circular,
        includeReverseComplement: true,
      }) as unknown as SimilarityResult,
    [circular, localRecords, sequence],
  );
  const complexity = useMemo(
    () => sequenceComplexity(sequence, { windowSize }),
    [sequence, windowSize],
  );
  const protein = useMemo(() => proteinStats(sequence), [sequence]);
  const motifScan = useMemo<MotifScanResult>(
    () =>
      scanProteinMotifs(
        sequence,
        parseMotifDefinitions(motifDefinitions),
      ) as unknown as MotifScanResult,
    [motifDefinitions, sequence],
  );
  const tm = useMemo(() => nearestNeighborTm(sequence), [sequence]);

  if (mode === "stats") {
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.length"),
              value: stats.length,
            },
            {
              label: langFormat("analysisTools.metric.gc"),
              value: pct(stats.gcContent),
            },
            {
              label: langFormat("analysisTools.metric.tm"),
              value: fmt(stats.meltingTemp.tm, 1, " C"),
            },
            {
              label: langFormat("analysisTools.metric.mass"),
              value: fmt(stats.molecularWeight, 0, " Da"),
            },
          ]}
        />
        <MiniTable
          columns={[
            langFormat("analysisTools.col.base"),
            langFormat("analysisTools.col.count"),
          ]}
          rows={["A", "C", "G", "T", "N"].map((base) => [
            base,
            stats.composition[base as keyof typeof stats.composition],
          ])}
        />
      </>
    );
  }

  if (mode === "base") {
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.length"),
              value: composition.total,
            },
            {
              label: langFormat("analysisTools.metric.gc"),
              value: pct(composition.fractions.G + composition.fractions.C),
            },
          ]}
        />
        <MiniTable
          columns={[
            langFormat("analysisTools.col.base"),
            langFormat("analysisTools.col.count"),
            langFormat("analysisTools.col.fraction"),
          ]}
          rows={["A", "C", "G", "T", "N"].map((base) => [
            base,
            composition.counts[base as keyof typeof composition.counts],
            pct(
              composition.fractions[base as keyof typeof composition.fractions],
            ),
          ])}
        />
      </>
    );
  }

  if (mode === "gc") {
    const gcValues = gcTrack.map((point) => point.gc);
    const skewValues = skewTrack.map((point) => point.cumulative);
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.windows"),
              value: gcTrack.length,
            },
            {
              label: langFormat("analysisTools.metric.gcMin"),
              value: pct(gcValues.length ? Math.min(...gcValues) : null),
            },
            {
              label: langFormat("analysisTools.metric.gcMax"),
              value: pct(gcValues.length ? Math.max(...gcValues) : null),
            },
            {
              label: langFormat("analysisTools.metric.skewLast"),
              value: fmt(
                skewValues.length ? skewValues[skewValues.length - 1] : null,
                2,
              ),
            },
          ]}
        />
        <MiniTable
          columns={[
            langFormat("analysisTools.col.range"),
            "GC",
            langFormat("analysisTools.col.skew"),
          ]}
          totalRows={gcTrack.length}
          rows={gcTrack
            .slice(0, 16)
            .map((point, index) => [
              bpRange(point.start, point.end),
              pct(point.gc),
              fmt(skewTrack[index]?.cumulative, 2),
            ])}
        />
      </>
    );
  }

  if (mode === "orf") {
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.orfs"),
              value: orfs.length,
            },
            {
              label: langFormat("analysisTools.metric.longestAa"),
              value: orfs.length
                ? Math.max(...orfs.map((orf) => orf.lengthAa))
                : 0,
            },
          ]}
        />
        <MiniTable
          columns={[
            langFormat("analysisTools.col.range"),
            langFormat("analysisTools.col.strand"),
            langFormat("analysisTools.col.frame"),
            langFormat("analysisTools.col.aa"),
          ]}
          totalRows={orfs.length}
          rows={orfs
            .slice(0, 20)
            .map((orf) => [
              bpRange(orf.start, orf.end),
              orf.strand === 1 ? "+" : "-",
              orf.frame,
              orf.lengthAa,
            ])}
        />
      </>
    );
  }

  if (mode === "features") {
    return (
      <MiniTable
        columns={[
          langFormat("analysisTools.col.feature"),
          langFormat("analysisTools.col.type"),
          langFormat("analysisTools.col.range"),
          langFormat("analysisTools.col.strand"),
        ]}
        rows={features.map((feature) => [
          feature.name,
          feature.type,
          bpRange(feature.start, feature.end),
          feature.strand === -1 ? "-" : "+",
        ])}
      />
    );
  }

  if (mode === "translate") {
    const translationRows = featureContext
      ? [
          [
            featureContext.strand === 1 ? "+" : "-",
            `${featureContext.strand === 1 ? "+" : "-"}${featureContext.codonStart + 1}`,
            featureProtein.slice(0, 120),
          ],
        ]
      : frames.map((item) => [
          item.strand === 1 ? "+" : "-",
          item.frame,
          item.protein.slice(0, 120),
        ]);
    return (
      <MiniTable
        columns={[
          langFormat("analysisTools.col.strand"),
          langFormat("analysisTools.col.frame"),
          langFormat("analysisTools.col.protein"),
        ]}
        rows={translationRows}
      />
    );
  }

  if (mode === "codon") {
    const usedCodons = codons.codons
      .filter((codon) => codon.count > 0)
      .sort((a, b) => b.count - a.count || a.codon.localeCompare(b.codon));
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.codons"),
              value: codons.countedCodons,
            },
            {
              label: langFormat("analysisTools.metric.gc3"),
              value: fmt(codons.gc3, 1, "%"),
            },
            {
              label: langFormat("analysisTools.metric.ambiguous"),
              value: codons.ambiguousCodons,
            },
            {
              label: langFormat("analysisTools.metric.stops"),
              value: codons.stopCodons,
            },
          ]}
        />
        <MiniTable
          columns={[
            langFormat("analysisTools.col.codon"),
            langFormat("analysisTools.col.aa"),
            langFormat("analysisTools.col.count"),
            langFormat("analysisTools.col.fraction"),
          ]}
          totalRows={usedCodons.length}
          rows={usedCodons
            .slice(0, 18)
            .map((codon) => [
              codon.codon,
              codon.aminoAcid,
              codon.count,
              pct(codon.fraction),
            ])}
        />
        <WarningList warnings={codons.warnings} />
      </>
    );
  }

  if (mode === "search") {
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.matches"),
              value: matches.length,
            },
            {
              label: langFormat("analysisTools.metric.query"),
              value: motif || "-",
            },
          ]}
        />
        <MiniTable
          columns={[
            langFormat("analysisTools.col.range"),
            langFormat("analysisTools.col.strand"),
          ]}
          totalRows={matches.length}
          rows={matches
            .slice(0, 30)
            .map((match) => [
              bpRange(match.start, match.end),
              match.strand === 1 ? "+" : "-",
            ])}
        />
      </>
    );
  }

  if (mode === "similarity") {
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.records"),
              value: similarity.summary.recordCount,
            },
            {
              label: langFormat("analysisTools.metric.matches"),
              value: similarity.summary.reportedCount,
            },
          ]}
        />
        {similarity.ok ? (
          <MiniTable
            columns={[
              langFormat("analysisTools.col.record"),
              langFormat("analysisTools.col.identity"),
              langFormat("analysisTools.col.strand"),
              langFormat("analysisTools.col.range"),
            ]}
            totalRows={similarity.matches.length}
            rows={similarity.matches
              .slice(0, 20)
              .map((match) => [
                match.name,
                pct(match.identity),
                match.strand === 1 ? "+" : "-",
                bpRange(match.subjectStart, match.subjectEnd),
              ])}
          />
        ) : (
          <div className="ibf-analysis-tools__empty">{similarity.reason}</div>
        )}
        <WarningList warnings={similarity.warnings} />
      </>
    );
  }

  if (mode === "complexity") {
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.homopolymers"),
              value: complexity.homopolymers.length,
            },
            {
              label: langFormat("analysisTools.metric.repeats"),
              value: complexity.tandemRepeats.length,
            },
            {
              label: langFormat("analysisTools.metric.lowComplexity"),
              value: complexity.lowComplexityWindows.length,
            },
            {
              label: langFormat("analysisTools.metric.gcExtreme"),
              value: complexity.gcExtremeWindows.length,
            },
          ]}
        />
        <MiniTable
          columns={[
            langFormat("analysisTools.col.type"),
            langFormat("analysisTools.col.range"),
            langFormat("analysisTools.col.detail"),
          ]}
          totalRows={
            complexity.homopolymers.length + complexity.tandemRepeats.length
          }
          rows={[
            ...complexity.homopolymers
              .slice(0, 8)
              .map((run) => [
                "homopolymer",
                bpRange(run.start, run.end),
                `${run.base} x${run.length}`,
              ]),
            ...complexity.tandemRepeats
              .slice(0, 8)
              .map((repeat) => [
                "repeat",
                bpRange(repeat.start, repeat.end),
                `${repeat.motif} x${repeat.copies}`,
              ]),
          ]}
        />
        <WarningList warnings={complexity.warnings} />
      </>
    );
  }

  if (mode === "protein") {
    if (looksLikeNucleotide(sequence)) {
      return (
        <div className="ibf-analysis-tools__notice">
          {langFormat("analysisTools.protein.nucleotideWarning")}
        </div>
      );
    }
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.length"),
              value: protein.length,
            },
            {
              label: langFormat("analysisTools.metric.mass"),
              value: fmt(protein.molecularWeight, 1, " Da"),
            },
            { label: "pI", value: fmt(protein.isoelectricPoint, 2) },
            { label: "GRAVY", value: fmt(protein.gravy, 2) },
          ]}
        />
        <MiniTable
          columns={[
            langFormat("analysisTools.col.aa"),
            langFormat("analysisTools.col.count"),
          ]}
          rows={Object.entries(protein.composition)
            .filter(([, count]) => count > 0)
            .map(([aa, count]) => [aa, count])}
        />
      </>
    );
  }

  if (mode === "motifs") {
    if (looksLikeNucleotide(sequence)) {
      return (
        <div className="ibf-analysis-tools__notice">
          {langFormat("analysisTools.protein.nucleotideWarning")}
        </div>
      );
    }
    return (
      <>
        <MetricGrid
          items={[
            {
              label: langFormat("analysisTools.metric.motifs"),
              value: motifScan.summary.validMotifCount,
            },
            {
              label: langFormat("analysisTools.metric.matches"),
              value: motifScan.summary.matchCount,
            },
          ]}
        />
        {motifScan.ok ? (
          <MiniTable
            columns={[
              langFormat("analysisTools.col.motif"),
              langFormat("analysisTools.col.range"),
              langFormat("analysisTools.col.sequence"),
            ]}
            totalRows={motifScan.matches.length}
            rows={motifScan.matches
              .slice(0, 24)
              .map((match) => [
                match.name,
                bpRange(match.start, match.end),
                match.sequence,
              ])}
          />
        ) : (
          <div className="ibf-analysis-tools__empty">{motifScan.reason}</div>
        )}
        <WarningList warnings={motifScan.warnings} />
      </>
    );
  }

  return (
    <div className="ibf-analysis-tools__result">
      <MetricGrid
        items={[
          {
            label: "Tm",
            value:
              tm === null
                ? langFormat("analysisTools.tmUnavailable")
                : fmt(tm, 1, " C"),
          },
        ]}
      />
      <ProteinPreview
        value={sequence.toUpperCase().replace(/[^ACGTUN]/g, "")}
      />
    </div>
  );
};

const AnalysisToolsDialog = ({
  isOpen,
  onClose,
  initialTool,
  initialSequence,
  inputContext,
  presentation = "dialog",
}: {
  isOpen: boolean;
  onClose: () => void;
  initialTool?: string | null;
  initialSequence?: string | null;
  inputContext?: ToolInputContext;
  presentation?: "dialog" | "dock";
}) => {
  const [activeId, setActiveId] = useState<AnalysisToolId>(
    DEFAULT_ANALYSIS_TOOL.id,
  );
  const [wholeSequence, setWholeSequence] = useState(
    () => initialSequence?.trim() ?? "",
  );
  const [manualSequence, setManualSequence] = useState(() =>
    initialSequence?.trim() ? "" : DEFAULT_DNA,
  );
  const [manualDocumentId, setManualDocumentId] = useState<string | null>(
    inputContext?.document?.id ?? null,
  );
  const [inputScope, setInputScope] = useState<ToolInputScope>("manual");
  const [lastInitialSequence, setLastInitialSequence] = useState<string | null>(
    null,
  );
  const [motif, setMotif] = useState(DEFAULT_MOTIF);
  const [libraryText, setLibraryText] = useState(DEFAULT_LIBRARY);
  const [motifDefinitions, setMotifDefinitions] = useState(
    DEFAULT_PROTEIN_MOTIFS,
  );
  const [circular, setCircular] = useState(true);
  const [frame, setFrame] = useState(0);
  const [minAa, setMinAa] = useState(8);
  const [windowSize, setWindowSize] = useState(40);

  useEffect(() => {
    if (
      isOpen &&
      initialTool &&
      VISIBLE_ANALYSIS_TOOLS.some((tool) => tool.id === initialTool)
    ) {
      setActiveId(initialTool as AnalysisToolId);
    }
  }, [isOpen, initialTool]);

  useEffect(() => {
    const next = initialSequence?.trim() || null;
    if (isOpen && next && next !== lastInitialSequence) {
      setWholeSequence(next);
      setLastInitialSequence(next);
    }
  }, [initialSequence, isOpen, lastInitialSequence]);

  useEffect(() => {
    if (inputContext?.document) {
      setCircular(inputContext.document.circular);
      if (inputContext.document.id !== manualDocumentId) {
        setManualSequence("");
        setManualDocumentId(inputContext.document.id);
      }
    }
  }, [inputContext?.document, manualDocumentId]);

  const active =
    VISIBLE_ANALYSIS_TOOLS.find((tool) => tool.id === activeId) ??
    DEFAULT_ANALYSIS_TOOL;
  const inputContract = findToolJs(active.id) as AnalysisInputContract | null;
  const allowedInputScopes = inputContract?.allowedInputScopes ?? ["manual"];
  const selectedFeatureIsCds =
    inputContext?.feature?.type?.toUpperCase() === "CDS";
  const availableScopes = {
    feature: Boolean(inputContext?.feature && selectedFeatureIsCds),
    manual: true,
    selection: Boolean(inputContext?.selection?.sequence),
    whole_sequence: Boolean(inputContext?.document && wholeSequence),
  };
  const preferredInputScope = chooseAvailableInputScope({
    allowedInputScopes,
    availableScopes,
    defaultInputScope: inputContract?.defaultInputScope,
  }) as ToolInputScope;

  useEffect(() => {
    setInputScope(preferredInputScope);
  }, [active.id, preferredInputScope]);

  const scopedSequence =
    inputScope === "whole_sequence"
      ? wholeSequence
      : inputScope === "feature"
        ? (inputContext?.feature?.sequence ?? "")
        : inputScope === "selection"
          ? (inputContext?.selection?.sequence ?? "")
          : manualSequence;
  const useProteinDefault =
    (active.mode === "protein" || active.mode === "motifs") &&
    inputScope === "manual" &&
    manualSequence === DEFAULT_DNA;
  const displayedSequence = useProteinDefault
    ? DEFAULT_PROTEIN
    : scopedSequence;

  const setDisplayedSequence = (value: string) => {
    if (inputScope === "manual") {
      setManualSequence(value);
    }
  };
  const effectiveFrame =
    inputScope === "feature" && inputContext?.feature
      ? inputContext.feature.codonStart
      : frame;
  const inputNotice =
    ["feature", "selection"].includes(inputContract?.defaultInputScope ?? "") &&
    !availableScopes.feature &&
    !inputContext?.selection &&
    inputScope === "manual" &&
    !manualSequence.trim()
      ? langFormat("toolContext.selectionRequired")
      : null;
  const resultParameters = useMemo(() => {
    const parameters: Record<string, boolean | number | string> = {};
    if (["orf", "features", "search", "similarity"].includes(active.mode)) {
      parameters.circular = circular;
    }
    if (active.mode === "codon" && inputScope !== "feature") {
      parameters.frame = effectiveFrame;
    }
    if (active.mode === "orf") parameters.minAa = minAa;
    if (["gc", "complexity"].includes(active.mode)) {
      parameters.windowSize = windowSize;
    }
    if (active.mode === "search") parameters.query = motif;
    return parameters;
  }, [
    active.mode,
    circular,
    effectiveFrame,
    inputScope,
    minAa,
    motif,
    windowSize,
  ]);
  const resultProvenance = useMemo(() => {
    const scopedContext =
      inputScope === "feature"
        ? inputContext?.feature
        : inputScope === "selection"
          ? inputContext?.selection
          : null;
    return createToolRunProvenance({
      documentName:
        inputScope === "manual" ? undefined : inputContext?.document?.name,
      documentVersion:
        inputScope === "manual" ? undefined : inputContext?.document?.version,
      feature: inputScope === "feature" ? inputContext?.feature : undefined,
      frame:
        active.mode === "codon" || inputScope === "feature"
          ? effectiveFrame
          : undefined,
      inputLength: compactLength(displayedSequence),
      inputRange: scopedContext
        ? { end: scopedContext.end, start: scopedContext.start }
        : undefined,
      inputScope,
      parameters: resultParameters,
      strand:
        inputScope === "feature" ? inputContext?.feature?.strand : undefined,
      toolId: active.id,
    });
  }, [
    active.id,
    active.mode,
    displayedSequence,
    effectiveFrame,
    inputContext,
    inputScope,
    resultParameters,
  ]);

  return (
    <ToolSurface isOpen={isOpen} onClose={onClose} presentation={presentation}>
      <div className="ibf-analysis-tools__body">
        <nav
          className="ibf-analysis-tools__nav"
          aria-label={langFormat("analysisTools.title")}
        >
          {VISIBLE_ANALYSIS_TOOLS.map((tool) => (
            <button
              type="button"
              key={tool.id}
              className={`ibf-analysis-tools__nav-item${tool.id === active.id ? " is-active" : ""}`}
              onClick={() => setActiveId(tool.id)}
            >
              {toolLabel({ id: tool.id, label: tool.label })}
            </button>
          ))}
        </nav>
        <div className="ibf-analysis-tools__panel">
          <ToolInputContextHeader
            allowedScopes={allowedInputScopes}
            availableScopes={availableScopes}
            context={inputContext}
            notice={inputNotice}
            scope={inputScope}
            onScopeChange={setInputScope}
          />
          <label className="ibf-analysis-tools__field">
            <span className="ibf-analysis-tools__field-head">
              <span>{inputLabelForMode(active.mode)}</span>
              <span className="ibf-analysis-tools__field-meta">
                {inputMeta(displayedSequence)}
              </span>
            </span>
            <textarea
              value={displayedSequence}
              readOnly={inputScope !== "manual"}
              aria-readonly={inputScope !== "manual"}
              placeholder={langFormat("toolContext.manualPlaceholder")}
              onChange={(e) => setDisplayedSequence(e.currentTarget.value)}
            />
          </label>

          {active.mode === "similarity" ? (
            <label className="ibf-analysis-tools__field">
              <span className="ibf-analysis-tools__field-head">
                <span>{langFormat("analysisTools.localLibrary")}</span>
                <span className="ibf-analysis-tools__field-meta">
                  {langFormat("analysisTools.inputMeta", {
                    count: String(compactLength(libraryText)),
                    lines: String(lineCount(libraryText)),
                  })}
                </span>
              </span>
              <textarea
                value={libraryText}
                onChange={(e) => setLibraryText(e.currentTarget.value)}
              />
            </label>
          ) : null}

          {active.mode === "motifs" ? (
            <label className="ibf-analysis-tools__field">
              <span className="ibf-analysis-tools__field-head">
                <span>{langFormat("analysisTools.motifDefinitions")}</span>
                <span className="ibf-analysis-tools__field-meta">
                  {langFormat("analysisTools.motifFormat")}
                </span>
              </span>
              <textarea
                value={motifDefinitions}
                onChange={(e) => setMotifDefinitions(e.currentTarget.value)}
              />
            </label>
          ) : null}

          <div className="ibf-analysis-tools__controls">
            {["orf", "features", "search", "similarity"].includes(
              active.mode,
            ) ? (
              <Checkbox
                checked={circular}
                label={langFormat("analysisTools.circular")}
                onChange={(e) =>
                  setCircular(
                    e.currentTarget instanceof HTMLInputElement &&
                      e.currentTarget.checked,
                  )
                }
              />
            ) : null}
            {active.mode === "search" ? (
              <label>
                <span>{langFormat("analysisTools.query")}</span>
                <input
                  value={motif}
                  onChange={(e) => setMotif(e.currentTarget.value)}
                />
              </label>
            ) : null}
            {active.mode === "codon" ? (
              <label>
                <span>{langFormat("analysisTools.frame")}</span>
                <select
                  value={effectiveFrame}
                  disabled={inputScope === "feature"}
                  title={
                    inputScope === "feature"
                      ? langFormat("toolContext.featureFrameInherited")
                      : undefined
                  }
                  onChange={(e) => setFrame(Number(e.currentTarget.value))}
                >
                  <option value={0}>0</option>
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                </select>
              </label>
            ) : null}
            {active.mode === "orf" ? (
              <label>
                <span>{langFormat("analysisTools.minAa")}</span>
                <input
                  min={1}
                  type="number"
                  value={minAa}
                  onChange={(e) => setMinAa(Number(e.currentTarget.value) || 1)}
                />
              </label>
            ) : null}
            {["gc", "complexity"].includes(active.mode) ? (
              <label>
                <span>{langFormat("analysisTools.window")}</span>
                <input
                  min={1}
                  type="number"
                  value={windowSize}
                  onChange={(e) =>
                    setWindowSize(
                      Math.max(1, Number(e.currentTarget.value) || 1),
                    )
                  }
                />
              </label>
            ) : null}
          </div>

          <div className="ibf-analysis-tools__result">
            <AnalysisResult
              mode={active.mode}
              sequence={displayedSequence}
              motif={motif}
              circular={circular}
              frame={effectiveFrame}
              featureContext={
                inputScope === "feature" ? inputContext?.feature : null
              }
              libraryText={libraryText}
              minAa={minAa}
              motifDefinitions={motifDefinitions}
              windowSize={windowSize}
            />
            <details
              className="ibf-analysis-tools__result-basis"
              data-result-input-scope={resultProvenance.inputScope}
              data-result-tool-id={resultProvenance.toolId}
            >
              <summary>{langFormat("analysisTools.resultBasis")}</summary>
              <dl>
                <dt>{langFormat("sidepanel.results.detail.input")}</dt>
                <dd>
                  {langFormat(
                    `toolContext.scope.${resultProvenance.inputScope}`,
                  )}
                  {` · ${resultProvenance.inputLength.toLocaleString()} bp`}
                </dd>
                <dt>{langFormat("sidepanel.results.detail.source")}</dt>
                <dd>
                  {resultProvenance.documentName ??
                    langFormat("toolContext.scope.manual")}
                  {resultProvenance.documentVersion !== undefined
                    ? ` · v${resultProvenance.documentVersion}`
                    : ""}
                </dd>
                {resultProvenance.feature ? (
                  <>
                    <dt>{langFormat("sidepanel.results.detail.feature")}</dt>
                    <dd>
                      {resultProvenance.feature.name ??
                        resultProvenance.feature.id ??
                        "—"}
                      {resultProvenance.feature.type
                        ? ` · ${resultProvenance.feature.type}`
                        : ""}
                    </dd>
                  </>
                ) : null}
                {resultProvenance.inputRange ? (
                  <>
                    <dt>{langFormat("sidepanel.results.detail.inputRange")}</dt>
                    <dd>
                      {resultProvenance.inputRange.start + 1}–
                      {resultProvenance.inputRange.end + 1}
                      {resultProvenance.inputRange.start >
                      resultProvenance.inputRange.end
                        ? " ↻"
                        : ""}
                    </dd>
                  </>
                ) : null}
                {resultProvenance.strand ? (
                  <>
                    <dt>{langFormat("sidepanel.results.detail.coding")}</dt>
                    <dd>
                      {resultProvenance.strand === -1 ? "−" : "+"}
                      {resultProvenance.frame !== null
                        ? ` / ${resultProvenance.strand === -1 ? "−" : "+"}${(resultProvenance.frame ?? 0) + 1}`
                        : ""}
                    </dd>
                  </>
                ) : null}
                {Object.entries(resultProvenance.parameters).map(
                  ([key, value]) => (
                    <div className="ibf-analysis-tools__basis-param" key={key}>
                      <dt>{langFormat(`analysisTools.param.${key}`)}</dt>
                      <dd>
                        {key === "circular" && typeof value === "boolean"
                          ? langFormat(
                              value
                                ? "library.topo.circular"
                                : "library.topo.linear",
                            )
                          : String(value)}
                      </dd>
                    </div>
                  ),
                )}
                <dt>{langFormat("sidepanel.results.detail.time")}</dt>
                <dd>{new Date(resultProvenance.createdAt).toLocaleString()}</dd>
              </dl>
            </details>
          </div>
        </div>
      </div>
    </ToolSurface>
  );
};

export default AnalysisToolsDialog;
