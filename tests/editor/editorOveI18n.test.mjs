// I18n coverage for OVE-adjacent editor strings that CloneBench overrides.
//
// Fixture source/license: UI copy keys are project-authored metadata. No
// biological sequence content or third-party private UI text is embedded.
import assert from "node:assert/strict";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const EDITOR_OVE_KEYS = [
  "editor.drop.unrecognized",
  "editor.drop.error",
  "editor.drop.message",
  "editor.row.jumpToEnd",
  "editor.row.jumpToStart",
  "editor.annotation.cutSite",
  "editor.annotation.feature",
  "editor.annotation.part",
  "editor.annotation.primer",
  "editor.annotation.translation",
  "editor.annotation.overlapsSelf",
  "editor.annotation.cutsiteClickTop",
  "editor.annotation.cutsiteClickBottom",
  "editor.annotation.cutsiteClickRange",
  "editor.annotation.jumpInstruction",
  "editor.annotation.editInstruction",
];

test("OVE-adjacent editor copy has English and Chinese labels", () => {
  for (const key of EDITOR_OVE_KEYS) {
    assert.equal(typeof enUS[key], "string", `en-US missing ${key}`);
    assert.equal(typeof zhCN[key], "string", `zh-CN missing ${key}`);
    assert.notEqual(enUS[key].trim(), "", `en-US empty ${key}`);
    assert.notEqual(zhCN[key].trim(), "", `zh-CN empty ${key}`);
    assert.notEqual(enUS[key], "Not has key", `en-US unresolved ${key}`);
    assert.notEqual(zhCN[key], "Not has key", `zh-CN unresolved ${key}`);
  }

  assert.equal(zhCN["editor.row.jumpToEnd"], "跳到末端");
  assert.equal(zhCN["editor.annotation.cutSite"], "酶切位点");
  assert.equal(
    zhCN["editor.annotation.cutsiteClickTop"],
    "单击：上链切点位置",
  );
});
