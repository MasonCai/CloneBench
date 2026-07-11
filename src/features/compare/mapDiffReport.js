// Deterministic plasmid-map diff report for Tools > Compare.
//
// Interface contract for UI/command callers:
//   mapDiffReport({
//     reference: string | { name?:string, sequence:string, features?:object[] },
//     query: string | { name?:string, sequence:string, features?:object[] },
//     circular?: boolean,
//     maxCells?: number
//   }) -> {
//     ok: boolean,
//     toolId: "map-diff-report",
//     summary: {
//       referenceName, queryName, circular,
//       referenceLength, queryLength,
//       editDistance, variantCount,
//       snvCount, insertionCount, deletionCount,
//       queryRotation,
//       featureUnchangedCount, featureChangedCount,
//       featureAddedCount, featureRemovedCount,
//       warningCount
//     },
//     sequence: ReturnType<typeof sequenceDiff> | null,
//     features: ReturnType<typeof featureDiff> | null,
//     report: {
//       title:string,
//       sections:{ title:string, rows:{ label:string, value:string }[] }[],
//       text:string
//     } | null,
//     warnings:string[],
//     reason?: string
//   }
//
// Conventions:
// - This module does not implement a new alignment or annotation algorithm. It
//   composes the golden-tested `sequenceDiff` and `featureDiff` engines into a
//   review-ready, deterministic report shape for the UI.
// - Sequence coordinates in variant rows are those produced by sequenceDiff:
//   0-based reference coordinates; insertions occur before `pos`.
// - Feature coordinates follow featureDiff: 0-based half-open intervals, with
//   origin-crossing features allowed only when circular=true.
// - The text report is intentionally plain text so it can be copied into lab
//   notes without leaking raw sequence by default.

import { featureDiff } from "./featureDiff.js";
import { sequenceDiff } from "./sequenceDiff.js";

const TOOL_ID = "map-diff-report";

const asRecord = (value, fallbackName) => {
  if (typeof value === "string") {
    return { name: fallbackName, sequence: value, features: [] };
  }
  if (!value || typeof value !== "object") {
    return { reason: `${fallbackName} must be a sequence string or record` };
  }
  return {
    name: value.name == null ? fallbackName : String(value.name),
    sequence: value.sequence == null ? "" : String(value.sequence),
    features: Array.isArray(value.features) ? value.features : [],
  };
};

const fmtNumber = (value) =>
  Number.isFinite(value)
    ? String(value)
    : value == null
      ? "n/a"
      : String(value);

const variantLabel = (variant) => {
  if (variant.type === "snv") {
    return `SNV @ ${variant.pos}: ${variant.ref}>${variant.alt}`;
  }
  if (variant.type === "insertion") {
    return `Insertion before ${variant.pos}: +${variant.alt}`;
  }
  return `Deletion @ ${variant.pos}: -${variant.ref}`;
};

const featureChangeLabel = (change) =>
  `${change.before.name || "(unnamed)"} ${change.before.type || "(untyped)"}: ${change.changes
    .map(
      (item) =>
        `${item.field} ${fmtNumber(item.before)} -> ${fmtNumber(item.after)}`,
    )
    .join("; ")}`;

const featureLabel = (feature) =>
  `${feature.name || "(unnamed)"} ${feature.type || "(untyped)"} ${feature.start}-${feature.end}`;

// Cap a detail group but keep truncation visible: matches the variants block's
// "Additional …" overflow row so the summary count and the listed rows never
// silently disagree.
const cappedRows = (items, limit, prefix, overflowLabel, toValue) => {
  const rows = items.slice(0, limit).map((item, index) => ({
    label: `${prefix} ${index + 1}`,
    value: toValue(item, index),
  }));
  if (items.length > rows.length) {
    rows.push({
      label: overflowLabel,
      value: fmtNumber(items.length - rows.length),
    });
  }
  return rows;
};

const rowsToText = (rows) =>
  rows.map((row) => `  ${row.label}: ${row.value}`).join("\n");

const buildReport = (reference, query, circular, seq, features, warnings) => {
  const title = `Map diff: ${reference.name} vs ${query.name}`;
  const sequenceRows = [
    {
      label: "Reference length",
      value: fmtNumber(seq.summary.referenceLength),
    },
    { label: "Query length", value: fmtNumber(seq.summary.queryLength) },
    { label: "Edit distance", value: fmtNumber(seq.summary.editDistance) },
    { label: "SNVs", value: fmtNumber(seq.summary.snvCount) },
    { label: "Insertions", value: fmtNumber(seq.summary.insertionCount) },
    { label: "Deletions", value: fmtNumber(seq.summary.deletionCount) },
  ];
  if (circular) {
    sequenceRows.push({
      label: "Circular query rotation",
      value: fmtNumber(seq.summary.queryRotation),
    });
  }

  const variantRows = seq.variants.slice(0, 20).map((variant, index) => ({
    label: `Variant ${index + 1}`,
    value: variantLabel(variant),
  }));
  if (seq.variants.length > variantRows.length) {
    variantRows.push({
      label: "Additional variants",
      value: fmtNumber(seq.variants.length - variantRows.length),
    });
  }
  if (variantRows.length === 0) {
    variantRows.push({ label: "Variants", value: "none" });
  }

  const featureRows = [
    {
      label: "Unchanged features",
      value: fmtNumber(features.summary.unchangedCount),
    },
    {
      label: "Changed features",
      value: fmtNumber(features.summary.changedCount),
    },
    { label: "Added features", value: fmtNumber(features.summary.addedCount) },
    {
      label: "Removed features",
      value: fmtNumber(features.summary.removedCount),
    },
  ];

  const featureDetailRows = [
    ...cappedRows(
      features.changed,
      12,
      "Changed",
      "Additional changed features",
      featureChangeLabel,
    ),
    ...cappedRows(
      features.added,
      8,
      "Added",
      "Additional added features",
      featureLabel,
    ),
    ...cappedRows(
      features.removed,
      8,
      "Removed",
      "Additional removed features",
      featureLabel,
    ),
  ];
  if (featureDetailRows.length === 0) {
    featureDetailRows.push({ label: "Feature changes", value: "none" });
  }

  const warningRows =
    warnings.length === 0
      ? [{ label: "Warnings", value: "none" }]
      : warnings.map((warning, index) => ({
          label: `Warning ${index + 1}`,
          value: warning,
        }));

  const sections = [
    { title: "Sequence", rows: sequenceRows },
    { title: "Variants", rows: variantRows },
    { title: "Features", rows: featureRows },
    { title: "Feature details", rows: featureDetailRows },
    { title: "Warnings", rows: warningRows },
  ];

  return {
    title,
    sections,
    text: [
      title,
      ...sections.map(
        (section) => `\n${section.title}\n${rowsToText(section.rows)}`,
      ),
    ].join("\n"),
  };
};

export const mapDiffReport = ({
  reference,
  query,
  circular = false,
  maxCells,
} = {}) => {
  const ref = asRecord(reference, "reference");
  if (ref.reason) {
    return {
      ok: false,
      toolId: TOOL_ID,
      summary: null,
      sequence: null,
      features: null,
      report: null,
      warnings: [],
      reason: ref.reason,
    };
  }
  const qry = asRecord(query, "query");
  if (qry.reason) {
    return {
      ok: false,
      toolId: TOOL_ID,
      summary: null,
      sequence: null,
      features: null,
      report: null,
      warnings: [],
      reason: qry.reason,
    };
  }

  const seq = sequenceDiff(ref.sequence, qry.sequence, { circular, maxCells });
  if (!seq.ok) {
    return {
      ok: false,
      toolId: TOOL_ID,
      summary: null,
      sequence: seq,
      features: null,
      report: null,
      warnings: seq.warnings,
      reason: seq.reason,
    };
  }

  const features = featureDiff(ref.features, qry.features, {
    circular,
    sequenceLength: seq.summary.referenceLength,
  });
  const warnings = [...seq.warnings, ...features.warnings];
  const report = buildReport(ref, qry, circular, seq, features, warnings);

  return {
    ok: true,
    toolId: TOOL_ID,
    summary: {
      referenceName: ref.name,
      queryName: qry.name,
      circular,
      referenceLength: seq.summary.referenceLength,
      queryLength: seq.summary.queryLength,
      editDistance: seq.summary.editDistance,
      variantCount: seq.variants.length,
      snvCount: seq.summary.snvCount,
      insertionCount: seq.summary.insertionCount,
      deletionCount: seq.summary.deletionCount,
      queryRotation: seq.summary.queryRotation,
      featureUnchangedCount: features.summary.unchangedCount,
      featureChangedCount: features.summary.changedCount,
      featureAddedCount: features.summary.addedCount,
      featureRemovedCount: features.summary.removedCount,
      warningCount: warnings.length,
    },
    sequence: seq,
    features,
    report,
    warnings,
  };
};

export default mapDiffReport;
