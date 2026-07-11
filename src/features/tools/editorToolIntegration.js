// Editor/OVE integration metadata for catalog tools.
//
// This file is intentionally UI-adapter metadata only: it does not import OVE
// or run biological engines. It tells product surfaces whether a ready tool
// should open an editor side panel, an editor dialog seeded from the current
// map, or a standalone dialog.

const PANEL_KINDS = Object.freeze([
  "analysis",
  "orfs",
  "enzymes",
  "features",
  "primers",
  "verify",
]);
const DIALOG_SURFACES = Object.freeze([
  "analysis",
  "calculators",
  "clone",
  "compare",
  "enzymes",
  "format",
  "primers",
]);

const panel = (id, panelId, { usesCurrentSequence = true } = {}) => [
  id,
  Object.freeze({
    kind: "panel",
    panel: panelId,
    usesCurrentSequence,
  }),
];

const dialog = (id, surface, { usesCurrentSequence = false } = {}) => [
  id,
  Object.freeze({
    kind: "dialog",
    surface,
    usesCurrentSequence,
  }),
];

export const EDITOR_TOOL_TARGETS = Object.freeze({
  ...Object.fromEntries([
    panel("analyze.sequence-stats", "analysis"),
    dialog("analyze.gc-track", "analysis", { usesCurrentSequence: true }),
    panel("analyze.orf-finder", "orfs"),
    dialog("analyze.common-feature-annotation", "analysis", {
      usesCurrentSequence: true,
    }),
    dialog("analyze.translate-frames", "analysis", {
      usesCurrentSequence: true,
    }),
    dialog("analyze.codon-usage", "analysis", { usesCurrentSequence: true }),
    dialog("analyze.sequence-search", "analysis", {
      usesCurrentSequence: true,
    }),
    dialog("analyze.protein-stats", "analysis"),

    panel("enzymes.restriction-sites", "enzymes"),
    dialog("enzymes.digest-map", "enzymes", { usesCurrentSequence: true }),
    dialog("enzymes.compatible-ends", "enzymes"),
    dialog("enzymes.virtual-gel", "enzymes", { usesCurrentSequence: true }),

    dialog("primers.properties", "primers"),
    dialog("primers.batch-qc", "primers"),
    dialog("primers.design-pcr", "primers", { usesCurrentSequence: true }),
    dialog("primers.simulate-pcr", "primers", { usesCurrentSequence: true }),
    dialog("primers.mutagenesis", "primers", { usesCurrentSequence: true }),
    dialog("primers.sequencing-primer-picker", "primers", {
      usesCurrentSequence: true,
    }),

    dialog("clone.plan", "clone", { usesCurrentSequence: true }),
    dialog("clone.restriction", "clone", { usesCurrentSequence: true }),
    dialog("clone.terminal-homology", "clone", { usesCurrentSequence: true }),
    dialog("clone.type-iis", "clone", { usesCurrentSequence: true }),
    dialog("clone.overhang-ta", "clone", { usesCurrentSequence: true }),
    dialog("clone.recombination-assembly", "clone", {
      usesCurrentSequence: true,
    }),
    dialog("clone.mutagenesis-workflow", "clone", {
      usesCurrentSequence: true,
    }),

    panel("verify.parse-and-verify", "verify"),

    dialog("compare.sequence-diff", "compare", { usesCurrentSequence: true }),
    dialog("compare.feature-diff", "compare", { usesCurrentSequence: true }),
    dialog("compare.sequence-set", "compare"),
    dialog("compare.map-diff-report", "compare", {
      usesCurrentSequence: true,
    }),

    dialog("convert.parse-fasta", "format"),
    dialog("convert.write-fasta", "format"),
    dialog("convert.split-fasta", "format"),
    dialog("convert.combine-fasta", "format"),
    dialog("convert.reverse-complement-fasta", "format"),
    dialog("convert.sequence-format-io", "format"),

    dialog("calculators.mass-to-moles", "calculators"),
    dialog("calculators.moles-to-mass", "calculators"),
    dialog("calculators.mass-concentration", "calculators"),
    dialog("calculators.molarity", "calculators"),
    dialog("calculators.dilution", "calculators"),
    dialog("calculators.serial-dilution", "calculators"),
    dialog("calculators.od260-nucleic-acid", "calculators"),
    dialog("calculators.copy-number", "calculators"),
    dialog("calculators.ligation-ratio", "calculators"),
  ]),
});

export const EDITOR_TOOL_IDS = Object.freeze(Object.keys(EDITOR_TOOL_TARGETS));

// Product-level output destinations for every editor-integrated tool. Spatial
// evidence belongs in the Result Tray; durable biological objects become
// editor annotations; live analyses use native layers/navigation; non-spatial
// values stay in the dock. A tool may use more than one destination.
export const EDITOR_TOOL_RESULT_SURFACES = Object.freeze({
  "analyze.sequence-stats": Object.freeze(["dock"]),
  "analyze.gc-track": Object.freeze(["editor_layer"]),
  "analyze.orf-finder": Object.freeze(["editor_navigation"]),
  "analyze.common-feature-annotation": Object.freeze(["editor_annotation"]),
  "analyze.translate-frames": Object.freeze(["editor_layer"]),
  "analyze.codon-usage": Object.freeze(["dock"]),
  "analyze.sequence-search": Object.freeze(["editor_navigation"]),
  "analyze.protein-stats": Object.freeze(["dock"]),
  "enzymes.restriction-sites": Object.freeze(["editor_layer"]),
  "enzymes.digest-map": Object.freeze(["dock", "result_tray", "product_map"]),
  "enzymes.compatible-ends": Object.freeze(["dock"]),
  "enzymes.virtual-gel": Object.freeze(["dock", "result_tray"]),
  "primers.properties": Object.freeze(["dock"]),
  "primers.batch-qc": Object.freeze(["dock"]),
  "primers.design-pcr": Object.freeze([
    "dock",
    "editor_annotation",
    "result_tray",
  ]),
  "primers.simulate-pcr": Object.freeze(["dock", "result_tray"]),
  "primers.mutagenesis": Object.freeze(["dock", "editor_annotation"]),
  "primers.sequencing-primer-picker": Object.freeze([
    "dock",
    "editor_annotation",
    "result_tray",
  ]),
  "clone.plan": Object.freeze(["dock", "product_map", "result_tray"]),
  "clone.restriction": Object.freeze(["dock", "product_map", "result_tray"]),
  "clone.terminal-homology": Object.freeze([
    "dock",
    "product_map",
    "result_tray",
  ]),
  "clone.type-iis": Object.freeze(["dock", "product_map", "result_tray"]),
  "clone.overhang-ta": Object.freeze(["dock", "product_map", "result_tray"]),
  "clone.recombination-assembly": Object.freeze([
    "dock",
    "product_map",
    "result_tray",
  ]),
  "clone.mutagenesis-workflow": Object.freeze([
    "dock",
    "editor_annotation",
    "product_map",
    "result_tray",
  ]),
  "verify.parse-and-verify": Object.freeze([
    "dock",
    "alignment",
    "result_tray",
  ]),
  "compare.sequence-diff": Object.freeze(["dock", "result_tray"]),
  "compare.feature-diff": Object.freeze(["dock", "result_tray"]),
  "compare.sequence-set": Object.freeze(["dock"]),
  "compare.map-diff-report": Object.freeze(["dock", "result_tray"]),
  "convert.parse-fasta": Object.freeze(["file"]),
  "convert.write-fasta": Object.freeze(["file"]),
  "convert.split-fasta": Object.freeze(["file"]),
  "convert.combine-fasta": Object.freeze(["file"]),
  "convert.reverse-complement-fasta": Object.freeze(["file"]),
  "convert.sequence-format-io": Object.freeze(["file"]),
  "calculators.mass-to-moles": Object.freeze(["dock"]),
  "calculators.moles-to-mass": Object.freeze(["dock"]),
  "calculators.mass-concentration": Object.freeze(["dock"]),
  "calculators.molarity": Object.freeze(["dock"]),
  "calculators.dilution": Object.freeze(["dock"]),
  "calculators.serial-dilution": Object.freeze(["dock"]),
  "calculators.od260-nucleic-acid": Object.freeze(["dock"]),
  "calculators.copy-number": Object.freeze(["dock"]),
  "calculators.ligation-ratio": Object.freeze(["dock"]),
});

export const getEditorToolResultSurfaces = (toolOrId) => {
  const id = typeof toolOrId === "string" ? toolOrId : toolOrId?.id;
  return id ? [...(EDITOR_TOOL_RESULT_SURFACES[id] ?? [])] : [];
};

export const getEditorToolTarget = (toolOrId) => {
  const id = typeof toolOrId === "string" ? toolOrId : toolOrId?.id;
  return id ? (EDITOR_TOOL_TARGETS[id] ?? null) : null;
};

export const isEditorTool = (toolOrId) =>
  getEditorToolTarget(toolOrId) !== null;

export const isOveLinkedEditorTool = (toolOrId) => {
  const target = getEditorToolTarget(toolOrId);
  return Boolean(target?.usesCurrentSequence || target?.kind === "panel");
};

const normalizedRecordId = (recordId) => {
  if (typeof recordId !== "string") return null;
  const trimmed = recordId.trim();
  return trimmed || null;
};

export const editorRecordIdFromToolsSearch = (search) => {
  if (typeof search !== "string" || !search) return null;
  return normalizedRecordId(new URLSearchParams(search).get("fromRecordId"));
};

export const toolsRouteForEditor = (recordId) => {
  const id = normalizedRecordId(recordId);
  return id ? `/tools?fromRecordId=${encodeURIComponent(id)}` : "/tools";
};

export const editorToolRoute = (toolOrId, recordId) => {
  const id = typeof toolOrId === "string" ? toolOrId : toolOrId?.id;
  const target = getEditorToolTarget(id);
  const normalizedId = normalizedRecordId(recordId);
  if (!id || !target || !normalizedId) return null;
  const safeRecordId = encodeURIComponent(normalizedId);
  if (target.kind === "panel") {
    return `/editor/${safeRecordId}?panel=${encodeURIComponent(target.panel)}`;
  }
  return `/editor/${safeRecordId}?tool=${encodeURIComponent(id)}`;
};

export const validateEditorToolTargets = (targets = EDITOR_TOOL_TARGETS) => {
  const errors = [];
  for (const [id, target] of Object.entries(targets)) {
    if (!id || typeof id !== "string") {
      errors.push("target id must be a nonempty string");
      continue;
    }
    if (target?.kind === "panel") {
      if (!PANEL_KINDS.includes(target.panel)) {
        errors.push(`${id}: unknown panel ${String(target.panel)}`);
      }
    } else if (target?.kind === "dialog") {
      if (!DIALOG_SURFACES.includes(target.surface)) {
        errors.push(`${id}: unknown dialog surface ${String(target.surface)}`);
      }
    } else {
      errors.push(`${id}: kind must be panel or dialog`);
    }
  }
  return { ok: errors.length === 0, errors };
};
