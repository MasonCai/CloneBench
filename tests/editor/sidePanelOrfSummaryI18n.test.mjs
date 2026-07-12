// I18n coverage for ORF summary controls in the editor side panel.
//
// Fixture source/license: UI copy keys are project-authored CloneBench metadata.
// No biological sequence content is used here.
import assert from "node:assert/strict";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const REQUIRED_KEYS = ["sidepanel.fullAnalysis", "sidepanel.orfs.view"];

const assertCopy = (localeName, dict) => {
  for (const key of REQUIRED_KEYS) {
    assert.equal(typeof dict[key], "string", `${localeName} missing ${key}`);
    assert.notEqual(dict[key].trim(), "", `${localeName} empty ${key}`);
    assert.notEqual(
      dict[key],
      "Not has key",
      `${localeName} unresolved ${key}`,
    );
  }
};

test("ORF summary controls have English and Chinese copy", () => {
  assertCopy("en-US", enUS);
  assertCopy("zh-CN", zhCN);

  assert.equal(enUS["sidepanel.orfs.view"], "View ORF list");
  assert.equal(zhCN["sidepanel.orfs.view"], "查看 ORF 列表");
});
