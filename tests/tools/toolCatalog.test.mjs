// Golden tests for toolCatalog.js.
//
// Fixture source/license: catalog entries are project-authored product metadata
// for the local ibioflow tools menu (CC0/no third-party sequence content). The
// tests do not bundle external biological datasets, proprietary vendor content,
// private application material, or commercial kit recipes.
//
// Expected values are hand-derived from the approved Tools menu structure:
// Tools -> Analyze / Enzymes / Primers / Clone / Verify / Compare / Convert /
// Calculators. Ready entries must point to existing pure engine modules under
// src/features/** and biological entries must require golden tests.
import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

import {
  findTool,
  listTools,
  listToolSections,
  TOOL_CATALOG,
  TOOL_MENU_CONTRACT,
  TOOL_SECTIONS,
  validateToolCatalog,
} from "../../src/features/tools/toolCatalog.js";
import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const importFromRoot = (modulePath) =>
  import(new URL(`../../${modulePath}`, import.meta.url));

const accessFromRoot = (modulePath) =>
  access(new URL(`../../${modulePath}`, import.meta.url));

const readFromRoot = (modulePath) =>
  readFile(new URL(`../../${modulePath}`, import.meta.url), "utf8");

const testDirForModule = (modulePath) => {
  const match = /^src\/features\/([^/]+)\//.exec(modulePath);
  if (!match) return null;
  const domain = match[1] === "tools" ? "tools" : match[1];
  return `tests/${domain}`;
};

test("section order matches the approved Tools IA", () => {
  assert.deepEqual(TOOL_MENU_CONTRACT, {
    primaryMenu: "tools",
    sectionOrder: [
      "analyze",
      "enzymes",
      "primers",
      "clone",
      "verify",
      "compare",
      "convert",
      "calculators",
    ],
  });
  assert.deepEqual(
    TOOL_SECTIONS.map((section) => section.label),
    [
      "Analyze",
      "Enzymes",
      "Primers",
      "Clone",
      "Verify",
      "Compare",
      "Convert",
      "Calculators",
    ],
  );
});

test("catalog validates with nonempty ready tools in every section", () => {
  const result = validateToolCatalog();

  assert.equal(result.ok, true, result.errors.join("; "));
  assert.deepEqual(result.warnings, []);
  assert.equal(result.summary.total, TOOL_CATALOG.length);
  assert.ok(result.summary.ready > 35, result.summary.ready);
  assert.ok(result.summary.planned >= 0, result.summary.planned);
  assert.equal(result.summary.blocked, 0);
  for (const section of TOOL_MENU_CONTRACT.sectionOrder) {
    assert.ok(result.summary.perSection[section] > 0, section);
  }
});

test("listToolSections returns tools sorted by section rank and tool rank", () => {
  const sections = listToolSections({ includePlanned: false });

  assert.deepEqual(
    sections.map((section) => section.id),
    TOOL_MENU_CONTRACT.sectionOrder,
  );
  for (const section of sections) {
    assert.ok(section.tools.length > 0, section.id);
    assert.deepEqual(
      section.tools.map((tool) => tool.section),
      Array(section.tools.length).fill(section.id),
    );
    assert.deepEqual(
      section.tools.map((tool) => tool.status),
      Array(section.tools.length).fill("ready"),
    );
    assert.deepEqual(
      section.tools.map((tool) => tool.rank),
      section.tools.map((tool) => tool.rank).sort((a, b) => a - b),
    );
  }
});

test("findTool and listTools return defensive copies", () => {
  const first = findTool("clone.restriction");
  assert.equal(first.label, "Restriction cloning");
  first.tags.push("mutated");

  const second = findTool("clone.restriction");
  assert.equal(second.tags.includes("mutated"), false);

  const cloneTools = listTools({ section: "clone", query: "restriction" });
  assert.deepEqual(
    cloneTools.map((tool) => tool.id),
    ["clone.restriction"],
  );
  cloneTools[0].inputs.push("mutated");
  assert.equal(findTool("clone.restriction").inputs.includes("mutated"), false);
});

test("planned backlog, when present, is opt-in and never points at a missing engine", () => {
  const defaultIds = listTools().map((tool) => tool.id);
  const allIds = listTools({ includePlanned: true }).map((tool) => tool.id);
  const planned = listTools({ status: "planned", includePlanned: true });

  if (planned.length === 0) assert.deepEqual(defaultIds, allIds);
  for (const tool of planned) {
    assert.equal(defaultIds.includes(tool.id), false, tool.id);
    assert.equal(allIds.includes(tool.id), true, tool.id);
    assert.equal(tool.modulePath, undefined, tool.id);
    assert.equal(tool.exportName, undefined, tool.id);
  }
});

test("internal tools are opt-in and not visible in the default Tools surface", () => {
  const visibleIds = new Set(
    listTools({ includePlanned: true }).map((tool) => tool.id),
  );
  const internalIds = listTools({
    includeInternal: true,
    includePlanned: true,
  })
    .filter((tool) => tool.surface === "internal")
    .map((tool) => tool.id)
    .sort();

  assert.deepEqual(internalIds, [
    "analyze.base-composition",
    "analyze.local-similarity-search",
    "analyze.nn-tm",
    "analyze.protein-domain-motifs",
    "analyze.sequence-complexity",
    "clone.history",
    "clone.workflow",
    "convert.format-fidelity-audit",
    "convert.format-warnings",
    "convert.genbank-roundtrip-audit",
    "enzymes.custom-library",
    "enzymes.methylation-rules",
    "verify.alignment-tracks",
    "verify.chromatogram-qc",
    "verify.sequencing",
    "verify.summary",
  ]);
  for (const id of internalIds) {
    assert.equal(visibleIds.has(id), false, id);
  }
});

test("visible tools use user-facing product language", () => {
  const bannedVisiblePatterns = [
    /\binternal\b/i,
    /\baudit\b/i,
    /\bguard\b/i,
    /\bround[- ]?trip\b/i,
    /\bworkflow graph\b/i,
    /\bparser\b/i,
  ];

  for (const tool of listTools({ includePlanned: true })) {
    const text = `${tool.label} ${tool.description}`;
    for (const pattern of bannedVisiblePatterns) {
      assert.equal(pattern.test(text), false, `${tool.id}: ${text}`);
    }
  }
});

test("cloning tools expose common method names as search-only aliases", () => {
  const aliases = [
    ["clone.terminal-homology", "gibson"],
    ["clone.type-iis", "golden gate"],
    ["clone.recombination-assembly", "gateway"],
  ];

  for (const [id, alias] of aliases) {
    const matches = listTools({ query: alias });
    const tool = matches.find((entry) => entry.id === id);
    assert.ok(tool, `${id} missing search alias ${alias}`);
    assert.equal(tool.label.toLowerCase().includes(alias), false);
  }
});

test("visible tools have a launch surface or explicit editor context", async () => {
  const surfaceFiles = {
    analyze: "src/pages/Editor/AnalysisToolsDialog.tsx",
    enzymes: "src/pages/Editor/EnzymeToolsDialog.tsx",
    primers: "src/pages/Editor/PrimerToolsDialog.tsx",
    clone: "src/pages/Editor/CloneToolsDialog.tsx",
    compare: "src/pages/Editor/CompareToolsDialog.tsx",
    convert: "src/pages/Editor/FormatToolsDialog.tsx",
    calculators: "src/pages/Editor/CalculatorsDialog.tsx",
  };
  const idsBySection = {};
  for (const [section, modulePath] of Object.entries(surfaceFiles)) {
    const source = await readFromRoot(modulePath);
    idsBySection[section] = new Set(
      Array.from(
        source.matchAll(/\bid:\s*["']([^"']+)["']/g),
        (match) => match[1],
      ),
    );
  }

  const contextOnly = new Set(["verify.parse-and-verify"]);
  const missing = [];
  for (const tool of listTools({ includePlanned: true })) {
    if (contextOnly.has(tool.id)) continue;
    if (!idsBySection[tool.section]?.has(tool.id)) {
      missing.push(tool.id);
    }
  }

  assert.deepEqual(missing, []);
  assert.deepEqual(
    listTools({ includePlanned: true })
      .filter((tool) => tool.section === "verify")
      .map((tool) => tool.id),
    ["verify.parse-and-verify"],
  );
});

test("visible tools expose localized input and output contracts", () => {
  for (const tool of listTools({ includePlanned: true })) {
    assert.ok(tool.inputs.length > 0, `${tool.id} missing inputs`);
    assert.ok(tool.outputs.length > 0, `${tool.id} missing outputs`);

    for (const term of [...tool.inputs, ...tool.outputs]) {
      assert.match(term, /^[a-z][A-Za-z0-9]*$/, `${tool.id}: ${term}`);
      assert.equal(
        typeof enUS[`tools.term.${term}`],
        "string",
        `${tool.id} missing en-US term ${term}`,
      );
      assert.equal(
        typeof zhCN[`tools.term.${term}`],
        "string",
        `${tool.id} missing zh-CN term ${term}`,
      );
    }
  }
});

test("every tool declares an explicit input-scope and output-kind contract", () => {
  const validScopes = new Set([
    "whole_sequence",
    "selection",
    "feature",
    "manual",
  ]);
  for (const tool of TOOL_CATALOG) {
    assert.ok(tool.allowedInputScopes.length > 0, tool.id);
    assert.ok(
      tool.allowedInputScopes.includes(tool.defaultInputScope),
      tool.id,
    );
    assert.ok(tool.allowedInputScopes.every((scope) => validScopes.has(scope)));
    assert.ok(tool.outputKinds.length > 0, tool.id);
  }

  const codon = TOOL_CATALOG.find((tool) => tool.id === "analyze.codon-usage");
  assert.deepEqual(codon.allowedInputScopes, [
    "feature",
    "selection",
    "manual",
  ]);
  assert.equal(codon.defaultInputScope, "feature");

  const translate = TOOL_CATALOG.find(
    (tool) => tool.id === "analyze.translate-frames",
  );
  assert.deepEqual(translate.allowedInputScopes, [
    "feature",
    "selection",
    "manual",
  ]);
  assert.equal(translate.defaultInputScope, "feature");

  const primerDesign = TOOL_CATALOG.find(
    (tool) => tool.id === "primers.design-pcr",
  );
  assert.deepEqual(primerDesign.allowedInputScopes, [
    "feature",
    "selection",
    "manual",
  ]);
  assert.equal(primerDesign.defaultInputScope, "feature");

  const pcr = TOOL_CATALOG.find((tool) => tool.id === "primers.simulate-pcr");
  assert.deepEqual(pcr.allowedInputScopes, ["whole_sequence", "manual"]);
  assert.equal(pcr.defaultInputScope, "whole_sequence");

  const digest = TOOL_CATALOG.find((tool) => tool.id === "enzymes.digest-map");
  assert.deepEqual(digest.allowedInputScopes, ["whole_sequence", "manual"]);
  assert.equal(digest.defaultInputScope, "whole_sequence");
});

test("ready tools point to existing pure feature modules and exports", async () => {
  for (const tool of TOOL_CATALOG.filter((entry) => entry.status === "ready")) {
    assert.equal(tool.status, "ready", tool.id);
    assert.match(tool.modulePath, /^src\/features\//, tool.id);
    assert.equal(/\/ui\//.test(tool.modulePath), false, tool.id);
    assert.equal(tool.modulePath.startsWith("src/pages/"), false, tool.id);
    assert.equal(tool.modulePath.startsWith("src/view/"), false, tool.id);

    await accessFromRoot(tool.modulePath);
    const module = await importFromRoot(tool.modulePath);
    assert.equal(
      tool.exportName in module,
      true,
      `${tool.id} missing export ${tool.exportName}`,
    );
  }
});

test("each ready tool domain has colocated tests", async () => {
  const testedDomains = new Set();

  for (const tool of TOOL_CATALOG.filter((entry) => entry.status === "ready")) {
    const dir = testDirForModule(tool.modulePath);
    assert.ok(dir, tool.id);
    if (testedDomains.has(dir)) continue;
    testedDomains.add(dir);
    const files = await readdir(new URL(`../../${dir}`, import.meta.url));
    assert.ok(
      files.some((file) => file.endsWith(".test.mjs")),
      `${dir} has no tests`,
    );
  }
});

test("biological claims are golden-gated and all tools are local deterministic", () => {
  for (const tool of TOOL_CATALOG) {
    assert.equal(tool.deterministic, true, tool.id);
    assert.ok(["local-only", "public-reference"].includes(tool.dataPolicy));
    assert.ok(
      [
        "independent-implementation",
        "public-literature",
        "self-curated",
      ].includes(tool.ipPolicy),
      tool.id,
    );
    if (tool.biologicalClaim) {
      assert.equal(tool.requiresGolden, true, tool.id);
    }
  }
});

test("tool tags are normalized search metadata, not duplicate section labels", () => {
  for (const tool of TOOL_CATALOG) {
    assert.ok(tool.tags.length > 0, tool.id);
    assert.equal(new Set(tool.tags).size, tool.tags.length, tool.id);
    for (const tag of tool.tags) {
      assert.match(tag, /^[a-z0-9][a-z0-9-]*$/, `${tool.id}: ${tag}`);
      assert.notEqual(tag, tool.section, `${tool.id}: ${tag}`);
    }
  }
});

test("Chinese launcher text covers every catalog tool", () => {
  for (const tool of TOOL_CATALOG) {
    assert.equal(
      typeof zhCN[`tools.label.${tool.id}`],
      "string",
      `${tool.id} missing zh-CN label`,
    );
    assert.equal(
      typeof zhCN[`tools.desc.${tool.id}`],
      "string",
      `${tool.id} missing zh-CN description`,
    );
  }
});

test("catalog metadata avoids banned/private data source identifiers", () => {
  const serialized = JSON.stringify(TOOL_CATALOG);

  for (const pattern of [
    /SnapGene/i,
    /REBASE/i,
    /pLannotate/i,
    /Apple/i,
    /Gateway/i,
    /\bTOPO\b/i,
  ]) {
    assert.equal(pattern.test(serialized), false, pattern.toString());
  }
});

test("validator reports duplicate ids, unknown sections, and unsafe paths", () => {
  const badCatalog = [
    ...TOOL_CATALOG,
    {
      ...TOOL_CATALOG[0],
      section: "unknown",
      modulePath: "src/pages/Editor/index.jsx",
      outputs: [],
      outputKinds: [],
      allowedInputScopes: ["unknown"],
      defaultInputScope: "manual",
    },
  ];
  const result = validateToolCatalog(badCatalog);

  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((error) => /duplicate tool id/.test(error)),
    result.errors.join("; "),
  );
  assert.ok(
    result.errors.some((error) => /unknown section/.test(error)),
    result.errors.join("; "),
  );
  assert.ok(
    result.errors.some((error) => /under src\/features/.test(error)),
    result.errors.join("; "),
  );
  assert.ok(
    result.errors.some((error) => /UI\/pages\/OVE/.test(error)),
    result.errors.join("; "),
  );
  assert.ok(
    result.errors.some((error) => /outputs must be a nonempty/.test(error)),
    result.errors.join("; "),
  );
  assert.ok(
    result.errors.some((error) => /unknown scope/.test(error)),
    result.errors.join("; "),
  );
  assert.ok(
    result.errors.some((error) => /defaultInputScope/.test(error)),
    result.errors.join("; "),
  );
  assert.ok(
    result.errors.some((error) => /outputKinds must be a nonempty/.test(error)),
    result.errors.join("; "),
  );
});
