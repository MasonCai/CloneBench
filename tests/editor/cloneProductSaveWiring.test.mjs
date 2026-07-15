// Clone product save-to-library UI contract.
//
// Fixture source/license: project-authored source wiring (CC0; no biological
// sequence data). These assertions keep every successful clone surface on the
// same provenance-rich product payload without coupling the dialog to storage.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = await readFile(
  new URL("../../src/pages/Editor/CloneToolsDialog.tsx", import.meta.url),
  "utf8",
);
const editorSource = await readFile(
  new URL("../../src/pages/Editor/index.tsx", import.meta.url),
  "utf8",
);

test("clone dialog exposes an optional save-product callback", () => {
  assert.match(
    source,
    /type CloneProductSaveHandler = \([\s\S]*\) => Promise<void> \| void;/,
  );
  assert.match(source, /onSaveProduct\?: CloneProductSaveHandler;/);
  assert.match(source, /cloneTools\.saveProductToLibrary/);
  assert.match(source, /onSaveProduct\(payload\)/);
});

test("save action blocks duplicate clicks while an async save is pending", () => {
  assert.match(source, /if \(!onSaveProduct \|\| savingRef\.current\) return;/);
  assert.match(source, /await onSaveProduct\(payload\)/);
  assert.match(source, /disabled=\{saveBusy\}/);
  assert.match(source, /aria-busy=\{saveBusy\}/);
  assert.match(source, /\{saveBusy \? "…" : ""\}/);
  assert.match(
    source,
    /finally \{[\s\S]*savingRef\.current = false;[\s\S]*setSaveBusy\(false\);/,
  );
});

test("open and save actions share the provenance-rich product builder", () => {
  assert.match(source, /const productWithContext = \(/);
  assert.match(source, /onOpenProduct\(productWithContext\(product\)\)/);
  assert.match(source, /onSaveProduct\(productWithContext\(product\)\)/);
  assert.match(source, /constructionHistory: makeConstructionHistory\(\{/);
  assert.match(source, /junctions: product\.junctions/);
  assert.match(source, /primers: primerRows/);
});

test("every rendered clone engine result receives the save action", () => {
  const renderedResults = source.match(/<EngineResultView\b/g) ?? [];
  const saveBindings =
    source.match(/onSaveProduct=\{saveProductWithContext\}/g) ?? [];
  assert.equal(renderedResults.length, 9);
  assert.equal(saveBindings.length, renderedResults.length);
});

test("failed or missing products return before product actions render", () => {
  const productCardStart = source.indexOf("const ProductCard =");
  const engineResultStart = source.indexOf("const EngineResultView =");
  const productCard = source.slice(productCardStart, engineResultStart);
  const noProductGuard = productCard.indexOf("if (!product || length == null)");
  const productActions = productCard.indexOf("<ProductActions");
  assert.ok(noProductGuard >= 0);
  assert.ok(productActions > noProductGuard);
});

test("every ambiguous product can be opened or saved with its own junction evidence", () => {
  assert.match(source, /products\.map\(\(entry, index\) =>/);
  assert.match(source, /product=\{entry\.product\}/);
  assert.match(source, /title=\{langFormat\("cloneTools\.productOption"/);
  assert.match(
    source,
    /junctions: \(product\.junctions \?\?[\s\S]*resultDetails\.junctions/,
  );
});

test("editor persists the provenance-rich clone product through the library client", () => {
  assert.match(editorSource, /const saveCloneProduct = useCallback/);
  assert.match(editorSource, /await libraryClient\.create\(\{/);
  assert.match(
    editorSource,
    /clonebenchConstruction: product\.constructionHistory/,
  );
  assert.match(editorSource, /formatOrigin: "clonebench-cloning"/);
  assert.equal(
    (
      editorSource.match(
        /onSaveProduct=\{isTauri\(\) \? saveCloneProduct : undefined\}/g,
      ) ?? []
    ).length,
    2,
  );
});

test("saved construction evidence is parsed and rendered again after reopen", async () => {
  const panelSource = await readFile(
    new URL(
      "../../src/pages/Editor/ConstructionHistoryPanel.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(editorSource, /construction\.junctions/);
  assert.match(editorSource, /construction\.warnings/);
  assert.match(editorSource, /construction\.createdAt/);
  assert.match(editorSource, /<ConstructionHistoryPanel/);
  assert.match(panelSource, /construction\.steps\.map/);
  assert.match(panelSource, /construction\.junctions\.map/);
  assert.match(panelSource, /construction\.warnings\.map/);
  assert.match(panelSource, /construction\.assumptions\.map/);
});
