// I18n coverage for editor-level tool entry points.
//
// Fixture source/license: UI copy keys are project-authored CloneBench metadata.
// No biological sequence content is used here.
import assert from "node:assert/strict";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const TOOL_ENTRY_KEYS = [
  "editor.tools",
  "editor.workspace",
  "editor.export.group",
  "tools.browse",
  "tools.menu.currentMap",
  "tools.menu.browseAll",
];

const assertCopy = (localeName, dict) => {
  for (const key of TOOL_ENTRY_KEYS) {
    assert.equal(typeof dict[key], "string", `${localeName} missing ${key}`);
    assert.notEqual(dict[key].trim(), "", `${localeName} empty ${key}`);
    assert.notEqual(
      dict[key],
      "Not has key",
      `${localeName} unresolved ${key}`,
    );
  }
};

test("editor tool entry points have English and Chinese copy", () => {
  assertCopy("en-US", enUS);
  assertCopy("zh-CN", zhCN);

  assert.equal(enUS["editor.tools"], "Tools");
  assert.equal(enUS["editor.workspace"], "Plasmid editor");
  assert.equal(enUS["editor.export.group"], "Map export");
  assert.equal(
    enUS["tools.menu.browseAll"],
    "Open the searchable full tool list",
  );
  assert.equal(zhCN["editor.tools"], "工具");
  assert.equal(zhCN["editor.workspace"], "质粒编辑器");
  assert.equal(zhCN["editor.export.group"], "图谱导出");
  assert.equal(zhCN["tools.menu.currentMap"], "{label} · 使用当前图谱");
});
