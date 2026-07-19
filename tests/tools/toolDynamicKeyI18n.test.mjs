// Guard: every DYNAMIC langFormat key that has NO in-code fallback must resolve
// in BOTH languages, so the Tools UI never renders the literal "Not has key".
//
// Fixture source/license: keys are derived from the tool catalog (the English
// structural source of truth) plus two small UI enums that live in page
// components. No biological sequence data or third-party content is bundled.
//
// Scope / why these keys: this complements tests/tools/toolCatalog.test.mjs,
// which already guards zh-CN tool labels/descriptions and tools.term.*. Those
// families have in-code fallbacks — toolLabel.ts falls back to the catalog label
// and toolTermLabel falls back to a humanized term, so a missing entry degrades
// gracefully. The keyspaces below are consumed DIRECTLY (e.g. title={langFormat
// (`tools.section.${id}`)}), so a missing entry surfaces "Not has key" to the
// user. They are covered here in both languages:
//   tools.section.*  tools.ip.*  tools.data.*  calc.tool.*
//   toolsPage.density.*  cloneTools.strategy.*
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  TOOL_CATALOG,
  TOOL_SECTIONS,
} from "../../src/features/tools/toolCatalog.js";
import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

// UI enums that live in page components (not exported). Kept in sync with:
// - src/pages/Tools/index.tsx        TOOL_DENSITIES
// - src/features/cloning/clonePlan.js strategy union (restriction|gibson|goldenGate)
const TOOL_DENSITIES = ["compact", "comfortable", "large"];
const CLONE_STRATEGIES = ["restriction", "gibson", "goldenGate"];

const assertResolvesInBothLangs = (keys) => {
  assert.ok(keys.length > 0, "expected at least one key to check");
  for (const key of keys) {
    assert.equal(
      typeof enUS[key],
      "string",
      `en-US missing dynamic key: ${key}`,
    );
    assert.equal(
      typeof zhCN[key],
      "string",
      `zh-CN missing dynamic key: ${key}`,
    );
  }
};

test("tools.section.<id> resolves for every catalog section in both languages", () => {
  assertResolvesInBothLangs(
    TOOL_SECTIONS.map((section) => `tools.section.${section.id}`),
  );
});

test("tools.ip.<policy> and tools.data.<policy> resolve for every catalog policy", () => {
  const ipKeys = [
    ...new Set(TOOL_CATALOG.map((tool) => tool.ipPolicy).filter(Boolean)),
  ].map((policy) => `tools.ip.${policy}`);
  const dataKeys = [
    ...new Set(TOOL_CATALOG.map((tool) => tool.dataPolicy).filter(Boolean)),
  ].map((policy) => `tools.data.${policy}`);
  assertResolvesInBothLangs([...ipKeys, ...dataKeys]);
});

test("calc.tool.<id> resolves for every calculators.* tool in both languages", () => {
  const calcKeys = TOOL_CATALOG.filter((tool) =>
    tool.id.startsWith("calculators."),
  ).map((tool) => `calc.tool.${tool.id.slice("calculators.".length)}`);
  assertResolvesInBothLangs(calcKeys);
});

test("toolsPage.density.<d> and cloneTools.strategy.<s> resolve in both languages", () => {
  assertResolvesInBothLangs([
    ...TOOL_DENSITIES.map((density) => `toolsPage.density.${density}`),
    ...CLONE_STRATEGIES.map((strategy) => `cloneTools.strategy.${strategy}`),
  ]);
});
