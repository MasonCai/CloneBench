// Golden tests for tool-to-editor integration metadata.
//
// Fixture source/license: mappings are project-authored UI adapter metadata
// (CC0/no biological sequence content). Expected values describe which tools
// should open OVE-linked editor panels or editor dialogs.

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  EDITOR_TOOL_IDS,
  EDITOR_TOOL_RESULT_SURFACES,
  editorRecordIdFromToolsSearch,
  editorToolRoute,
  getEditorToolResultSurfaces,
  getEditorToolTarget,
  isEditorTool,
  isOveLinkedEditorTool,
  toolsRouteForEditor,
  validateEditorToolTargets,
} from "../../src/features/tools/editorToolIntegration.js";
import { listTools } from "../../src/features/tools/toolCatalog.js";

test("editor integration targets validate and only point at visible ready tools", () => {
  const result = validateEditorToolTargets();
  assert.equal(result.ok, true, result.errors.join("; "));

  const visibleReadyIds = new Set(
    listTools({ includePlanned: true })
      .filter((tool) => tool.status === "ready")
      .map((tool) => tool.id),
  );
  for (const id of EDITOR_TOOL_IDS) {
    assert.equal(visibleReadyIds.has(id), true, id);
  }
});

test("every editor tool declares a product output destination", () => {
  assert.deepEqual(
    Object.keys(EDITOR_TOOL_RESULT_SURFACES).sort(),
    [...EDITOR_TOOL_IDS].sort(),
  );
  for (const id of EDITOR_TOOL_IDS) {
    assert.ok(getEditorToolResultSurfaces(id).length > 0, id);
  }
  assert.deepEqual(getEditorToolResultSurfaces("missing.tool"), []);
});

test("map-locatable evidence declares Result Tray while native objects use editor layers", () => {
  for (const id of [
    "enzymes.digest-map",
    "enzymes.virtual-gel",
    "primers.design-pcr",
    "primers.simulate-pcr",
    "primers.sequencing-primer-picker",
    "verify.parse-and-verify",
    "compare.sequence-diff",
    "compare.feature-diff",
    "compare.map-diff-report",
  ]) {
    assert.ok(getEditorToolResultSurfaces(id).includes("result_tray"), id);
  }
  assert.deepEqual(getEditorToolResultSurfaces("analyze.gc-track"), [
    "editor_layer",
  ]);
  assert.deepEqual(
    getEditorToolResultSurfaces("analyze.common-feature-annotation"),
    ["editor_annotation"],
  );
  assert.deepEqual(getEditorToolResultSurfaces("calculators.copy-number"), [
    "dock",
  ]);
});

test("OVE-bound tools open editor panels or current-map dialogs", () => {
  assert.deepEqual(getEditorToolTarget("analyze.sequence-stats"), {
    kind: "panel",
    panel: "analysis",
    usesCurrentSequence: true,
  });
  assert.deepEqual(getEditorToolTarget("analyze.orf-finder"), {
    kind: "panel",
    panel: "orfs",
    usesCurrentSequence: true,
  });
  assert.deepEqual(getEditorToolTarget("enzymes.restriction-sites"), {
    kind: "panel",
    panel: "enzymes",
    usesCurrentSequence: true,
  });
  assert.deepEqual(getEditorToolTarget("verify.parse-and-verify"), {
    kind: "panel",
    panel: "verify",
    usesCurrentSequence: true,
  });
  assert.deepEqual(getEditorToolTarget("primers.design-pcr"), {
    kind: "dialog",
    surface: "primers",
    usesCurrentSequence: true,
  });
  assert.deepEqual(getEditorToolTarget("clone.plan"), {
    kind: "dialog",
    surface: "clone",
    usesCurrentSequence: true,
  });
  assert.deepEqual(getEditorToolTarget("enzymes.virtual-gel"), {
    kind: "dialog",
    surface: "enzymes",
    usesCurrentSequence: true,
  });
  assert.deepEqual(getEditorToolTarget("compare.sequence-diff"), {
    kind: "dialog",
    surface: "compare",
    usesCurrentSequence: true,
  });
});

test("routes distinguish side panels from dialog deep links", () => {
  assert.equal(
    editorToolRoute("analyze.orf-finder", "example"),
    "/editor/example?panel=orfs",
  );
  assert.equal(
    editorToolRoute("enzymes.restriction-sites", "demo-pj5"),
    "/editor/demo-pj5?panel=enzymes",
  );
  assert.equal(
    editorToolRoute("primers.design-pcr", "example"),
    "/editor/example?tool=primers.design-pcr",
  );
  assert.equal(
    editorToolRoute("calculators.copy-number", "example"),
    "/editor/example?tool=calculators.copy-number",
  );
  assert.equal(editorToolRoute("analyze.orf-finder"), null);
  assert.equal(editorToolRoute("analyze.orf-finder", "  "), null);
  assert.equal(editorToolRoute("missing.tool"), null);
});

test("tools routes preserve the source editor record", () => {
  assert.equal(
    toolsRouteForEditor("demo-pet28a"),
    "/tools?fromRecordId=demo-pet28a",
  );
  assert.equal(
    toolsRouteForEditor("record / with spaces"),
    "/tools?fromRecordId=record%20%2F%20with%20spaces",
  );
  assert.equal(toolsRouteForEditor("  "), "/tools");
  assert.equal(
    editorRecordIdFromToolsSearch("?fromRecordId=demo-pet28a"),
    "demo-pet28a",
  );
  assert.equal(
    editorRecordIdFromToolsSearch(
      "?workflow=analyze&fromRecordId=record%20%2F%20with%20spaces",
    ),
    "record / with spaces",
  );
  assert.equal(editorRecordIdFromToolsSearch("?workflow=analyze"), null);
});

test("standalone tools remain editor-launchable without being OVE-linked", () => {
  assert.equal(isEditorTool("calculators.copy-number"), true);
  assert.equal(isOveLinkedEditorTool("calculators.copy-number"), false);
  assert.equal(isEditorTool("convert.parse-fasta"), true);
  assert.equal(isOveLinkedEditorTool("convert.parse-fasta"), false);
  assert.equal(isEditorTool("verify.sequencing"), false);
});
