// T9-C layout preference contract.
// Fixture source/license: project-authored UI state only (CC0).

import assert from "node:assert/strict";
import test from "node:test";

import {
  clampEditorDockWidth,
  defaultEditorLayoutPreferences,
  EDITOR_LAYOUT_STORAGE_KEY,
  readEditorLayoutPreferences,
  updateEditorLayoutPreference,
} from "../../src/features/editor/editorLayoutPreferences.js";

const memoryStorage = (initial = {}) => {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    value: (key) => values.get(key),
  };
};

test("defaults separate editor, tool, and verification workflows", () => {
  assert.deepEqual(defaultEditorLayoutPreferences(), {
    dockWidths: { editor: 320, tool: 520, verify: 360 },
    modes: { editor: "balanced", tool: "analysis", verify: "verify" },
    schemaVersion: 1,
    tabsExpanded: true,
    verifyHeight: 420,
  });
});

test("dock widths clamp to the 280-520 px product range", () => {
  assert.equal(clampEditorDockWidth(120), 280);
  assert.equal(clampEditorDockWidth(412.6), 413);
  assert.equal(clampEditorDockWidth(900), 520);
});

test("corrupt localStorage falls back and self-heals", () => {
  const storage = memoryStorage({ [EDITOR_LAYOUT_STORAGE_KEY]: "{bad json" });
  const result = readEditorLayoutPreferences(storage);
  assert.equal(result.modes.tool, "analysis");
  assert.deepEqual(
    JSON.parse(storage.value(EDITOR_LAYOUT_STORAGE_KEY)),
    result,
  );
});

test("partial invalid preferences normalize without losing valid choices", () => {
  const storage = memoryStorage({
    [EDITOR_LAYOUT_STORAGE_KEY]: JSON.stringify({
      dockWidths: { editor: 100, tool: 470, verify: "bad" },
      modes: { editor: "map", tool: "unknown", verify: "verify" },
      schemaVersion: 1,
      tabsExpanded: false,
      verifyHeight: 900,
    }),
  });
  const result = readEditorLayoutPreferences(storage);
  assert.deepEqual(result.dockWidths, { editor: 280, tool: 470, verify: 360 });
  assert.deepEqual(result.modes, {
    editor: "map",
    tool: "analysis",
    verify: "verify",
  });
  assert.equal(result.tabsExpanded, false);
  assert.equal(result.verifyHeight, 640);
});

test("updates only the active workflow and preserves the others", () => {
  const updated = updateEditorLayoutPreference(
    defaultEditorLayoutPreferences(),
    { dockWidth: 301, mode: "sequence", workflow: "tool" },
  );
  assert.equal(updated.modes.tool, "sequence");
  assert.equal(updated.dockWidths.tool, 301);
  assert.equal(updated.modes.editor, "balanced");
  assert.equal(updated.dockWidths.editor, 320);
});
