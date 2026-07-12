// I18n coverage for the editor side-panel tab labels.
//
// Fixture source/license: UI copy keys are project-authored CloneBench metadata.
// No biological sequence content is used here.
import assert from "node:assert/strict";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const TAB_KEYS = [
  "sidepanel.tab.analysis",
  "sidepanel.tab.orfs",
  "sidepanel.tab.enzymes",
  "sidepanel.tab.features",
  "sidepanel.tab.primers",
  "sidepanel.tab.verify",
];

const assertTabCopy = (localeName, dict) => {
  for (const key of TAB_KEYS) {
    assert.equal(typeof dict[key], "string", `${localeName} missing ${key}`);
    assert.notEqual(dict[key].trim(), "", `${localeName} empty ${key}`);
    assert.notEqual(
      dict[key],
      "Not has key",
      `${localeName} unresolved ${key}`,
    );
  }
};

test("editor side-panel tab labels exist in English and Chinese", () => {
  assertTabCopy("en-US", enUS);
  assertTabCopy("zh-CN", zhCN);

  assert.equal(enUS["sidepanel.tab.orfs"], "ORFs");
  assert.equal(zhCN["sidepanel.tab.orfs"], "开放阅读框");
});
