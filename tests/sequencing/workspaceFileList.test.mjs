// Project-authored metadata fixtures only (CC0); no file content is parsed.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  matchesWorkspaceFileFilter,
  sortWorkspaceRows,
  WORKSPACE_FILE_FILTER,
  WORKSPACE_FILE_SORT,
  WORKSPACE_FILE_TYPE,
  workspaceFileTypeKey,
} from "../../src/features/sequencing/workspaceFileList.js";

test("classifies compressed and uncompressed sequencing file metadata", () => {
  assert.equal(workspaceFileTypeKey("sample.ab1"), WORKSPACE_FILE_TYPE.SANGER);
  assert.equal(
    workspaceFileTypeKey("sample_R1.fastq.gz"),
    WORKSPACE_FILE_TYPE.FASTQ,
  );
  assert.equal(
    workspaceFileTypeKey("sample.fq.bgz"),
    WORKSPACE_FILE_TYPE.FASTQ,
  );
  assert.equal(
    workspaceFileTypeKey("consensus.fasta"),
    WORKSPACE_FILE_TYPE.FASTA,
  );
  assert.equal(
    workspaceFileTypeKey("delivery.gbk"),
    WORKSPACE_FILE_TYPE.GENBANK,
  );
  assert.equal(
    workspaceFileTypeKey("anything", true),
    WORKSPACE_FILE_TYPE.LIBRARY,
  );
});

test("filters reference, Sanger, raw, consensus, and attention rows", () => {
  const rows = [
    {
      id: "ref",
      reference: true,
      fileType: WORKSPACE_FILE_TYPE.LIBRARY,
      state: "reference",
    },
    {
      id: "trace",
      reference: false,
      fileType: WORKSPACE_FILE_TYPE.SANGER,
      state: "queued",
    },
    {
      id: "raw",
      reference: false,
      fileType: WORKSPACE_FILE_TYPE.FASTQ,
      state: "review",
    },
    {
      id: "consensus",
      reference: false,
      fileType: WORKSPACE_FILE_TYPE.FASTA,
      state: "difference",
    },
  ];

  const idsFor = (filter) =>
    rows
      .filter((row) => matchesWorkspaceFileFilter(row, filter))
      .map((row) => row.id);
  assert.deepEqual(idsFor(WORKSPACE_FILE_FILTER.REFERENCE), ["ref"]);
  assert.deepEqual(idsFor(WORKSPACE_FILE_FILTER.SANGER), ["trace"]);
  assert.deepEqual(idsFor(WORKSPACE_FILE_FILTER.RAW), ["raw"]);
  assert.deepEqual(idsFor(WORKSPACE_FILE_FILTER.CONSENSUS), ["consensus"]);
  assert.deepEqual(idsFor(WORKSPACE_FILE_FILTER.ATTENTION), [
    "raw",
    "consensus",
  ]);
});

test("sorts stably while keeping the reference anchored first", () => {
  const rows = [
    { id: "b", name: "sample-10", bytes: 10, reference: false },
    { id: "ref", name: "z-reference", bytes: 1, reference: true },
    { id: "a", name: "sample-2", bytes: 20, reference: false },
    { id: "same", name: "sample-2", bytes: 20, reference: false },
  ];

  assert.deepEqual(
    sortWorkspaceRows(rows, WORKSPACE_FILE_SORT.NAME).map((row) => row.id),
    ["ref", "a", "same", "b"],
  );
  assert.deepEqual(
    sortWorkspaceRows(rows, WORKSPACE_FILE_SORT.SIZE).map((row) => row.id),
    ["ref", "a", "same", "b"],
  );
  assert.deepEqual(
    sortWorkspaceRows(rows, WORKSPACE_FILE_SORT.IMPORTED).map((row) => row.id),
    ["b", "ref", "a", "same"],
  );
});
