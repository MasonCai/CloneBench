// Structural UI contract for the sequencing workspace modes.
//
// Fixture source/license: project-authored source assertions only (CC0; no
// sequence data). This guards the information architecture without coupling
// tests to Blueprint's generated DOM.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("sequencing data and task surfaces use separate routes and DOM branches", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");
  const style = await read("../../src/pages/SequencingResults/style.css");

  assert.match(source, /type SequencingSurface = "data" \| "task"/);
  assert.match(source, /surface === "data"/);
  assert.match(source, /surface === "task" && taskView === "setup"/);
  assert.match(source, /surface === "task" && taskView === "results"/);
  assert.match(source, /history\.push\("\/tasks\/new\/sequencing"/);
  assert.match(source, /history\.push\("\/data\/sequencing"/);
  assert.doesNotMatch(source, /is-mode-\$\{/);
  assert.doesNotMatch(style, /\.is-mode-(?:data|analysis|results)/);
});

test("result evidence is split into focused secondary views", async () => {
  const results = await read(
    "../../src/pages/SequencingResults/SequencingTaskResults.tsx",
  );
  const style = await read("../../src/pages/SequencingResults/style.css");

  assert.match(
    results,
    /export type ResultView = "overview" \| "alignment" \| "quality" \| "variants"/,
  );
  for (const view of ["overview", "alignment", "quality", "variants"]) {
    assert.match(results, new RegExp(`\\["${view}",`));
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
  assert.match(overview, /\| "consensus"/);
  assert.match(overview, /\| "raw"/);
  assert.match(overview, /WORKSPACE_FILE_SORT\.NAME/);
  assert.match(
    overview,
    /const \[visibleLimit, setVisibleLimit\] = useState\(100\)/,
  );
  assert.match(
    overview,
    /displayedRows = filteredRows\.slice\(0, visibleLimit\)/,
  );
  assert.match(overview, /sequencingResults\.batch\.search/);
  assert.match(overview, /onRemoveFiles\(/);
  assert.match(overview, /selectedIds/);
});

test("surface-specific primary actions stay on their owning routes", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");

  assert.match(source, /sequencingResults\.action\.createTask/);
  assert.match(source, /sequencingResults\.action\.reviewData/);
  assert.match(source, /sequencingResults\.action\.reanalyze/);
  assert.match(source, /sequencingDraft/);
});

test("sequencing method suggestions gate unsupported raw-read analysis honestly", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");
  const intake = await read(
    "../../src/pages/SequencingResults/SequencingDataIntake.tsx",
  );
  const setup = await read(
    "../../src/pages/SequencingResults/SequencingTaskSetup.tsx",
  );

  assert.match(source, /suggestSequencingModality/);
  assert.match(source, /selectSequencingAnalysisProfile/);
  assert.match(source, /analysisParameters:[\s\S]*method: selectedMethod/);
  assert.match(
    source,
    /analysisProfile\.availability === ANALYSIS_AVAILABILITY\.READY/,
  );
  assert.match(
    source,
    /analysisProfile\.availability === ANALYSIS_AVAILABILITY\.PLANNED/,
  );
  assert.match(
    intake,
    /sequencingResults\.method\.\$\{modality\.suggestedMethod\}/,
  );
  assert.match(intake, /\.fastq,\.fq,\.gz/);
  assert.match(setup, /sequencingResults\.analysis\.plannedBody/);
});

test("confirmed sample groups create independent selectable verdicts", async () => {
  const source = await read("../../src/pages/SequencingResults/index.tsx");
  const results = await read(
    "../../src/pages/SequencingResults/SequencingTaskResults.tsx",
  );
  const suggestions = await read(
    "../../src/pages/SequencingResults/SequencingSuggestions.tsx",
  );

  assert.match(source, /buildSampleAnalysisPlan/);
  assert.match(source, /samplePlan\.plans as SampleRunPlan\[\]/);
  assert.match(source, /Promise\.all/);
  assert.match(results, /sequencingResults\.samples\.matrixTitle/);
  assert.match(results, /onSampleSelect\(sample\)/);
  assert.match(source, /onSampleSelect=\{selectSampleRun\}/);
  assert.match(suggestions, /onReviewChange\?\.\(review\)/);
});
