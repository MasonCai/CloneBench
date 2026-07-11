import assert from "node:assert/strict";
import test from "node:test";

import {
  collectImportWarnings,
  formatReadRange,
  makeCoverageBins,
  noVariantMessageKey,
  variantPositionPercent,
} from "../../src/features/sequencing/ui/evidenceDisplay.js";

const resultWithReads = (reads, extra = {}) => ({
  verdict: extra.verdict ?? "PASS_WITH_WARNINGS",
  reads,
  variants: extra.variants ?? [],
  evidence: {
    referenceLength: extra.referenceLength ?? 100,
    circular: extra.circular ?? true,
    totalReads: reads.length,
    alignedReads: reads.filter((read) => read.aligned).length,
    unalignedReads: reads
      .filter((read) => !read.aligned)
      .map((read) => read.id),
    coverage: extra.coverage ?? 0,
    variantCount: extra.variants?.length ?? 0,
    variantsByType: { snv: 0, insertion: 0, deletion: 0 },
  },
  importReport: {
    blocked: false,
    reference: { blockingErrors: [], formatWarnings: [], lossy: false },
    reads: [],
  },
});

test("coverage bins do not wrap a circular read that ends exactly at the origin", () => {
  const bins = makeCoverageBins(
    resultWithReads([
      {
        id: "origin-end",
        aligned: true,
        identity: 1,
        refStart: 80,
        refEnd: 100,
        crossesOrigin: false,
        variants: [],
      },
    ]),
    10,
  );

  assert.deepEqual(bins, [
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    true,
    true,
  ]);
});

test("coverage bins split circular origin-crossing reads", () => {
  const bins = makeCoverageBins(
    resultWithReads([
      {
        id: "cross",
        aligned: true,
        identity: 1,
        refStart: 80,
        refEnd: 120,
        crossesOrigin: true,
        variants: [],
      },
    ]),
    10,
  );

  assert.deepEqual(bins, [
    true,
    true,
    false,
    false,
    false,
    false,
    false,
    false,
    true,
    true,
  ]);
});

test("read range labels circular origin and over-length reads clearly", () => {
  assert.equal(
    formatReadRange(
      { aligned: true, refStart: 80, refEnd: 100, crossesOrigin: false },
      100,
      true,
    ),
    "81-100",
  );
  assert.equal(
    formatReadRange(
      { aligned: true, refStart: 80, refEnd: 120, crossesOrigin: true },
      100,
      true,
    ),
    "81-100, 1-20",
  );
  assert.equal(
    formatReadRange(
      { aligned: true, refStart: 80, refEnd: 180, crossesOrigin: true },
      100,
      true,
    ),
    "1-100",
  );
  assert.equal(
    formatReadRange(
      { aligned: true, refStart: 80, refEnd: 100, crossesOrigin: false },
      100,
      false,
    ),
    "81-100",
  );
});

test("variant marker positions fold circular coordinates", () => {
  assert.equal(variantPositionPercent({ refPos: 100 }, 100, true), "0%");
  assert.equal(variantPositionPercent({ refPos: 50 }, 101, false), "50%");
});

test("no-variant copy is verdict-aware", () => {
  assert.equal(
    noVariantMessageKey(resultWithReads([], { verdict: "PASS" })),
    "verify.panel.noVariants.pass",
  );
  assert.equal(
    noVariantMessageKey(resultWithReads([], { verdict: "PASS_WITH_WARNINGS" })),
    "verify.panel.noVariants.warn",
  );
  assert.equal(
    noVariantMessageKey({
      ...resultWithReads([], { verdict: "PASS_WITH_WARNINGS" }),
      importReport: { blocked: true },
    }),
    "verify.panel.noVariants.blocked",
  );
});

test("import warnings preserve reference and read scopes", () => {
  const rows = collectImportWarnings({
    reference: {
      blockingErrors: ["empty reference"],
      formatWarnings: [],
      lossy: false,
    },
    reads: [
      {
        id: "read-1",
        blockingErrors: [],
        formatWarnings: ["removed invalid characters"],
        lossy: true,
        severity: "warning",
      },
      {
        id: "read-2",
        blockingErrors: [],
        formatWarnings: [],
        lossy: true,
        severity: "warning",
      },
    ],
  });

  assert.deepEqual(rows, [
    { scope: "reference", severity: "error", message: "empty reference" },
    {
      scope: "read-1",
      severity: "warning",
      message: "removed invalid characters",
    },
    {
      scope: "read-2",
      severity: "warning",
      message: "",
      messageKey: "verify.warnings.lossy",
    },
  ]);
});
