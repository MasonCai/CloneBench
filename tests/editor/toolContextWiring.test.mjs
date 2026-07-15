// UI contract tests for current-map tool context propagation.
//
// Fixture source/license: project-authored source wiring (CC0; no biological
// sequence data). These assertions protect topology and current-map context
// from silently regressing while the OVE adapter remains React-based.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("editor passes current topology into map-aware tool surfaces", async () => {
  const source = await read("../../src/pages/Editor/index.tsx");
  const matches =
    source.match(/initialCircular=\{editorSummary\.circular\}/g) ?? [];
  assert.ok(matches.length >= 6);
  assert.match(source, /initialName=\{editorSummary\.name\}/);
});

test("primer tools inherit current map topology on open", async () => {
  const source = await read("../../src/pages/Editor/PrimerToolsDialog.tsx");
  assert.match(source, /typeof initialCircular !== "boolean"/);
  assert.match(source, /setCircular\(initialCircular\)/);
});

test("clone planning uses current vector context and topology", async () => {
  const source = await read("../../src/pages/Editor/CloneToolsDialog.tsx");
  assert.match(source, /setPlanStrategy\("restriction"\)/);
  assert.equal(
    (
      source.match(
        /vector: \{ sequence: vector, circular: vectorCircular \}/g,
      ) ?? []
    ).length,
    2,
  );
  assert.match(source, /cloneTools\.currentMapHint/);
  assert.match(source, /initialDocumentVersion/);
  assert.match(source, /<SourceIdentity/);
  assert.match(source, /buildConstructionHistory/);
  assert.match(source, /cloneTools\.unverifiedUnavailable/);
});

test("launching another editor tool closes previous modal surfaces", async () => {
  const source = await read("../../src/pages/Editor/index.tsx");
  assert.match(source, /const closeToolDialogs = useCallback/);
  for (const setter of [
    "setAnalysisToolsOpen",
    "setEnzymeToolsOpen",
    "setCloneOpen",
    "setCalculatorsOpen",
    "setPrimerToolsOpen",
    "setFormatToolsOpen",
    "setCompareToolsOpen",
  ]) {
    assert.match(source, new RegExp(`${setter}\\(false\\)`), setter);
  }
  assert.match(
    source,
    /setToolsOpen\(false\);[\s\S]{0,300}closeToolDialogs\(\);/,
  );
});

test("current-map tools render in the persistent side workspace", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  const sidePanel = await read("../../src/pages/Editor/SidePanel.tsx");
  for (const surface of [
    "analysis",
    "clone",
    "compare",
    "enzymes",
    "primers",
  ]) {
    assert.match(editor, new RegExp(`target\\.surface === "${surface}"`));
  }
  assert.match(editor, /setDockedTool\(tool\)/);
  assert.match(editor, /presentation="dock"/);
  assert.match(sidePanel, /is-tool-workspace/);
  assert.match(sidePanel, /toolWorkspace/);
});

test("tool results publish persistent map tracks and clone products preserve junctions", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  const primers = await read("../../src/pages/Editor/PrimerToolsDialog.tsx");
  const clone = await read("../../src/pages/Editor/CloneToolsDialog.tsx");
  const construction = await read(
    "../../src/pages/Editor/ConstructionHistoryPanel.tsx",
  );
  const oveEditor = await read("../../src/view/Editor/index.jsx");
  const sidePanel = await read("../../src/pages/Editor/SidePanel.tsx");
  assert.match(editor, /additionalSelectionLayers=\{visibleToolResultLayers\}/);
  assert.match(editor, /upsertToolResultTrack\(current, track\)/);
  assert.match(oveEditor, /"additionalSelectionLayers"/);
  assert.match(sidePanel, /ResultTrackTray/);
  assert.match(primers, /primerTools\.previewOnMap/);
  assert.match(primers, /onPreviewRange\(start, inclusiveEnd, \{/);
  assert.match(primers, /toolId: active\.id/);
  assert.match(primers, /inputRange: provenanceRange/);
  assert.match(primers, /inputScope,/);
  assert.match(primers, /disabled=\{!resultMapLinked\}/);
  assert.match(clone, /cloneTools\.openProductMap/);
  assert.match(clone, /junctions: product\.junctions/);
  assert.match(editor, /junctionResultTracks\(\{/);
  assert.match(editor, /clonebenchConstruction: product\.constructionHistory/);
  assert.match(editor, /primers: product\.primers \?\? \[\]/);
  assert.match(editor, /<ConstructionHistoryPanel/);
  assert.match(construction, /editor\.construction\.title/);
  assert.match(construction, /construction\.junctions\.map/);
  assert.match(construction, /construction\.steps\.map/);
});

test("digest and virtual-gel tools publish current-map fragment tracks", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  const enzymes = await read("../../src/pages/Editor/EnzymeToolsDialog.tsx");
  const digest = await read("../../src/pages/Editor/DigestDialog.tsx");
  assert.match(editor, /onPublishResult=\{previewToolRange\}/);
  assert.match(enzymes, /digestFragmentSelectionRange/);
  assert.match(enzymes, /showDigestFragmentsOnMap/);
  assert.match(enzymes, /setManualFragments\(""\)/);
  assert.match(digest, /kind: "digest"/);
});

test("sequencing verification publishes coverage and variant evidence on the current map", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  const panel = await read("../../src/pages/Editor/VerifyPanel.tsx");
  const adapter = await read(
    "../../src/features/sequencing/sequencingToMapTracks.js",
  );
  assert.match(editor, /sequencingToMapTracks\(result, run\)/);
  assert.match(editor, /track\.group !== "sequencing"/);
  assert.match(adapter, /kind: "coverage"/);
  assert.match(adapter, /kind: "variant"/);
  assert.match(adapter, /omittedVariantCount/);
  assert.match(panel, /verify\.panel\.collapse/);
  assert.match(panel, /is-collapsed/);
  assert.match(panel, /verify\.panel\.chromatogram\.count/);
  const alignmentAdapter = await read(
    "../../src/features/sequencing/sequencingToAlignmentTracks.js",
  );
  const verifyTab = await read("../../src/pages/Editor/VerifyTab.tsx");
  assert.match(alignmentAdapter, /chromatogramForDisplay/);
  assert.match(alignmentAdapter, /alignmentAnnotationVisibility/);
  assert.match(verifyTab, /syntheticChromatogram/);
  assert.match(verifyTab, /example-synthetic-variant/);
});

test("compare results publish source-bound variant and feature tracks", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  const compare = await read("../../src/pages/Editor/CompareToolsDialog.tsx");
  assert.match(editor, /initialReferenceSequence=\{readCurrentSequence\(\)\}/);
  assert.match(editor, /initialReferenceFeatures=\{readCurrentFeatures\(\)\}/);
  assert.match(editor, /Object\.values\(features as Record<string, unknown>\)/);
  assert.match(compare, /compareTools\.currentMapReference/);
  assert.match(compare, /comparisonVariantRange/);
  assert.match(compare, /comparisonFeatureRange/);
  assert.match(compare, /referenceMapLinked/);
  assert.match(compare, /disabled=\{!mapLinked\}/);
  assert.match(compare, /sourceSequence,/);
  assert.match(compare, /toolId="compare\.sequence-diff"/);
  assert.match(compare, /toolId="compare\.feature-diff"/);
  assert.match(compare, /toolId="compare\.map-diff-report"/);
});

test("document navigation clears verification evidence and remounts the side context", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  assert.match(editor, /setVerifyArtifact\(null\)/);
  assert.match(editor, /removeVerificationAlignment\(\)/);
  assert.match(editor, /onClearSelection\(\)/);
  assert.match(editor, /<SidePanel\s+key=\{documentTabId\}/);
  assert.match(editor, /activeDocumentIdRef\.current !== id/);
  assert.match(
    editor,
    /sourceContext\.sequenceLength !== result\.evidence\.referenceLength/,
  );
});

test("document result workspaces are restored per id without persistent storage", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  const cache = await read(
    "../../src/features/tools/documentResultWorkspaceCache.js",
  );
  assert.match(editor, /createDocumentResultWorkspaceCache/);
  assert.match(editor, /documentResultWorkspaceCache\.load\(\s*id,?\s*\)/);
  assert.match(editor, /restoredWorkspace\?\.verifyArtifact \?\? null/);
  assert.match(editor, /restoredWorkspace\?\.toolResultTracks \?\? \[\]/);
  assert.match(editor, /toolResultTracks: toolResultTracksRef\.current/);
  assert.match(editor, /verifyArtifact: verifyArtifactRef\.current/);
  assert.doesNotMatch(cache, /window\.(?:localStorage|sessionStorage)/);
  assert.match(cache, /maxEntries = 8/);
});

test("verification and result tracks are checksum-bound before publication and rendering", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  const verifyTab = await read("../../src/pages/Editor/VerifyTab.tsx");
  const verifyPanel = await read("../../src/pages/Editor/VerifyPanel.tsx");
  const sidePanel = await read("../../src/pages/Editor/SidePanel.tsx");
  for (const token of [
    "createDocumentContext",
    "assessArtifactContext",
    "sourceContext",
    "documentContext",
    'track.contextStatus === "current"',
  ]) {
    assert.match(
      editor,
      new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    );
  }
  assert.match(editor, /context: sourceContext/);
  assert.match(editor, /contextStatus=\{verifyContextStatus\}/);
  assert.match(
    verifyTab,
    /source: \{[\s\S]*inputFiles: VerificationInputFile\[\][\s\S]*sequence: string/,
  );
  assert.match(verifyTab, /contextKey/);
  assert.match(verifyTab, /currentResult/);
  assert.match(verifyTab, /displayedResult/);
  assert.match(verifyPanel, /contextIsCurrent/);
  assert.match(verifyPanel, /ibf-verify-panel__context-blocked/);
  assert.match(
    sidePanel,
    /sidepanel\.results\.status\.\$\{track\.contextStatus\}/,
  );
  assert.match(sidePanel, /currentResult=\{verificationResult\}/);
  assert.match(
    sidePanel,
    /hidden=\{showingToolWorkspace \|\| tab !== "verify"\}/,
  );
  assert.match(
    editor,
    /verifyContextStatus === "current" \? verifyResult : null/,
  );
});

test("editor routes Tools through the active record and route state owns the workspace", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  const tools = await read("../../src/pages/Tools/index.tsx");
  const rail = await read("../../src/components/SideRail/index.tsx");
  assert.match(editor, /navPaths=\{\{ tools: toolsRouteForEditor\(id\) \}\}/);
  assert.match(tools, /editorRecordIdFromToolsSearch\(location\?\.search\)/);
  assert.match(
    tools,
    /editorToolRoute\(tool\.id, sourceDocumentState\.document\.id\)/,
  );
  assert.doesNotMatch(tools, /sourceRecordId \?\? "example"/);
  assert.match(tools, /<SourceDocumentHeader/);
  assert.match(tools, /sourceDocumentState\.status !== "ready"/);
  assert.match(tools, /history\.push\("\/library"\)/);
  assert.match(
    rail,
    /navPaths\?\.\[item\.id(?: as RailModule)?\] \?\? item\.path/,
  );
  assert.match(
    editor,
    /if \(requestedTab\) \{[\s\S]{0,160}closeToolDialogs\(\);[\s\S]{0,160}setSidePanelTab\(requestedTab\)/,
  );
  assert.match(
    editor,
    /if \(requestedTool\) \{[\s\S]{0,120}setSidePanelTab\("analysis"\)/,
  );
});
