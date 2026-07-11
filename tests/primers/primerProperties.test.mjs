// Golden tests for primerProperties.js.
//
// Fixture source/license: all oligos are synthetic, project-authored strings
// (CC0/no third-party sequence content). Expected values are hand-derived from
// documented local engines: nearestNeighborTm, basicTm, baseComposition,
// reverseComplement, and dnaMass. No external primer database or proprietary
// calculator data is bundled.
//
// Boundary coverage: NN recommended Tm, basic-Tm fallback, RNA normalization,
// ambiguous N handling, low-complexity/homopolymer warnings, too-long oligo
// with no Tm estimate, and empty input with explicit reason.
import assert from "node:assert/strict";
import { test } from "node:test";

import { reverseComplement } from "../../src/features/analysis/codonTable.js";
import { dnaMass } from "../../src/features/analysis/dnaMass.js";
import { nearestNeighborTm } from "../../src/features/analysis/nnTm.js";
import { basicTm } from "../../src/features/analysis/primerTm.js";
import { primerProperties } from "../../src/features/primers/primerProperties.js";

test("reports NN Tm, GC, reverse complement, and ssDNA mass for a normal primer", () => {
  const seq = "GCTAGCTGACGATCGTACGCTG";
  const result = primerProperties(seq);

  assert.equal(result.reason, undefined);
  assert.equal(result.sequence, seq);
  assert.equal(result.reverseComplement, "CAGCGTACGATCGTCAGCTAGC");
  assert.equal(result.reverseComplement, reverseComplement(seq));
  assert.equal(result.length, 22);
  assert.deepEqual(result.counts, { A: 4, C: 6, G: 7, T: 5, N: 0 });
  assert.equal(result.gc, 59.1);
  assert.equal(result.tm.nearestNeighbor, 60.5);
  assert.equal(result.tm.nearestNeighbor, nearestNeighborTm(seq));
  assert.equal(result.tm.basic, 58.6);
  assert.equal(result.tm.basic, basicTm(seq));
  assert.equal(result.tm.recommended, 60.5);
  assert.equal(result.tm.method, "nearest-neighbor");
  assert.equal(result.mass.ssDa, 6813.39);
  assert.equal(result.mass.ssDa, Math.round(dnaMass(seq).ssDa * 100) / 100);
  assert.ok(
    result.warnings.some((warning) => /self-dimer/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("falls back to basic Tm for a short normalized RNA oligo", () => {
  const result = primerProperties("augcau");

  assert.equal(result.sequence, "ATGCAT");
  assert.equal(result.reverseComplement, "ATGCAT");
  assert.equal(result.length, 6);
  assert.deepEqual(result.counts, { A: 2, C: 1, G: 1, T: 2, N: 0 });
  assert.equal(result.gc, 33.3);
  assert.equal(result.tm.nearestNeighbor, null);
  assert.equal(result.tm.basic, 16);
  assert.equal(result.tm.recommended, 16);
  assert.equal(result.tm.method, "basic");
  assert.equal(result.mass.ssDa, 1853.21);
  assert.ok(
    result.warnings.some((warning) => /18-30 nt/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
  assert.ok(
    result.warnings.some((warning) => /GC content/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("keeps N visible and refuses nearest-neighbor Tm on ambiguous oligos", () => {
  const result = primerProperties("ATGCNNATGC");

  assert.equal(result.sequence, "ATGCNNATGC");
  assert.equal(result.reverseComplement, "GCATNNGCAT");
  assert.deepEqual(result.counts, { A: 2, C: 2, G: 2, T: 2, N: 2 });
  assert.equal(result.gc, 50);
  assert.equal(result.tm.nearestNeighbor, null);
  assert.equal(result.tm.basic, 24);
  assert.equal(result.tm.method, "basic");
  assert.equal(result.mass.ssDa, 3089.5);
  assert.ok(
    result.warnings.some((warning) => /contains N/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("flags low-complexity and homopolymer oligos without hiding computed values", () => {
  const result = primerProperties("AAAAATTTTTAAAAATTTTT");

  assert.equal(result.length, 20);
  assert.equal(result.gc, 0);
  assert.equal(result.tm.nearestNeighbor, 37.5);
  assert.equal(result.tm.basic, 31.3);
  assert.equal(result.mass.ssDa, 6174.1);
  assert.ok(
    result.warnings.some((warning) => /homopolymer/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
  assert.ok(
    result.warnings.some((warning) => /55-65 C/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("too-long oligos keep composition and mass but report no Tm estimate", () => {
  const result = primerProperties("A".repeat(51));

  assert.equal(result.length, 51);
  assert.equal(result.gc, 0);
  assert.equal(result.tm.nearestNeighbor, null);
  assert.equal(result.tm.basic, null);
  assert.equal(result.tm.recommended, null);
  assert.equal(result.tm.method, null);
  assert.equal(result.mass.ssDa, 15973.71);
  assert.ok(
    result.warnings.some((warning) => /no Tm estimate/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("empty input returns an explicit reason and all zero/null properties", () => {
  const result = primerProperties("");

  assert.equal(result.sequence, "");
  assert.equal(result.reverseComplement, "");
  assert.equal(result.length, 0);
  assert.deepEqual(result.counts, { A: 0, C: 0, G: 0, T: 0, N: 0 });
  assert.equal(result.gc, null);
  assert.deepEqual(result.tm, {
    nearestNeighbor: null,
    basic: null,
    recommended: null,
    method: null,
  });
  assert.deepEqual(result.mass, { ssDa: 0 });
  assert.match(result.reason, /sequence is empty/);
});
