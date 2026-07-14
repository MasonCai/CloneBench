// Structural UI contract for the sequencing workspace modes.
//
// Fixture source/license: project-authored source assertions only (CC0; no
// sequence data). This guards the information architecture without coupling
// tests to Blueprint's generated DOM.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("sequencing workspace separates data, analysis, and results", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");

  assert.match(
    source,
    /type WorkspaceMode = "data" \| "analysis" \| "results"/,
  );
  assert.match(source, /useState<WorkspaceMode>\("data"\)/);
  assert.match(source, /role="tablist"/);
  assert.match(source, /sequencingResults\.tabs\.\$\{mode\}/);
  assert.match(source, /setActiveMode\("results"\)/);
});

test("result evidence is split into focused secondary views", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");
  const style = await read("../../src/pages/SequencingResults/style.css");

  assert.match(
    source,
    /type ResultView = "overview" \| "alignment" \| "quality" \| "variants"/,
  );
  for (const view of ["overview", "alignment", "quality", "variants"]) {
    assert.match(source, new RegExp(`\\["${view}",`));
    assert.match(style, new RegExp(`data-result-view="${view}"`));
  }
});

test("data mode separates scalable file management from sample grouping", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");
  const overview = await read(
    "../../src/pages/SequencingResults/WorkspaceOverview.tsx",
  );
  const style = await read("../../src/pages/SequencingResults/style.css");

  assert.match(source, /type DataView = "files" \| "samples"/);
  assert.match(source, /useState<DataView>\("files"\)/);
  assert.match(source, /sequencingResults\.dataTabs\.\$\{view\}/);
  assert.match(style, /data-data-view="files"/);
  assert.match(style, /data-data-view="samples"/);
  assert.match(
    overview,
    /type FileFilter = "all" \| "attention" \| "reference" \| "sanger"/,
  );
  assert.match(overview, /sequencingResults\.batch\.search/);
  assert.match(overview, /onRemoveFiles\(/);
  assert.match(overview, /selectedIds/);
});

test("mode-specific primary actions stay on their owning surfaces", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");

  assert.match(source, /activeMode === "data"/);
  assert.match(source, /activeMode === "analysis"/);
  assert.match(source, /activeMode === "results"/);
  assert.match(source, /sequencingResults\.action\.reviewData/);
  assert.match(source, /sequencingResults\.action\.reanalyze/);
});

test("sequencing method suggestions gate unsupported raw-read analysis honestly", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");

  assert.match(source, /suggestSequencingModality/);
  assert.match(source, /selectSequencingAnalysisProfile/);
  assert.match(
    source,
    /analysisProfile\.availability === ANALYSIS_AVAILABILITY\.READY/,
  );
  assert.match(
    source,
    /analysisProfile\.availability === ANALYSIS_AVAILABILITY\.PLANNED/,
  );
  assert.match(
    source,
    /sequencingResults\.method\.\$\{modality\.suggestedMethod\}/,
  );
  assert.match(source, /\.fastq,\.fq,\.gz/);
  assert.match(source, /sequencingResults\.analysis\.plannedBody/);
});

test("confirmed sample groups create independent selectable verdicts", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");
  const suggestions = await read(
    "../../src/pages/SequencingResults/SequencingSuggestions.tsx",
  );

  assert.match(source, /buildSampleAnalysisPlan/);
  assert.match(source, /samplePlan\.plans as SampleRunPlan\[\]/);
  assert.match(source, /Promise\.all/);
  assert.match(source, /sequencingResults\.samples\.matrixTitle/);
  assert.match(source, /selectSampleRun\(sample\)/);
  assert.match(suggestions, /onReviewChange\?\.\(review\)/);
});
