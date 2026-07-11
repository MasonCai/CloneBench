import "./AnalysisDialog.css";

import { Button, Dialog } from "@blueprintjs/core";
import { type ReactNode, useEffect, useState } from "react";

import { langFormat } from "@/lang";

// Blueprint v3's Dialog typings omit `children`; cast as the app does elsewhere.
const DialogBox = Dialog as unknown as (props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon: string;
  className: string;
  children: ReactNode;
}) => JSX.Element;

import { baseComposition } from "../baseComposition.js";
import { normalizeSeq, reverseComplement } from "../codonTable.js";
import { dnaMass } from "../dnaMass.js";
import { cumulativeGcSkew } from "../gcTrack.js";
import { findOrfs } from "../orfFinder.js";
import { nearestNeighborTm } from "../nnTm.js";
import { basicTm } from "../primerTm.js";
import { proteinStats } from "../proteinStats.js";
import {
  formatPositions,
  type Restriction,
  restrictionScan,
} from "../restrictionScan";

const BASES = ["A", "C", "G", "T", "N"] as const;
type Base = (typeof BASES)[number];

// On-demand sequence analysis for the editor. Lives under the OVE "Tools" menu
// (SnapGene-parity placement); the page owns the open state and renders this
// controlled dialog. On each open it reads the LIVE sequence from the OVE store
// (so it always reflects current edits) and computes with the self-contained
// analysis engines. Self-contained — no dependency on the sequencing layer
// (avoids the alignment engine entirely).

type StoreLike = {
  getState: () => {
    VectorEditor?: Record<
      string,
      {
        sequenceData?: { sequence?: string; circular?: boolean };
        selectionLayer?: { start?: number; end?: number };
      }
    >;
  };
};

type Selection = {
  start: number;
  end: number;
  length: number;
  gcPercent: number;
  tm: number | null;
  tmMethod: "nn" | "basic" | null;
  sequence: string;
};

// Cap for showing the raw selected sequence + its reverse complement (primer/
// oligo inspection range); longer selections show stats only.
const SEQ_DISPLAY_MAX = 200;

type OrfRow = {
  start: number;
  end: number;
  strand: number;
  lengthAa: number;
  mw: number;
  pI: number;
  gravy: number;
};

type Composition = {
  total: number;
  counts: Record<Base, number>;
  fractions: Record<Base, number>;
};

type Result = {
  length: number;
  dsDa: number;
  gcPercent: number;
  orfCount: number;
  longest: { lengthAa: number; mw: number } | null;
  orfRows: OrfRow[];
  skew: { end: number; cumulative: number }[];
  composition: Composition;
  selection: Selection | null;
  restriction: Restriction | null;
};

// Selected subsequence from an OVE selectionLayer ({start,end} inclusive,
// -1/-1 when none). On a circular sequence a selection may wrap the origin
// (start > end), in which case it spans the join.
const selectionStats = (
  seq: string,
  circular: boolean,
  sel: { start?: number; end?: number } | undefined,
): Selection | null => {
  const start = sel?.start ?? -1;
  const end = sel?.end ?? -1;
  if (start < 0 || end < 0 || !seq) return null;
  const sub =
    end >= start
      ? seq.slice(start, end + 1)
      : circular
        ? seq.slice(start) + seq.slice(0, end + 1)
        : seq.slice(start, end + 1);
  if (!sub) return null;
  // Prefer the nearest-neighbor Tm (accurate, valid 12–40 nt); fall back to the
  // basic estimate for primer lengths outside the NN window.
  const nn = nearestNeighborTm(sub) as number | null;
  const basic = basicTm(sub);
  const tm = nn ?? basic;
  return {
    start,
    end,
    length: sub.length,
    gcPercent: gcPercent(sub),
    tm,
    tmMethod: tm === null ? null : nn !== null ? "nn" : "basic",
    sequence: normalizeSeq(sub),
  };
};

// Compact mass label: MDa for plasmid-scale, kDa/Da for fragments.
const formatMass = (da: number): string => {
  if (da >= 1e6) return `${(da / 1e6).toFixed(2)} MDa`;
  if (da >= 1e3) return `${(da / 1e3).toFixed(1)} kDa`;
  return `${Math.round(da)} Da`;
};

const gcPercent = (seq: string): number => {
  let gc = 0;
  let n = 0;
  for (const b of seq.toUpperCase()) {
    if (b === "G" || b === "C") {
      gc += 1;
      n += 1;
    } else if (b === "A" || b === "T" || b === "U") {
      n += 1;
    }
  }
  return n ? Math.round((gc / n) * 1000) / 10 : 0;
};

const analyze = (store: StoreLike, editorName: string): Result => {
  const editor = store.getState()?.VectorEditor?.[editorName];
  const sd = editor?.sequenceData;
  const seq = sd?.sequence ?? "";
  const circular = Boolean(sd?.circular);
  const selection = selectionStats(seq, circular, editor?.selectionLayer);
  const restriction = restrictionScan(seq, circular);
  const orfs = findOrfs(seq, { minAminoAcids: 30, circular });
  const longestOrf = orfs.reduce(
    (best, o) => (best && best.lengthAa >= o.lengthAa ? best : o),
    null as (typeof orfs)[number] | null,
  );
  // Every ORF, ordered by position for reading. (Not capped: a capped table
  // under-reported vs. the ORF-count stat — e.g. "13 ORFs" but only 12 rows,
  // silently dropping the smallest boundary ORF. A full-analysis report should
  // list every ORF the count includes.)
  const orfRows: OrfRow[] = [...orfs]
    .map((o) => {
      const ps = proteinStats(o.protein);
      return {
        start: o.start,
        end: o.end,
        strand: o.strand,
        lengthAa: o.lengthAa,
        mw: Math.round(ps.molecularWeight),
        pI: Math.round(ps.isoelectricPoint * 10) / 10,
        gravy: Math.round(ps.gravy * 100) / 100,
      };
    })
    .sort((a, b) => a.start - b.start);

  // ~120-point cumulative GC-skew series for the sparkline.
  const windowSize = Math.max(20, Math.round(seq.length / 120));
  const skew = seq.length >= 60 ? cumulativeGcSkew(seq, { windowSize }) : [];

  return {
    length: seq.length,
    dsDa: dnaMass(seq).dsDa,
    gcPercent: gcPercent(seq),
    orfCount: orfs.length,
    longest: longestOrf
      ? {
          lengthAa: longestOrf.lengthAa,
          mw: Math.round(proteinStats(longestOrf.protein).molecularWeight),
        }
      : null,
    orfRows,
    skew,
    composition: baseComposition(seq) as Composition,
    selection,
    restriction,
  };
};

// Cumulative GC-skew sparkline: an SVG polyline scaled to the dialog width with
// a zero baseline. The curve's min/max indicate the replication origin/terminus.
const SkewSparkline = ({
  points,
  length,
}: {
  points: { end: number; cumulative: number }[];
  length: number;
}) => {
  if (points.length < 2 || !length) return null;
  const W = 460;
  const H = 70;
  const pad = 4;
  const ys = points.map((p) => p.cumulative);
  const min = Math.min(0, ...ys);
  const max = Math.max(0, ...ys);
  const span = max - min || 1;
  const x = (end: number) => (end / length) * (W - 2 * pad) + pad;
  const y = (v: number) => H - pad - ((v - min) / span) * (H - 2 * pad);
  const path = points
    .map((p) => `${x(p.end).toFixed(1)},${y(p.cumulative).toFixed(1)}`)
    .join(" ");
  const zeroY = y(0).toFixed(1);
  // Area polygon: the curve, then back along the zero baseline to close it.
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return null;
  const area = `${path} ${x(last.end).toFixed(1)},${zeroY} ${x(first.end).toFixed(1)},${zeroY}`;
  return (
    <svg
      className="ibf-analysis__spark"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
    >
      <defs>
        <linearGradient id="ibf-spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0%"
            stopColor="var(--ibf-accent, #4f46e5)"
            stopOpacity="0.22"
          />
          <stop
            offset="100%"
            stopColor="var(--ibf-accent, #4f46e5)"
            stopOpacity="0"
          />
        </linearGradient>
      </defs>
      <polygon points={area} className="ibf-analysis__spark-area" />
      <line
        x1={pad}
        x2={W - pad}
        y1={zeroY}
        y2={zeroY}
        className="ibf-analysis__spark-zero"
      />
      <polyline points={path} className="ibf-analysis__spark-line" />
    </svg>
  );
};

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="ibf-analysis__stat">
    <span className="ibf-analysis__stat-label">{label}</span>
    <span className="ibf-analysis__stat-value">{value}</span>
  </div>
);

// A monospace sequence row (5'->3') with a copy-to-clipboard button — turns the
// Selection panel into a lightweight primer/oligo inspector.
const SeqRow = ({ label, seq }: { label: string; seq: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(seq).then(
      () => setCopied(true),
      () => setCopied(false),
    );
    window.setTimeout(() => setCopied(false), 1200);
  };
  return (
    <div className="ibf-analysis__seqrow">
      <div className="ibf-analysis__seqhead">
        <span className="ibf-analysis__seqlabel">{label}</span>
        <Button
          minimal
          small
          icon={copied ? "tick" : "duplicate"}
          onClick={copy}
        >
          {langFormat(copied ? "analysis.copied" : "analysis.copy")}
        </Button>
      </div>
      <code className="ibf-analysis__seq">{seq}</code>
    </div>
  );
};

// Base composition: a single horizontal stacked bar (A/C/G/T, plus N when
// present) over a legend of base / percentage / count. Colors come from CSS
// per-base classes so they theme consistently.
const CompositionBar = ({ composition }: { composition: Composition }) => {
  if (!composition.total) return null;
  const shown = BASES.filter((b) => composition.counts[b] > 0);
  const pct = (b: Base) => composition.fractions[b] * 100;
  return (
    <>
      <div className="ibf-analysis__compbar">
        {shown.map((b) => (
          <span
            key={b}
            className={`ibf-analysis__compseg ibf-analysis__compseg--${b}`}
            style={{ width: `${pct(b)}%` }}
          />
        ))}
      </div>
      <div className="ibf-analysis__complegend">
        {shown.map((b) => (
          <span key={b} className="ibf-analysis__complegitem">
            <span
              className={`ibf-analysis__compdot ibf-analysis__compseg--${b}`}
            />
            <span className="ibf-analysis__compbase">{b}</span>
            <span className="ibf-analysis__comppct">{pct(b).toFixed(1)}%</span>
            <span className="ibf-analysis__compcount">
              {composition.counts[b]}
            </span>
          </span>
        ))}
      </div>
    </>
  );
};

// Plain-text report of the whole analysis (bilingual labels via langFormat) for
// pasting into a lab notebook / paper. Reuses the already-computed Result.
const buildReport = (r: Result): string => {
  const t = langFormat;
  const lines: string[] = [t("analysis.title"), ""];
  lines.push(`${t("analysis.length")}: ${r.length} bp`);
  lines.push(`${t("analysis.mw")}: ${formatMass(r.dsDa)}`);
  lines.push(`${t("analysis.gc")}: ${r.gcPercent}%`);
  lines.push(`${t("analysis.orfs")}: ${r.orfCount}`);
  if (r.longest) {
    lines.push(
      `${t("analysis.longestOrf")}: ${t("analysis.longestOrf.value", {
        aa: r.longest.lengthAa,
        mw: r.longest.mw,
      })}`,
    );
  }
  if (r.composition.total > 0) {
    lines.push("", `${t("analysis.composition")}:`);
    for (const b of BASES) {
      if (r.composition.counts[b] > 0) {
        lines.push(
          `  ${b}  ${r.composition.counts[b]}  ${(r.composition.fractions[b] * 100).toFixed(1)}%`,
        );
      }
    }
  }
  if (r.selection) {
    const s = r.selection;
    lines.push("", `${t("analysis.selection")} [${s.start + 1}-${s.end + 1}]:`);
    lines.push(`  ${t("analysis.length")}: ${s.length} bp`);
    lines.push(`  ${t("analysis.gc")}: ${s.gcPercent}%`);
    if (s.tm !== null)
      lines.push(
        `  ${t(s.tmMethod === "nn" ? "analysis.tmNn" : "analysis.tm")}: ${s.tm} °C`,
      );
    if (s.length <= SEQ_DISPLAY_MAX) {
      lines.push(`  ${t("analysis.selection.sequence")}: ${s.sequence}`);
      lines.push(
        `  ${t("analysis.selection.revcomp")}: ${reverseComplement(s.sequence)}`,
      );
    }
  }
  if (r.restriction && r.restriction.cutterCount > 0) {
    lines.push(
      "",
      `${t("analysis.restriction")} (${t("analysis.restriction.summary", {
        cutters: r.restriction.cutterCount,
        unique: r.restriction.uniqueCount,
        none: r.restriction.nonCutterCount,
      })}):`,
    );
    for (const e of r.restriction.cutters) {
      lines.push(`  ${e.name}\t${e.cutCount}\t${formatPositions(e.positions)}`);
    }
  }
  if (r.orfRows.length > 0) {
    lines.push("", `${t("analysis.orfTable")}:`);
    const cols = [
      t("analysis.col.position"),
      t("analysis.col.strand"),
      t("analysis.col.aa"),
      t("analysis.col.mw"),
      t("analysis.col.pi"),
      t("analysis.col.gravy"),
    ];
    lines.push(`  ${cols.join("\t")}`);
    for (const o of r.orfRows) {
      const cells = [
        `${o.start + 1}-${o.end}`,
        o.strand === -1 ? "-" : "+",
        o.lengthAa,
        o.mw,
        o.pI,
        o.gravy,
      ];
      lines.push(`  ${cells.join("\t")}`);
    }
  }
  return lines.join("\n");
};

const AnalysisDialog = ({
  store,
  editorName,
  isOpen,
  onClose,
}: {
  store: StoreLike;
  editorName: string;
  isOpen: boolean;
  onClose: () => void;
}) => {
  const [result, setResult] = useState<Result | null>(null);
  const [reportCopied, setReportCopied] = useState(false);

  // Recompute from the live store every time the dialog opens.
  useEffect(() => {
    if (isOpen) setResult(analyze(store, editorName));
  }, [isOpen, store, editorName]);

  const copyReport = () => {
    if (!result) return;
    void navigator.clipboard?.writeText(buildReport(result)).then(
      () => setReportCopied(true),
      () => setReportCopied(false),
    );
    window.setTimeout(() => setReportCopied(false), 1400);
  };

  return (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("analysis.title")}
      icon="calculator"
      className="ibf-analysis"
    >
      <div className="ibf-analysis__body">
        {result && (
          <>
            <div className="ibf-analysis__toolbar">
              <Button
                minimal
                small
                icon={reportCopied ? "tick" : "clipboard"}
                onClick={copyReport}
              >
                {langFormat(
                  reportCopied ? "analysis.copied" : "analysis.copyReport",
                )}
              </Button>
            </div>
            {result.selection && (
              <div className="ibf-analysis__selection">
                <div className="ibf-analysis__orfs-title">
                  {langFormat("analysis.selection")}
                </div>
                <div className="ibf-analysis__stats">
                  <Stat
                    label={langFormat("analysis.selection.region")}
                    value={`${result.selection.start + 1}–${result.selection.end + 1}`}
                  />
                  <Stat
                    label={langFormat("analysis.length")}
                    value={`${result.selection.length} bp`}
                  />
                  <Stat
                    label={langFormat("analysis.gc")}
                    value={`${result.selection.gcPercent}%`}
                  />
                  {result.selection.tm !== null && (
                    <Stat
                      label={langFormat(
                        result.selection.tmMethod === "nn"
                          ? "analysis.tmNn"
                          : "analysis.tm",
                      )}
                      value={`${result.selection.tm} °C`}
                    />
                  )}
                </div>
                {result.selection.length <= SEQ_DISPLAY_MAX && (
                  <>
                    <SeqRow
                      label={langFormat("analysis.selection.sequence")}
                      seq={result.selection.sequence}
                    />
                    <SeqRow
                      label={langFormat("analysis.selection.revcomp")}
                      seq={reverseComplement(result.selection.sequence)}
                    />
                  </>
                )}
              </div>
            )}
            <div className="ibf-analysis__stats">
              <Stat
                label={langFormat("analysis.length")}
                value={`${result.length} bp`}
              />
              <Stat
                label={langFormat("analysis.mw")}
                value={formatMass(result.dsDa)}
              />
              <Stat
                label={langFormat("analysis.gc")}
                value={`${result.gcPercent}%`}
              />
              <Stat
                label={langFormat("analysis.orfs")}
                value={String(result.orfCount)}
              />
              {result.longest && (
                <Stat
                  label={langFormat("analysis.longestOrf")}
                  value={langFormat("analysis.longestOrf.value", {
                    aa: result.longest.lengthAa,
                    mw: result.longest.mw,
                  })}
                />
              )}
            </div>
            {result.composition.total > 0 && (
              <div className="ibf-analysis__comp">
                <div className="ibf-analysis__orfs-title">
                  {langFormat("analysis.composition")}
                </div>
                <CompositionBar composition={result.composition} />
              </div>
            )}
            {result.skew.length >= 2 && (
              <div className="ibf-analysis__skew">
                <div className="ibf-analysis__orfs-title">
                  {langFormat("analysis.gcSkew")}
                </div>
                <SkewSparkline points={result.skew} length={result.length} />
              </div>
            )}
            {result.restriction && result.restriction.cutterCount > 0 && (
              <div className="ibf-analysis__orfs">
                <div className="ibf-analysis__orfs-title">
                  {langFormat("analysis.restriction")}
                </div>
                <div className="ibf-analysis__restsummary">
                  {langFormat("analysis.restriction.summary", {
                    cutters: result.restriction.cutterCount,
                    unique: result.restriction.uniqueCount,
                    none: result.restriction.nonCutterCount,
                  })}
                </div>
                <table className="ibf-analysis__table">
                  <thead>
                    <tr>
                      <th>{langFormat("analysis.col.enzyme")}</th>
                      <th>{langFormat("analysis.col.cuts")}</th>
                      <th>{langFormat("analysis.col.positions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.restriction.cutters.map((e) => (
                      <tr
                        key={e.name}
                        className={
                          e.cutCount === 1
                            ? "ibf-analysis__rest-unique"
                            : undefined
                        }
                      >
                        <td className="ibf-analysis__mono">{e.name}</td>
                        <td className="ibf-analysis__mono">{e.cutCount}</td>
                        <td className="ibf-analysis__mono">
                          {formatPositions(e.positions)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {result.orfRows.length > 0 && (
              <div className="ibf-analysis__orfs">
                <div className="ibf-analysis__orfs-title">
                  {langFormat("analysis.orfTable")}
                </div>
                <table className="ibf-analysis__table">
                  <thead>
                    <tr>
                      <th>{langFormat("analysis.col.position")}</th>
                      <th>{langFormat("analysis.col.strand")}</th>
                      <th>{langFormat("analysis.col.aa")}</th>
                      <th>{langFormat("analysis.col.mw")}</th>
                      <th>{langFormat("analysis.col.pi")}</th>
                      <th>{langFormat("analysis.col.gravy")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.orfRows.map((o) => (
                      <tr key={`${o.strand}-${o.start}-${o.end}`}>
                        <td className="ibf-analysis__mono">
                          {o.start + 1}–{o.end}
                        </td>
                        <td>{o.strand === -1 ? "−" : "+"}</td>
                        <td className="ibf-analysis__mono">{o.lengthAa}</td>
                        <td className="ibf-analysis__mono">{o.mw}</td>
                        <td className="ibf-analysis__mono">{o.pI}</td>
                        <td className="ibf-analysis__mono">{o.gravy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </DialogBox>
  );
};

export default AnalysisDialog;
