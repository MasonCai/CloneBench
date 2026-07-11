import assert from "node:assert/strict";
import { test } from "node:test";

import {
  classifyImportMessage,
  hasLossyImportMessages,
  isUnsupportedEmblFileName,
  omitFormatControlOptions,
  shouldWarnBeforeFastaExport,
} from "../../src/features/formats/formatWarnings.js";

test("EMBL file-name guard is case-insensitive and extension-specific", () => {
  assert.equal(isUnsupportedEmblFileName("sample.embl"), true);
  assert.equal(isUnsupportedEmblFileName("sample.EMBL"), true);
  assert.equal(isUnsupportedEmblFileName("sample.embl.txt"), false);
});

test("import parser messages are classified by severity without trusting success", () => {
  assert.equal(
    classifyImportMessage("Invalid character(s) detected and removed", false),
    "warning",
  );
  assert.equal(classifyImportMessage("Error: parse failed", true), "error");
  assert.equal(
    classifyImportMessage("Error: parser recovered", false),
    "warning",
  );
  assert.equal(classifyImportMessage("Imported 1 sequence", false), "info");
  // A named lossy warning pushes "Invalid character" past the first 40 chars;
  // it must still classify as a warning (consistent with hasLossyImportMessages).
  assert.equal(
    classifyImportMessage(
      "Sequence my_long_plasmid_construct_name_v2: Invalid character(s) detected and removed: x",
      false,
    ),
    "warning",
  );
});

test("lossy import confirmation is triggered by parser cleanup warnings", () => {
  assert.equal(
    hasLossyImportMessages([
      "Invalid character(s) detected and removed from sequence",
    ]),
    true,
  );
  assert.equal(hasLossyImportMessages(["Warning: parser recovered"]), true);
  assert.equal(hasLossyImportMessages(["Imported 1 sequence"]), false);
});

test("FASTA export warning applies to lossy DNA export, not protein FASTA", () => {
  const annotatedCircular = {
    circular: true,
    features: [{ name: "feature" }],
    primers: [{ name: "primer" }],
  };
  assert.equal(shouldWarnBeforeFastaExport(annotatedCircular, {}), true);
  assert.equal(
    shouldWarnBeforeFastaExport(annotatedCircular, {
      sequenceKind: "protein",
    }),
    false,
  );
  assert.equal(shouldWarnBeforeFastaExport({ sequence: "atgc" }, {}), false);
});

test("format-only control options are not passed to bio-parser serializers", () => {
  assert.deepEqual(
    omitFormatControlOptions({ sequence: "MKT", sequenceKind: "protein" }),
    { sequence: "MKT" },
  );
});
