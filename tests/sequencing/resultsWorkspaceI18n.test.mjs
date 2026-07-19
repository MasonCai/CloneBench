// Localization smoke tests for the sequencing results workspace.
//
// Fixture source/license: project-authored UI keys only (CC0/no sequence data).
// This protects the result-file-first surface from drifting out of bilingual
// coverage while it remains separate from the editor comparison dock.
import assert from "node:assert/strict";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const REQUIRED_KEYS = [
  "library.action.results",
  "rail.sequencing",
  "sequencingResults.title",
  "sequencingResults.subtitle",
  "sequencingResults.dataPage.title",
  "sequencingResults.dataPage.subtitle",
  "sequencingResults.taskPage.title",
  "sequencingResults.taskPage.subtitle",
  "sequencingResults.data.title",
  "sequencingResults.data.subtitle",
  "sequencingResults.data.session",
  "sequencingResults.dataTabs.label",
  "sequencingResults.dataTabs.files",
  "sequencingResults.dataTabs.samples",
  "sequencingResults.analysis.title",
  "sequencingResults.analysis.subtitle",
  "sequencingResults.analysis.topology",
  "sequencingResults.analysis.circular",
  "sequencingResults.analysis.linear",
  "sequencingResults.analysis.localEngine",
  "sequencingResults.analysis.readyTitle",
  "sequencingResults.analysis.readyBody",
  "sequencingResults.analysis.blockedTitle",
  "sequencingResults.analysis.blockedBody",
  "sequencingResults.readiness.ready",
  "sequencingResults.readiness.missing",
  "sequencingResults.action.reviewData",
  "sequencingResults.action.reanalyze",
  "sequencingResults.action.createTask",
  "sequencingResults.promotion.title",
  "sequencingResults.promotion.badge",
  "sequencingResults.promotion.body",
  "sequencingResults.promotion.desktopOnly",
  "sequencingResults.promotion.action",
  "sequencingResults.promotion.success",
  "sequencingResults.promotion.error.missing",
  "sequencingResults.promotion.error.blocked",
  "sequencingResults.promotion.error.multiple_records",
  "sequencingResults.promotion.error.review_required",
  "sequencingResults.resultTabs.label",
  "sequencingResults.resultTabs.overview",
  "sequencingResults.resultTabs.alignment",
  "sequencingResults.resultTabs.quality",
  "sequencingResults.resultTabs.variants",
  "sequencingResults.back",
  "sequencingResults.run",
  "sequencingResults.clear",
  "sequencingResults.reference",
  "sequencingResults.reads",
  "sequencingResults.chooseReference",
  "sequencingResults.chooseReads",
  "sequencingResults.file.none",
  "sequencingResults.readCount",
  "sequencingResults.localOnly",
  "sequencingResults.status.idle",
  "sequencingResults.status.running",
  "sequencingResults.status.error",
  "sequencingResults.inbox.title",
  "sequencingResults.inbox.binding",
  "sequencingResults.inbox.ready",
  "sequencingResults.inbox.review",
  "sequencingResults.inbox.differences",
  "sequencingResults.batch.title",
  "sequencingResults.batch.subtitle",
  "sequencingResults.batch.fileCount",
  "sequencingResults.batch.visibleCount",
  "sequencingResults.batch.displayCount",
  "sequencingResults.batch.search",
  "sequencingResults.batch.filter.label",
  "sequencingResults.batch.filter.all",
  "sequencingResults.batch.filter.reference",
  "sequencingResults.batch.filter.sanger",
  "sequencingResults.batch.filter.consensus",
  "sequencingResults.batch.filter.raw",
  "sequencingResults.batch.filter.attention",
  "sequencingResults.batch.sort.label",
  "sequencingResults.batch.sort.imported",
  "sequencingResults.batch.sort.name",
  "sequencingResults.batch.sort.type",
  "sequencingResults.batch.sort.size",
  "sequencingResults.batch.sort.state",
  "sequencingResults.batch.loadMore",
  "sequencingResults.batch.selected",
  "sequencingResults.batch.removeSelected",
  "sequencingResults.batch.selectVisible",
  "sequencingResults.batch.selectFile",
  "sequencingResults.batch.removeFile",
  "sequencingResults.batch.col.file",
  "sequencingResults.batch.col.type",
  "sequencingResults.batch.col.size",
  "sequencingResults.batch.col.status",
  "sequencingResults.batch.empty",
  "sequencingResults.batch.emptyHint",
  "sequencingResults.batch.noMatch",
  "sequencingResults.batch.noMatchHint",
  "sequencingResults.batch.referenceMissing",
  "sequencingResults.batch.referenceSelected",
  "sequencingResults.batch.readsMissing",
  "sequencingResults.fileRole.reference",
  "sequencingResults.fileRole.result",
  "sequencingResults.fileType.library",
  "sequencingResults.fileType.sanger",
  "sequencingResults.fileType.genbank",
  "sequencingResults.fileType.fasta",
  "sequencingResults.fileType.fastq",
  "sequencingResults.fileType.text",
  "sequencingResults.fileType.sequence",
  "sequencingResults.fileState.reference",
  "sequencingResults.fileState.queued",
  "sequencingResults.fileState.aligned",
  "sequencingResults.fileState.difference",
  "sequencingResults.fileState.review",
  "sequencingResults.nextStep.title",
  "sequencingResults.nextStep.import",
  "sequencingResults.nextStep.bind",
  "sequencingResults.nextStep.addReads",
  "sequencingResults.nextStep.run",
  "sequencingResults.nextStep.running",
  "sequencingResults.nextStep.fix",
  "sequencingResults.nextStep.reviewDifferences",
  "sequencingResults.nextStep.review",
  "sequencingResults.nextStep.saveOrOpen",
  "sequencingResults.nextStep.complete",
  "sequencingResults.suggestions.title",
  "sequencingResults.suggestions.unconfirmed",
  "sequencingResults.suggestions.session",
  "sequencingResults.suggestions.disclaimer",
  "sequencingResults.suggestions.noSuggestion",
  "sequencingResults.suggestions.unnamed",
  "sequencingResults.suggestions.role.forward",
  "sequencingResults.suggestions.role.reverse",
  "sequencingResults.suggestions.role.consensus",
  "sequencingResults.suggestions.role.unassigned",
  "sequencingResults.suggestions.ready",
  "sequencingResults.suggestions.review",
  "sequencingResults.suggestions.status.pending",
  "sequencingResults.suggestions.status.accepted",
  "sequencingResults.suggestions.status.rejected",
  "sequencingResults.suggestions.sampleName",
  "sequencingResults.suggestions.fileRole",
  "sequencingResults.suggestions.accept",
  "sequencingResults.suggestions.edit",
  "sequencingResults.suggestions.reject",
  "sequencingResults.suggestions.saveEdit",
  "sequencingResults.suggestions.cancelEdit",
  "sequencingResults.suggestions.blocked",
  "sequencingResults.suggestions.conflictCount",
  "sequencingResults.suggestions.basis",
  "sequencingResults.suggestions.confidence.high",
  "sequencingResults.suggestions.confidence.medium",
  "sequencingResults.suggestions.confidence.low",
  "sequencingResults.suggestions.confidence.none",
  "sequencingResults.sanger.title",
  "sequencingResults.sanger.recommendation",
  "sequencingResults.sanger.disclaimer",
  "sequencingResults.sanger.meanQ",
  "sequencingResults.sanger.recommendedRange",
  "sequencingResults.sanger.lowQuality",
  "sequencingResults.sanger.mixedPeaks",
  "sequencingResults.sanger.range",
  "sequencingResults.sanger.noSafeRange",
  "sequencingResults.sanger.status.ready",
  "sequencingResults.sanger.status.review",
  "sequencingResults.sanger.status.unavailable",
  "sequencingResults.sanger.status.applied",
  "sequencingResults.sanger.reviewRange",
  "sequencingResults.sanger.adjust",
  "sequencingResults.sanger.startBase",
  "sequencingResults.sanger.endBase",
  "sequencingResults.sanger.retainedCount",
  "sequencingResults.sanger.invalidRange",
  "sequencingResults.sanger.riskCount",
  "sequencingResults.sanger.acknowledge",
  "sequencingResults.sanger.restoreSuggested",
  "sequencingResults.sanger.restoreOriginal",
  "sequencingResults.sanger.cancelEdit",
  "sequencingResults.sanger.applyAndRerun",
  "sequencingResults.sanger.reanalysisError",
  "sequencingResults.metric.reference",
  "sequencingResults.metric.reads",
  "sequencingResults.metric.aligned",
  "sequencingResults.metric.coverage",
  "sequencingResults.metric.variants",
  "sequencingResults.metric.warnings",
  "sequencingResults.table.title",
  "sequencingResults.sample.local",
  "sequencingResults.col.sample",
  "sequencingResults.col.reference",
  "sequencingResults.col.verdict",
  "sequencingResults.col.coverage",
  "sequencingResults.col.reads",
  "sequencingResults.col.variants",
  "sequencingResults.col.warnings",
  "sequencingResults.col.read",
  "sequencingResults.col.status",
  "sequencingResults.col.range",
  "sequencingResults.col.identity",
  "sequencingResults.col.action",
  "sequencingResults.openInEditor",
  "sequencingResults.openInEditorDone",
  "sequencingResults.openInEditorStale",
  "sequencingResults.openInEditorError",
  "sequencingResults.reads.title",
  "sequencingResults.variants.title",
  "sequencingResults.warnings.title",
  "sequencingResults.warnings.none",
  "sequencingResults.record.title",
  "sequencingResults.record.status.ready",
  "sequencingResults.record.status.pending",
  "sequencingResults.record.source",
  "sequencingResults.record.source.results",
  "sequencingResults.record.files",
  "sequencingResults.record.evidence",
  "sequencingResults.record.evidenceValue",
  "sequencingResults.record.payload",
  "sequencingResults.record.payload.summary",
  "sequencingResults.record.rawReads",
  "sequencingResults.record.rawReads.excluded",
  "sequencingResults.record.empty",
  "sequencingResults.empty",
  "sequencingResults.error.needFiles",
  "sequencingResults.error.run",
];

test("sequencing results workspace keys exist in every supported language", () => {
  for (const key of REQUIRED_KEYS) {
    assert.equal(typeof enUS[key], "string", `missing en-US ${key}`);
    assert.equal(typeof zhCN[key], "string", `missing zh-CN ${key}`);
    assert.notEqual(enUS[key], "", `empty en-US ${key}`);
    assert.notEqual(zhCN[key], "", `empty zh-CN ${key}`);
  }
});

test("workspace copy names only the file classes currently supported", () => {
  assert.equal(enUS["sequencingResults.title"], "Sequencing");
  assert.equal(zhCN["sequencingResults.title"], "测序");
  assert.doesNotMatch(enUS["sequencingResults.subtitle"], /NGS|Nanopore/i);
  assert.doesNotMatch(zhCN["sequencingResults.subtitle"], /二代|Nanopore/i);
  assert.equal(enUS["rail.sequencing"], "Sequencing");
  assert.equal(zhCN["rail.sequencing"], "测序");

  const capabilityCopyKeys = [
    "sequencingResults.subtitle",
    "sequencingResults.step.readsHint",
    "sequencingResults.nextStep.addReads",
  ];
  for (const key of capabilityCopyKeys) {
    assert.doesNotMatch(enUS[key], /FASTQ|BAM|NGS|Nanopore/i);
    assert.doesNotMatch(zhCN[key], /FASTQ|BAM|二代|三代|Nanopore/i);
  }
});

test("sequencing results interpolation placeholders are preserved", () => {
  assert.match(enUS["sequencingResults.readCount"], /\{total\}/);
  assert.match(zhCN["sequencingResults.readCount"], /\{total\}/);
  assert.match(enUS["sequencingResults.record.evidenceValue"], /\{aligned\}/);
  assert.match(enUS["sequencingResults.record.evidenceValue"], /\{total\}/);
  assert.match(enUS["sequencingResults.record.evidenceValue"], /\{variants\}/);
  assert.match(zhCN["sequencingResults.record.evidenceValue"], /\{aligned\}/);
  assert.match(zhCN["sequencingResults.record.evidenceValue"], /\{total\}/);
  assert.match(zhCN["sequencingResults.record.evidenceValue"], /\{variants\}/);
  assert.match(enUS["sequencingResults.batch.fileCount"], /\{count\}/);
  assert.match(zhCN["sequencingResults.batch.fileCount"], /\{count\}/);
  assert.match(enUS["sequencingResults.batch.visibleCount"], /\{visible\}/);
  assert.match(enUS["sequencingResults.batch.visibleCount"], /\{total\}/);
  assert.match(zhCN["sequencingResults.batch.visibleCount"], /\{visible\}/);
  assert.match(zhCN["sequencingResults.batch.visibleCount"], /\{total\}/);
  for (const locale of [enUS, zhCN]) {
    assert.match(locale["sequencingResults.batch.displayCount"], /\{visible\}/);
    assert.match(
      locale["sequencingResults.batch.displayCount"],
      /\{matching\}/,
    );
    assert.match(locale["sequencingResults.batch.displayCount"], /\{total\}/);
    assert.match(locale["sequencingResults.batch.loadMore"], /\{count\}/);
  }
  for (const key of [
    "sequencingResults.batch.selected",
    "sequencingResults.batch.selectFile",
    "sequencingResults.batch.removeFile",
  ]) {
    const placeholder = key.endsWith("selected") ? /\{count\}/ : /\{name\}/;
    assert.match(enUS[key], placeholder);
    assert.match(zhCN[key], placeholder);
  }
  assert.match(enUS["sequencingResults.sanger.range"], /\{start\}/);
  assert.match(enUS["sequencingResults.sanger.range"], /\{end\}/);
  assert.match(zhCN["sequencingResults.sanger.range"], /\{start\}/);
  assert.match(zhCN["sequencingResults.sanger.range"], /\{end\}/);
  assert.match(enUS["sequencingResults.suggestions.fileRole"], /\{name\}/);
  assert.match(zhCN["sequencingResults.suggestions.fileRole"], /\{name\}/);
  assert.match(
    enUS["sequencingResults.suggestions.conflictCount"],
    /\{count\}/,
  );
  assert.match(
    zhCN["sequencingResults.suggestions.conflictCount"],
    /\{count\}/,
  );
  for (const key of [
    "sequencingResults.sanger.retainedCount",
    "sequencingResults.sanger.invalidRange",
    "sequencingResults.sanger.riskCount",
  ]) {
    assert.match(enUS[key], /\{count\}/);
    assert.match(zhCN[key], /\{count\}/);
  }
});
