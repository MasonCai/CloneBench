// T9-B editor tool input-context wiring tests.
//
// Fixture source/license: project-authored UI contract (CC0; no biological
// sequence content). The behavioral coordinate rules live in
// toolInputScope.test.mjs; these checks prevent the UI from bypassing them.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (path) =>
  readFile(new URL(path, import.meta.url), { encoding: "utf8" });

test("analysis tools render the shared input context and scoped sequence", async () => {
  const dialog = await read("../../src/pages/Editor/AnalysisToolsDialog.tsx");
  for (const token of [
    "ToolInputContextHeader",
    "allowedInputScopes",
    "preferredInputScope",
    "selectedFeatureIsCds",
    "inputContext?.feature?.sequence",
    "effectiveFrame",
    "inputContext?.selection?.sequence",
    'readOnly={inputScope !== "manual"}',
    'langFormat("toolContext.selectionRequired")',
  ]) {
    assert.match(
      dialog,
      new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    );
  }
});

test("Editor publishes live document and selection context to analysis tools", async () => {
  const editor = await read("../../src/pages/Editor/index.tsx");
  assert.match(editor, /extractSelectionSequence/);
  assert.match(editor, /extractFeatureSequence/);
  assert.match(editor, /resolveSelectedFeature/);
  assert.match(editor, /const \[editorSelection, setEditorSelection\]/);
  assert.match(editor, /return store\.subscribe\(updateSelection\)/);
  assert.match(editor, /const toolInputContext = useMemo/);
  assert.equal(
    (editor.match(/inputContext=\{toolInputContext\}/g) ?? []).length,
    7,
  );
});

test("Primer and digest surfaces share the editor context instead of copying it", async () => {
  const [digest, enzyme, primer] = await Promise.all([
    read("../../src/pages/Editor/DigestDialog.tsx"),
    read("../../src/pages/Editor/EnzymeToolsDialog.tsx"),
    read("../../src/pages/Editor/PrimerToolsDialog.tsx"),
  ]);
  assert.match(digest, /ToolInputContextHeader/);
  assert.match(digest, /allowedScopes=\{\["whole_sequence"\]\}/);
  assert.match(enzyme, /ToolInputContextHeader/);
  assert.match(enzyme, /readOnly=\{inputScope !== "manual"\}/);
  assert.match(enzyme, /setInputScope\("manual"\)/);
  assert.match(primer, /ToolInputContextHeader/);
  assert.match(primer, /scopeLabel=/);
  assert.match(primer, /TARGET_SCOPED_MODES/);
  assert.match(primer, /templateReadOnly/);
});

test("Verify binds the reference and topology to the exact current design", async () => {
  const [editor, panel, verify] = await Promise.all([
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/pages/Editor/SidePanel.tsx"),
    read("../../src/pages/Editor/VerifyTab.tsx"),
  ]);
  assert.match(editor, /verificationReferenceContext=\{toolInputContext\}/);
  assert.match(panel, /referenceContext=\{verificationReferenceContext\}/);
  assert.match(verify, /ToolInputContextHeader/);
  assert.match(verify, /showFingerprint/);
  assert.match(verify, /void runWith\(reads, design\.circular\)/);
  assert.doesNotMatch(verify, /setCircular/);
  assert.doesNotMatch(verify, /verify\.circular\.label/);
});

test("feature context exposes strand, frame, and biological orientation", async () => {
  const [header, dialog, scope] = await Promise.all([
    read("../../src/pages/Editor/ToolInputContextHeader.tsx"),
    read("../../src/pages/Editor/AnalysisToolsDialog.tsx"),
    read("../../src/features/tools/toolInputScope.js"),
  ]);
  assert.match(header, /ToolInputFeatureContext/);
  assert.match(header, /feature\.strand/);
  assert.match(header, /feature\.codonStart/);
  assert.match(
    dialog,
    /translate\(sequence, \{ frame: featureContext\.codonStart \}\)/,
  );
  assert.match(scope, /reverseComplement\(extracted\.sequence\)/);
  assert.match(scope, /notes\?\.codon_start/);
});

test("tool results expose their actual input and map-track provenance", async () => {
  const [dialog, editor, panel, track] = await Promise.all([
    read("../../src/pages/Editor/AnalysisToolsDialog.tsx"),
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/pages/Editor/SidePanel.tsx"),
    read("../../src/features/tools/toolResultTracks.js"),
  ]);
  assert.match(dialog, /createToolRunProvenance/);
  assert.match(dialog, /data-result-input-scope/);
  assert.match(dialog, /resultProvenance\.parameters/);
  assert.match(editor, /provenance: createToolRunProvenance/);
  assert.match(editor, /toolId: "verify\.sequencing"/);
  assert.match(track, /isToolRunProvenance/);
  assert.match(panel, /track\.provenance/);
  assert.match(panel, /sidepanel\.results\.detail\.checksum/);
});

test("map-linked digest and primer publishers declare tool ids and parameters", async () => {
  const [digest, enzyme, primer] = await Promise.all([
    read("../../src/pages/Editor/DigestDialog.tsx"),
    read("../../src/pages/Editor/EnzymeToolsDialog.tsx"),
    read("../../src/pages/Editor/PrimerToolsDialog.tsx"),
  ]);
  assert.match(digest, /toolId: "enzymes\.digest-map"/);
  assert.match(digest, /enzymes: selectedNames/);
  assert.match(enzyme, /toolId: active\.id/);
  assert.match(enzyme, /enzymes: \[\.\.\.selected\]/);
  assert.match(primer, /inputRange: provenanceRange/);
  assert.match(primer, /inputScope,/);
  assert.match(primer, /feature:\s*inputScope === "feature"/);
  assert.match(primer, /toolId: active\.id/);
});

test("stale result tracks reopen their source tool and focus both map and sequence", async () => {
  const [editor, panel, rerun] = await Promise.all([
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/pages/Editor/SidePanel.tsx"),
    read("../../src/features/tools/toolResultRerun.js"),
  ]);
  assert.match(editor, /createToolResultRerunRequest/);
  assert.match(editor, /onRerunResultTrack=\{rerunResultTrack\}/);
  assert.match(editor, /clonebench-tool-result-focus-selection/);
  assert.match(editor, /scrollIntoView/);
  assert.match(panel, /track\.contextStatus === "stale" && provenance/);
  assert.match(panel, /icon="repeat"/);
  assert.match(panel, /onRerun\?\.\(track\.id\)/);
  assert.match(rerun, /assessment\.status === "mismatch"/);
  assert.match(rerun, /input-range-unavailable/);
});

test("tool input-context copy is complete in English and Chinese", async () => {
  const header = await read(
    "../../src/pages/Editor/ToolInputContextHeader.tsx",
  );
  const dialog = await read("../../src/pages/Editor/AnalysisToolsDialog.tsx");
  const [english, chinese] = await Promise.all([
    read("../../src/lang/en-US/index.js"),
    read("../../src/lang/zh-CN/index.js"),
  ]);
  const keys = new Set(
    [
      ...`${header}\n${dialog}`.matchAll(
        /["'`](toolContext\.[a-zA-Z_.]+)["'`]/g,
      ),
    ]
      .map((match) => match[1])
      .filter((key) => !key.endsWith(".")),
  );
  for (const scope of ["whole_sequence", "selection", "feature", "manual"]) {
    keys.add(`toolContext.scope.${scope}`);
  }
  assert.ok(keys.size >= 14);
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(english, new RegExp(`["']${escaped}["']\\s*:`), key);
    assert.match(chinese, new RegExp(`["']${escaped}["']\\s*:`), key);
  }
});
