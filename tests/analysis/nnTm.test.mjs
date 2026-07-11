// Golden tests for nearestNeighborTm (SantaLucia NN Tm).
//
// Fixture source/license:
// - Sequences are synthetic oligos written for this test, except the 28-mer
//   `CGTTCCAAAGATGTGGGCATGAGCTTAC`, which is the Biopython MeltingTemp
//   documentation example sequence.
// - Expected Tm values were generated independently with Biopython 1.87:
//     Bio.SeqUtils.MeltingTemp.Tm_NN(seq, nn_table=DNA_NN3, saltcorr=5,
//       dnac1=<nM>, dnac2=<nM>, Na=<mM>, selfcomp=<bool>)
//   DNA_NN3 is the SantaLucia/Allawi unified DNA/DNA nearest-neighbor table;
//   saltcorr=5 applies the SantaLucia 1998 entropy salt correction
//   `0.368*(N-1)*ln[Na+]`.
// - These are public literature-derived thermodynamic parameters, not bundled
//   REBASE/pLannotate/SnapGene/private content.
//
// Boundary coverage: 12-mer lower edge, 40-mer upper edge, terminal AT vs GC,
// self-complementary symmetry correction, different Na+ concentrations,
// lowercase/RNA normalization, empty/too-short/too-long, N ambiguity, and Mg2+
// unsupported-model fallback. Circular-origin/overlap coordinates are not
// applicable to a standalone oligo Tm scalar.
import assert from "node:assert/strict";
import { test } from "node:test";

import { nearestNeighborTm } from "../../src/features/analysis/nnTm.js";

const approx = (actual, expected, tolerance = 0.2) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} C of ${expected}`,
  );
};

test("matches Biopython DNA_NN3 + saltcorr=5 documentation example conditions", () => {
  // Biopython 1.87:
  // Tm_NN("CGTTCCAAAGATGTGGGCATGAGCTTAC", DNA_NN3, dnac1=25,
  //       dnac2=25, Na=50, saltcorr=5) = 60.32091949919129 C.
  approx(
    nearestNeighborTm("CGTTCCAAAGATGTGGGCATGAGCTTAC", {
      primerConc: 25e-9,
      naConc: 0.05,
    }),
    60.3,
  );
});

test("applies self-complementary symmetry correction", () => {
  // Biopython 1.87, selfcomp=True, dnac1=dnac2=250 nM, Na=50 mM:
  // Tm_NN("ATGCATGCATGCATGC") = 51.83366178963047 C.
  approx(
    nearestNeighborTm("ATGCATGCATGCATGC", {
      primerConc: 250e-9,
      naConc: 0.05,
    }),
    51.8,
  );
});

test("terminal AT and terminal GC oligos match independent references", () => {
  // Biopython 1.87, dnac1=dnac2=250 nM, Na=50 mM:
  // ATATGCGCATAT = 32.06860414559719 C (terminal AT penalty at both ends)
  // GCGCATATGCGC = 46.787831996122065 C (terminal GC at both ends)
  approx(nearestNeighborTm("ATATGCGCATAT"), 32.1);
  approx(nearestNeighborTm("GCGCATATGCGC"), 46.8);
});

test("salt concentration shifts Tm in the same direction and magnitude as Biopython", () => {
  const seq = "ATGCGTACGTTAGCGTACGA";
  // Biopython 1.87, dnac1=dnac2=250 nM, saltcorr=5:
  // Na=10 mM  -> 49.61046956117747 C
  // Na=500 mM -> 68.3851715275045 C
  approx(nearestNeighborTm(seq, { naConc: 0.01 }), 49.6);
  approx(nearestNeighborTm(seq, { naConc: 0.5 }), 68.4);
  assert.ok(
    nearestNeighborTm(seq, { naConc: 0.5 }) >
      nearestNeighborTm(seq, { naConc: 0.01 }),
  );
});

test("supports the 40-mer upper edge", () => {
  // Biopython 1.87, dnac1=dnac2=250 nM, Na=50 mM:
  // Tm_NN("ATGCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAAT") =
  // 68.17212051565531 C.
  approx(nearestNeighborTm("ATGCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAAT"), 68.2);
});

test("normalizes lowercase and RNA U before NN evaluation", () => {
  assert.equal(
    nearestNeighborTm("augcgUacgUuagcgUacga"),
    nearestNeighborTm("ATGCGTACGTTAGCGTACGA"),
  );
});

test("returns null outside the validated window or for unverified ambiguity/ions", () => {
  assert.equal(nearestNeighborTm("ATGCGTACGTA"), null); // 11 < 12
  assert.equal(nearestNeighborTm("A".repeat(41)), null); // 41 > 40
  assert.equal(nearestNeighborTm(""), null);
  assert.equal(nearestNeighborTm("ATGCGTACGTNAGCGTACGA"), null);
  assert.equal(nearestNeighborTm("ATGCGTACGTTAGCGTACGA", { naConc: 0 }), null);
  assert.equal(
    nearestNeighborTm("ATGCGTACGTTAGCGTACGA", { mgConc: 0.001 }),
    null,
  );
});
