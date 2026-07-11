// T9-C editor layout UI wiring.
// Fixture source/license: project-authored UI contract (CC0).

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) =>
  readFile(new URL(path, import.meta.url), { encoding: "utf8" });

test("Editor exposes workflow-specific layout modes and a resizable dock", async () => {
  const [editor, panel, style] = await Promise.all([
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/pages/Editor/SidePanel.tsx"),
    read("../../src/pages/Editor/SidePanel.css"),
  ]);
  assert.match(editor, /readEditorLayoutPreferences/);
  assert.match(editor, /data-layout-workflow=\{activeLayoutWorkflow\}/);
  assert.match(editor, /ibf-editor__layout-switcher/);
  assert.match(editor, /setPanelAsActive/);
  assert.match(editor, /onDockResizeStart=\{beginDockResize\}/);
  assert.match(panel, /role="separator"/);
  assert.match(panel, /aria-valuemin=\{280\}/);
  assert.match(panel, /aria-valuemax=\{520\}/);
  assert.match(panel, /ArrowLeft/);
  assert.match(panel, /ArrowRight/);
  assert.match(style, /var\(--ibf-dock-width, 320px\)/);
  assert.doesNotMatch(style, /clamp\(480px, 42vw, 620px\)/);
});

test("side-panel labels default expanded and can collapse to icons", async () => {
  const [panel, style] = await Promise.all([
    read("../../src/pages/Editor/SidePanel.tsx"),
    read("../../src/pages/Editor/SidePanel.css"),
  ]);
  assert.match(panel, /tabsExpanded = true/);
  assert.match(panel, /ibf-sidepanel__tabs\$\{tabsExpanded/);
  assert.match(panel, /onTabsExpandedChange\?\.\(!tabsExpanded\)/);
  assert.match(style, /ibf-sidepanel__tabs\.is-expanded/);
});

test("enzyme map label presets update both map filters and label visibility", async () => {
  const [panel, style] = await Promise.all([
    read("../../src/pages/Editor/SidePanel.tsx"),
    read("../../src/pages/Editor/SidePanel.css"),
  ]);
  assert.match(panel, /buildMapLabelPreset/);
  assert.match(panel, /annotationLabelVisibilityShow/);
  assert.match(panel, /annotationLabelVisibilityHide/);
  assert.match(panel, /sidepanel\.enzymes\.labelPreset\.keyFeatures/);
  assert.match(panel, /sidepanel\.enzymes\.labelPreset\.selectedOnly/);
  assert.match(style, /ibf-sidepanel__map-label-presets/);
});

test("document tabs expose roles, scoped status, and route isolation hooks", async () => {
  const [editor, style] = await Promise.all([
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/pages/Editor/style.css"),
  ]);
  assert.match(editor, /createOpenDocumentTabs/);
  assert.match(editor, /documentTabId = draftToken/);
  assert.match(editor, /role="tablist"/);
  assert.match(editor, /editor\.tabs\.unsaved/);
  assert.match(editor, /editor\.tabs\.readOnly/);
  assert.match(editor, /editor\.tabs\.verification/);
  assert.match(editor, /editor\.tabs\.stale/);
  assert.match(editor, /key=\{documentTabId\}/);
  assert.match(editor, /removeVerificationAlignment\(\)/);
  assert.match(editor, /onClearSelection\(\)/);
  assert.match(style, /ibf-editor__document-tabs/);
  assert.match(style, /data-document-role="product"/);
});

test("verification evidence height is resizable and keeps unread warning summary", async () => {
  const [editor, panel, style] = await Promise.all([
    read("../../src/pages/Editor/index.tsx"),
    read("../../src/pages/Editor/VerifyPanel.tsx"),
    read("../../src/pages/Editor/VerifyPanel.css"),
  ]);
  assert.match(editor, /height=\{layoutPreferences\.verifyHeight\}/);
  assert.match(
    editor,
    /updateEditorLayoutPreference\(current, \{ verifyHeight \}\)/,
  );
  assert.match(panel, /ibf-verify-panel__resize-handle/);
  assert.match(panel, /aria-valuemin=\{220\}/);
  assert.match(panel, /aria-valuemax=\{640\}/);
  assert.match(panel, /unreadWarningCount/);
  assert.match(panel, /verify\.panel\.unreadWarnings/);
  assert.match(panel, /reviewWarnings/);
  assert.match(panel, /const \[element, setElement\] = useState/);
  assert.match(panel, /useEffect\([\s\S]*\[element\]\)/);
  assert.match(style, /var\(--ibf-verify-height, 420px\)/);
});

test("layout copy exists in English and Chinese", async () => {
  const [english, chinese] = await Promise.all([
    read("../../src/lang/en-US/index.js"),
    read("../../src/lang/zh-CN/index.js"),
  ]);
  for (const key of [
    "editor.layout.group",
    "editor.layout.balanced",
    "editor.layout.map",
    "editor.layout.sequence",
    "editor.layout.analysis",
    "editor.layout.balanced.hint",
    "editor.layout.map.hint",
    "editor.layout.sequence.hint",
    "editor.layout.analysis.hint",
    "editor.layout.resizeDock",
    "editor.layout.expandTabs",
    "editor.layout.collapseTabs",
    "sidepanel.enzymes.labelPreset",
    "sidepanel.enzymes.labelPreset.keyFeatures",
    "sidepanel.enzymes.labelPreset.uniqueCuts",
    "sidepanel.enzymes.labelPreset.allEnzymes",
    "sidepanel.enzymes.labelPreset.selectedOnly",
    "sidepanel.enzymes.labelPreset.selectedEmpty",
    "editor.tabs.label",
    "editor.tabs.role.vector",
    "editor.tabs.role.insert",
    "editor.tabs.role.product",
    "editor.tabs.role.reference",
    "editor.tabs.unsaved",
    "editor.tabs.readOnly",
    "editor.tabs.verification.pass",
    "editor.tabs.verification.warn",
    "editor.tabs.verification.fail",
    "editor.tabs.stale",
    "editor.tabs.close",
    "editor.tabs.closeUnsaved",
    "verify.panel.resize",
    "verify.panel.unreadWarnings",
    "verify.panel.reviewWarnings",
  ]) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(english, new RegExp(`["']${escaped}["']\\s*:`), key);
    assert.match(chinese, new RegExp(`["']${escaped}["']\\s*:`), key);
  }
});
