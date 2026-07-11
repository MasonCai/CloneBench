// I18n coverage for Enzymes panel controls and map-visibility copy.
//
// Fixture source/license: UI copy keys are project-authored metadata for
// CloneBench editor controls. No biological sequence content is used here.
import assert from "node:assert/strict";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const ENZYME_PANEL_KEYS = [
  "sidepanel.enzymes.search",
  "sidepanel.enzymes.set",
  "sidepanel.enzymes.set.snapgene",
  "sidepanel.enzymes.set.all",
  "sidepanel.enzymes.set.uniqueDual",
  "sidepanel.enzymes.set.typeIis",
  "sidepanel.enzymes.set.blunt",
  "sidepanel.enzymes.result",
  "sidepanel.enzymes.result.cutters",
  "sidepanel.enzymes.result.noncutters",
  "sidepanel.enzymes.display",
  "sidepanel.enzymes.display.numbers",
  "sidepanel.enzymes.display.lines",
  "sidepanel.enzymes.linesLabel",
  "sidepanel.enzymes.scope",
  "sidepanel.enzymes.scope.all",
  "sidepanel.enzymes.scope.unique",
  "sidepanel.enzymes.scope.multi",
  "sidepanel.enzymes.sort",
  "sidepanel.enzymes.sort.cuts",
  "sidepanel.enzymes.sort.name",
  "sidepanel.enzymes.sort.position",
  "sidepanel.enzymes.sort.distance",
  "sidepanel.enzymes.sort.distanceUnavailable",
  "sidepanel.enzymes.filtered",
  "sidepanel.enzymes.hidden",
  "sidepanel.enzymes.expandVisible",
  "sidepanel.enzymes.collapseVisible",
  "sidepanel.enzymes.hideVisible",
  "sidepanel.enzymes.restoreHidden",
  "sidepanel.enzymes.selectionActions",
  "sidepanel.enzymes.selected",
  "sidepanel.enzymes.hideSelected",
  "sidepanel.enzymes.clearSelected",
  "sidepanel.enzymes.selectRow",
  "sidepanel.enzymes.selection.point",
  "sidepanel.enzymes.selection.range",
  "sidepanel.enzymes.selection.wrap",
  "sidepanel.enzymes.distanceFrom",
  "sidepanel.enzymes.distanceBp",
  "sidepanel.enzymes.focusLabel",
  "sidepanel.enzymes.focusMapLabel",
  "sidepanel.enzymes.focusCutSiteLabel",
  "sidepanel.enzymes.focus.positions",
  "sidepanel.enzymes.focus.fragments",
  "sidepanel.enzymes.focus.more",
  "sidepanel.enzymes.focus.moreValue",
  "sidepanel.enzymes.cutSiteButtonTitle",
  "sidepanel.enzymes.highlighted",
  "sidepanel.enzymes.highlightedSite",
  "sidepanel.enzymes.clearHighlights",
  "sidepanel.enzymes.highlightPair",
  "sidepanel.enzymes.highlightPair.circular",
  "sidepanel.enzymes.highlightPair.linear",
  "sidepanel.enzymes.fragmentMapLabel",
  "sidepanel.enzymes.fragmentSegmentLabel",
  "sidepanel.enzymes.fragmentMap.fullLength",
  "sidepanel.enzymes.fragmentMap.wrap",
  "sidepanel.enzymes.visibility",
  "sidepanel.enzymes.visibility.shown",
  "sidepanel.enzymes.visibility.hidden",
  "sidepanel.enzymes.visibility.all",
  "sidepanel.enzymes.state.onMap",
  "sidepanel.enzymes.state.hiddenFromMap",
  "sidepanel.enzymes.map.none",
  "sidepanel.enzymes.map.visible",
  "sidepanel.enzymes.map.hidden",
  "sidepanel.enzymes.map.hideAll",
  "sidepanel.enzymes.map.showAll",
  "sidepanel.enzymes.hide",
  "sidepanel.enzymes.show",
  "sidepanel.enzymes.info",
  "sidepanel.enzymes.typeIis",
  "sidepanel.enzymes.overhang.blunt",
  "sidepanel.enzymes.overhang.sticky",
  "sidepanel.enzymes.noncutter",
  "sidepanel.enzymes.detail.site",
  "sidepanel.enzymes.detail.status",
  "sidepanel.enzymes.detail.status.noncutter",
  "sidepanel.enzymes.detail.status.unique",
  "sidepanel.enzymes.detail.status.multi",
  "sidepanel.enzymes.detail.positions",
  "sidepanel.enzymes.detail.fragments",
  "sidepanel.enzymes.detail.fragmentsValue",
  "sidepanel.enzymes.detail.largest",
  "sidepanel.enzymes.detail.fragmentSizes",
  "sidepanel.enzymes.detail.end",
  "sidepanel.enzymes.detail.geometry",
  "sidepanel.enzymes.detail.type",
  "sidepanel.enzymes.detail.type.standard",
  "sidepanel.enzymes.cutGeometry.inside",
  "sidepanel.enzymes.cutGeometry.outside",
  "sidepanel.enzymes.noMatches",
  "sidepanel.enzymes.rowTitle",
  "sidepanel.enzymes.noncutterRowTitle",
];

const PLACEHOLDERS = {
  "sidepanel.enzymes.linesLabel": ["name", "count"],
  "sidepanel.enzymes.filtered": ["count"],
  "sidepanel.enzymes.hidden": ["count"],
  "sidepanel.enzymes.hideVisible": ["count"],
  "sidepanel.enzymes.restoreHidden": ["count"],
  "sidepanel.enzymes.selected": ["count"],
  "sidepanel.enzymes.hideSelected": ["count"],
  "sidepanel.enzymes.selectRow": ["name"],
  "sidepanel.enzymes.selection.point": ["position"],
  "sidepanel.enzymes.selection.range": ["start", "end"],
  "sidepanel.enzymes.selection.wrap": ["start", "end"],
  "sidepanel.enzymes.distanceFrom": ["selection"],
  "sidepanel.enzymes.distanceBp": ["distance"],
  "sidepanel.enzymes.focusLabel": ["name"],
  "sidepanel.enzymes.focusMapLabel": ["name", "count"],
  "sidepanel.enzymes.focusCutSiteLabel": ["name", "index", "position"],
  "sidepanel.enzymes.focus.moreValue": ["count"],
  "sidepanel.enzymes.cutSiteButtonTitle": ["name", "index", "position"],
  "sidepanel.enzymes.highlightedSite": ["name", "index", "position"],
  "sidepanel.enzymes.highlightPair.circular": [
    "first",
    "second",
    "span",
    "complement",
  ],
  "sidepanel.enzymes.highlightPair.linear": ["first", "second", "span"],
  "sidepanel.enzymes.fragmentMapLabel": ["name", "count"],
  "sidepanel.enzymes.fragmentSegmentLabel": ["index", "size", "range"],
  "sidepanel.enzymes.map.visible": ["count"],
  "sidepanel.enzymes.overhang.sticky": ["overhang"],
  "sidepanel.enzymes.detail.status.multi": ["count"],
  "sidepanel.enzymes.detail.fragmentsValue": ["count"],
  "sidepanel.enzymes.cutGeometry.inside": ["top", "bottom"],
  "sidepanel.enzymes.cutGeometry.outside": ["top", "bottom"],
  "sidepanel.enzymes.rowTitle": [
    "name",
    "site",
    "endType",
    "count",
    "positions",
  ],
  "sidepanel.enzymes.noncutterRowTitle": ["name", "site", "endType"],
};

const assertCopy = (localeName, dict) => {
  for (const key of ENZYME_PANEL_KEYS) {
    assert.equal(typeof dict[key], "string", `${localeName} missing ${key}`);
    assert.notEqual(dict[key].trim(), "", `${localeName} empty ${key}`);
    assert.notEqual(
      dict[key],
      "Not has key",
      `${localeName} unresolved ${key}`,
    );
  }
};

const assertPlaceholders = (localeName, dict) => {
  for (const [key, names] of Object.entries(PLACEHOLDERS)) {
    for (const name of names) {
      assert.ok(
        dict[key].includes(`{${name}}`),
        `${localeName} ${key} missing {${name}}`,
      );
    }
  }
};

test("enzyme panel copy exists in English and Chinese", () => {
  assertCopy("en-US", enUS);
  assertCopy("zh-CN", zhCN);
});

test("enzyme panel placeholders stay aligned", () => {
  assertPlaceholders("en-US", enUS);
  assertPlaceholders("zh-CN", zhCN);
});

test("enzyme panel controls use clear scientific workflow labels", () => {
  assert.equal(
    enUS["sidepanel.enzymes.search"],
    "Search name / site / position",
  );
  assert.equal(enUS["sidepanel.enzymes.set.snapgene"], "Common 6+ enzymes");
  assert.equal(enUS["sidepanel.enzymes.result.noncutters"], "Noncutters");
  assert.equal(enUS["sidepanel.enzymes.display.lines"], "Lines");
  assert.equal(enUS["sidepanel.enzymes.sort.distance"], "Distance");

  assert.equal(zhCN["sidepanel.enzymes.search"], "搜索酶名 / 位点 / 位置");
  assert.equal(zhCN["sidepanel.enzymes.set.snapgene"], "常用 6+ 酶");
  assert.equal(zhCN["sidepanel.enzymes.result.noncutters"], "不切酶");
  assert.equal(zhCN["sidepanel.enzymes.display.lines"], "线图");
  assert.equal(zhCN["sidepanel.enzymes.sort.distance"], "按距选区");
});

test("enzyme panel detail copy covers cut-site and fragment workflows", () => {
  assert.equal(enUS["sidepanel.enzymes.focus.positions"], "Positions");
  assert.equal(enUS["sidepanel.enzymes.focus.fragments"], "Fragments");
  assert.equal(enUS["sidepanel.enzymes.highlightPair"], "Pair distance");
  assert.equal(enUS["sidepanel.enzymes.detail.fragments"], "Digest fragments");
  assert.equal(enUS["sidepanel.enzymes.detail.geometry"], "Cut geometry");
  assert.equal(
    enUS["sidepanel.enzymes.detail.type.standard"],
    "Standard restriction enzyme",
  );

  assert.equal(zhCN["sidepanel.enzymes.focus.positions"], "切点");
  assert.equal(zhCN["sidepanel.enzymes.focus.fragments"], "片段");
  assert.equal(zhCN["sidepanel.enzymes.highlightPair"], "成对距离");
  assert.equal(zhCN["sidepanel.enzymes.detail.fragments"], "酶切片段");
  assert.equal(zhCN["sidepanel.enzymes.detail.geometry"], "切割几何");
  assert.equal(zhCN["sidepanel.enzymes.detail.type.standard"], "标准限制酶");
});

test("enzyme map visibility labels describe map state, not table filtering only", () => {
  assert.equal(enUS["sidepanel.enzymes.visibility"], "Map visibility filter");
  assert.equal(enUS["sidepanel.enzymes.visibility.shown"], "Shown on map only");
  assert.equal(
    enUS["sidepanel.enzymes.visibility.hidden"],
    "Hidden from map only",
  );
  assert.equal(enUS["sidepanel.enzymes.state.onMap"], "Shown on map");
  assert.equal(enUS["sidepanel.enzymes.map.none"], "No enzymes shown on map");

  assert.equal(zhCN["sidepanel.enzymes.visibility"], "图谱显示状态筛选");
  assert.equal(zhCN["sidepanel.enzymes.visibility.shown"], "仅看图谱显示");
  assert.equal(zhCN["sidepanel.enzymes.visibility.hidden"], "仅看已从图谱隐藏");
  assert.equal(zhCN["sidepanel.enzymes.state.onMap"], "图谱显示");
  assert.equal(zhCN["sidepanel.enzymes.map.none"], "图谱上无显示酶");
});
