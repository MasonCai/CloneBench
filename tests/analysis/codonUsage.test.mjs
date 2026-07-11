// Golden tests for codonUsage.js.
//
// Fixture source/license: sequences are synthetic, hand-written codon strings
// for this test file (CC0/no third-party sequence content). Codon identities
// are checked against the NCBI standard genetic code (transl_table=1), already
// embedded in src/features/analysis/codonTable.js; no organism-specific codon
// frequency table or external biological database is bundled.
//
// Expected values are hand-derived:
// - fractions use complete, standard codons in the selected frame;
// - same-amino-acid fractions divide by the observed count for that amino acid;
// - GC3 is the percent of counted codons whose third base is G/C;
// - codons with N and trailing partial codons are ignored with warnings.
//
// Boundary coverage: all 64 codons, synonym frequencies, stop inclusion vs
// exclusion, RNA/lowercase normalization, frame offset, trailing bases,
// ambiguous N codons, and empty/no-complete-codon input.
import assert from "node:assert/strict";
import { test } from "node:test";

import { STANDARD_CODON_TABLE } from "../../src/features/analysis/codonTable.js";
import { codonUsage } from "../../src/features/analysis/codonUsage.js";

const CODON_ORDER = Object.keys(STANDARD_CODON_TABLE);

const byCodon = (result, codon) =>
  result.codons.find((entry) => entry.codon === codon);

const byAa = (result, aminoAcid) =>
  result.aminoAcids.find((entry) => entry.aminoAcid === aminoAcid);

test("counts codons, amino acids, synonymous fractions, and GC3 by hand", () => {
  const seq = "ATGGCTGCCGCGTTACTGTTTTTCGGAGGTTAA";
  const result = codonUsage(seq);

  assert.equal(result.reason, undefined);
  assert.equal(result.frame, 0);
  assert.equal(result.sequenceLength, 33);
  assert.equal(result.totalCodons, 11);
  assert.equal(result.countedCodons, 11);
  assert.equal(result.ambiguousCodons, 0);
  assert.equal(result.stopCodons, 1);
  assert.equal(result.trailingBases, 0);
  assert.equal(result.gc3, 45.5);
  assert.deepEqual(result.warnings, []);

  assert.equal(byCodon(result, "ATG").count, 1);
  assert.equal(byCodon(result, "ATG").fraction, 0.0909);
  assert.equal(byCodon(result, "ATG").aminoAcid, "M");
  assert.equal(byCodon(result, "GCT").count, 1);
  assert.equal(byCodon(result, "GCC").count, 1);
  assert.equal(byCodon(result, "GCG").count, 1);
  assert.equal(byCodon(result, "GCT").aminoAcidFraction, 0.3333);
  assert.equal(byCodon(result, "TTA").aminoAcidFraction, 0.5);
  assert.equal(byCodon(result, "CTG").aminoAcidFraction, 0.5);
  assert.equal(byCodon(result, "TAA").fraction, 0.0909);
  assert.equal(byCodon(result, "TAA").included, true);

  assert.equal(byAa(result, "A").count, 3);
  assert.equal(byAa(result, "A").fraction, 0.2727);
  assert.equal(byAa(result, "L").count, 2);
  assert.equal(byAa(result, "F").count, 2);
  assert.equal(byAa(result, "G").count, 2);
  assert.equal(byAa(result, "*").count, 1);
  assert.equal(byAa(result, "*").fraction, 0.0909);
});

test("all 64 standard codons appear once in the full codon panel", () => {
  const result = codonUsage(CODON_ORDER.join(""));

  assert.equal(result.codons.length, 64);
  assert.equal(result.aminoAcids.length, 21);
  assert.equal(result.totalCodons, 64);
  assert.equal(result.countedCodons, 64);
  assert.equal(result.stopCodons, 3);
  assert.equal(result.gc3, 50);
  assert.ok(result.codons.every((entry) => entry.count === 1));
  assert.equal(byAa(result, "L").count, 6);
  assert.equal(byAa(result, "M").count, 1);
  assert.equal(byAa(result, "*").count, 3);
  assert.equal(byCodon(result, "TTA").aminoAcidFraction, 0.1667);
  assert.equal(byCodon(result, "ATG").aminoAcidFraction, 1);
  assert.equal(byCodon(result, "TAA").aminoAcidFraction, 0.3333);
});

test("includeStops:false excludes stops from denominator and GC3", () => {
  const seq = "ATGGCTGCCGCGTTACTGTTTTTCGGAGGTTAA";
  const result = codonUsage(seq, { includeStops: false });

  assert.equal(result.totalCodons, 11);
  assert.equal(result.countedCodons, 10);
  assert.equal(result.stopCodons, 1);
  assert.equal(result.excludedStopCodons, 1);
  assert.equal(result.gc3, 50);
  assert.equal(byCodon(result, "TAA").count, 1);
  assert.equal(byCodon(result, "TAA").included, false);
  assert.equal(byCodon(result, "TAA").fraction, 0);
  assert.equal(byAa(result, "*").count, 1);
  assert.equal(byAa(result, "*").fraction, 0);
  assert.ok(
    result.warnings.some((warning) => /excluded 1 stop/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("normalizes RNA/lowercase/junk and respects frame with trailing bases", () => {
  const result = codonUsage("xAAUGGCUUA", { frame: -2 });

  assert.equal(result.frame, 1);
  assert.equal(result.sequenceLength, 9);
  assert.equal(result.totalCodons, 2);
  assert.equal(result.countedCodons, 2);
  assert.equal(result.trailingBases, 2);
  assert.equal(result.gc3, 50);
  assert.equal(byCodon(result, "ATG").count, 1);
  assert.equal(byCodon(result, "GCT").count, 1);
  assert.ok(
    result.warnings.some((warning) => /ignored 2 trailing/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("ambiguous codons are counted separately and never assigned silently", () => {
  const result = codonUsage("ATGNNNTAA");

  assert.equal(result.totalCodons, 3);
  assert.equal(result.countedCodons, 2);
  assert.equal(result.ambiguousCodons, 1);
  assert.equal(result.stopCodons, 1);
  assert.equal(result.gc3, 50);
  assert.equal(byCodon(result, "ATG").count, 1);
  assert.equal(byCodon(result, "TAA").count, 1);
  assert.equal(
    result.codons.reduce((sum, entry) => sum + entry.count, 0),
    2,
  );
  assert.ok(
    result.warnings.some((warning) => /ignored 1 ambiguous/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("empty or partial-only input returns all-zero tables with a reason", () => {
  const result = codonUsage("AA");

  assert.equal(result.totalCodons, 0);
  assert.equal(result.countedCodons, 0);
  assert.equal(result.trailingBases, 2);
  assert.equal(result.gc3, null);
  assert.match(result.reason, /no standard complete codons/);
  assert.equal(result.codons.length, 64);
  assert.equal(result.aminoAcids.length, 21);
  assert.ok(result.codons.every((entry) => entry.count === 0));
  assert.ok(result.aminoAcids.every((entry) => entry.count === 0));
  assert.ok(
    result.warnings.some((warning) => /no standard codons/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});
