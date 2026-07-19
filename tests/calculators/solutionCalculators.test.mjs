// Golden tests for solutionCalculators.js.
//
// Fixture source/license: all examples are synthetic hand-calculated SI unit
// conversions for this test file (CC0/no third-party biological sequence or
// parameter data). No REBASE-derived enzyme data, pLannotate output, SnapGene
// private content, Apple font, or external concentration table is bundled.
//
// Expected values:
// - Da is g/mol, so 660 ng of a 660,000 Da molecule is exactly 1 pmol.
// - 66 ng/uL is 0.066 g/L; divided by 66,000 g/mol gives 1 uM.
// - dilution uses C1V1 = C2V2 after converting concentrations and volumes to
//   base SI units.
// - DNA copy number uses the exact SI Avogadro constant, 6.02214076e23 mol^-1.
//   For 1 ng of 1000 bp dsDNA at the documented 660 Da/bp approximation:
//   1e-9 g / 660000 g/mol * N_A = 9.124455696969697e8 copies.
// - OD260 uses common public spectrophotometry assumptions: A260=1 at 1 cm path
//   length equals 50 ug/mL dsDNA, 33 ug/mL ssDNA, or 40 ug/mL RNA. These are
//   not sequence-specific extinction coefficients.
//
// Boundary coverage: mass/amount conversion, mass concentration/molarity
// conversion, dilution solving each value class, unit aliases, serial dilution,
// DNA copy number, OD260 path-length/dilution/unit conversion, incompatible
// unit rejection, invalid input rejection, and no NaN success paths.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  dnaCopyNumber,
  ligationInsertMass,
  massConcentrationToMolarity,
  massToMoles,
  molarityToMassConcentration,
  molesToMass,
  od260NucleicAcidConcentration,
  serialDilution,
  solveDilution,
} from "../../src/features/calculators/solutionCalculators.js";
import { loadGolden, loadSynthetic } from "../corpus/loadCorpus.mjs";

const approx = (actual, expected, tolerance = 1e-9) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} ~= ${expected}`,
  );
};

const assertFiniteSuccess = (result) => {
  assert.equal(result.ok, true, result.reason);
  if ("value" in result) assert.equal(Number.isFinite(result.value), true);
};
const ligationFixture = loadSynthetic("ligation-insert-mass-001");
const ligationGolden = loadGolden("ligation-insert-mass-001");

test("converts mass to amount using molecular weight in Da as g/mol", () => {
  const result = massToMoles({
    mass: 660,
    massUnit: "ng",
    molecularWeightDa: 660000,
    amountUnit: "pmol",
  });

  assertFiniteSuccess(result);
  approx(result.value, 1);
  assert.equal(result.unit, "pmol");
});

test("converts amount back to mass across unit prefixes", () => {
  const result = molesToMass({
    amount: 2,
    amountUnit: "pmol",
    molecularWeightDa: 330000,
    massUnit: "ng",
  });

  assertFiniteSuccess(result);
  approx(result.value, 660);
  assert.equal(result.unit, "ng");
});

test("converts mass concentration to molarity", () => {
  const result = massConcentrationToMolarity({
    concentration: 66,
    concentrationUnit: "ng/uL",
    molecularWeightDa: 66000,
    molarityUnit: "uM",
  });

  assertFiniteSuccess(result);
  approx(result.value, 1);
  assert.equal(result.unit, "uM");
});

test("converts molarity to mass concentration", () => {
  const result = molarityToMassConcentration({
    molarity: 0.5,
    molarityUnit: "uM",
    molecularWeightDa: 100000,
    concentrationUnit: "ng/uL",
  });

  assertFiniteSuccess(result);
  approx(result.value, 50);
  assert.equal(result.unit, "ng/uL");
});

test("solves stock volume and reports diluent volume", () => {
  const result = solveDilution({
    c1: 100,
    c1Unit: "uM",
    c2: 10,
    c2Unit: "uM",
    v2: 50,
    v2Unit: "uL",
  });

  assertFiniteSuccess(result);
  assert.equal(result.missing, "v1");
  approx(result.value, 5);
  assert.equal(result.unit, "uL");
  approx(result.diluentVolume.value, 45);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.solved, {
    c1: { value: 100, unit: "uM" },
    v1: { value: 5, unit: "uL" },
    c2: { value: 10, unit: "uM" },
    v2: { value: 50, unit: "uL" },
  });
});

test("solves final concentration with mixed compatible prefixes", () => {
  const result = solveDilution({
    c1: 2,
    c1Unit: "mM",
    v1: 10,
    v1Unit: "uL",
    v2: 100,
    v2Unit: "uL",
    c2Unit: "uM",
  });

  assertFiniteSuccess(result);
  assert.equal(result.missing, "c2");
  approx(result.value, 200);
  assert.equal(result.unit, "uM");
  approx(result.solved.c2.value, 200);
});

test("solves final volume and warns when it is not a dilution", () => {
  const result = solveDilution({
    c1: 10,
    c1Unit: "nM",
    v1: 10,
    v1Unit: "uL",
    c2: 100,
    c2Unit: "nM",
  });

  assertFiniteSuccess(result);
  assert.equal(result.missing, "v2");
  approx(result.value, 1);
  assert.deepEqual(result.warnings, [
    "stock volume exceeds final volume; this is not a dilution",
  ]);
  approx(result.diluentVolume.value, -9);
});

test("solves stock concentration for mass concentration units", () => {
  const result = solveDilution({
    v1: 2,
    v1Unit: "uL",
    c2: 5,
    c2Unit: "ng/uL",
    v2: 20,
    v2Unit: "uL",
    c1Unit: "ng/uL",
  });

  assertFiniteSuccess(result);
  assert.equal(result.missing, "c1");
  approx(result.value, 50);
  assert.equal(result.unit, "ng/uL");
});

test("supports serial dilution with step zero and deterministic dilution labels", () => {
  const result = serialDilution({
    startConcentration: 1000,
    startUnit: "nM",
    dilutionFactor: 10,
    steps: 4,
    outUnit: "nM",
  });

  assert.equal(result.ok, true, result.reason);
  const expected = [
    { step: 0, concentration: 1000, unit: "nM", dilution: 1 },
    { step: 1, concentration: 100, unit: "nM", dilution: 10 },
    { step: 2, concentration: 10, unit: "nM", dilution: 100 },
    { step: 3, concentration: 1, unit: "nM", dilution: 1000 },
    { step: 4, concentration: 0.1, unit: "nM", dilution: 10000 },
  ];
  assert.equal(result.points.length, expected.length);
  for (const [idx, point] of result.points.entries()) {
    assert.equal(point.step, expected[idx].step);
    approx(point.concentration, expected[idx].concentration);
    assert.equal(point.unit, expected[idx].unit);
    assert.equal(point.dilution, expected[idx].dilution);
  }
});

test("calculates dsDNA copy number from mass and length", () => {
  const result = dnaCopyNumber({
    mass: 1,
    massUnit: "ng",
    lengthBp: 1000,
  });

  assertFiniteSuccess(result);
  approx(result.value, 9.124455696969697e8, 1e-3);
  assert.equal(result.unit, "copies");
  assert.equal(result.molecularWeightDa, 660000);
  assert.ok(
    result.assumptions.some((assumption) => /660 Da\/bp/.test(assumption)),
  );
});

test("copy number supports unit prefixes and caller-documented Da per base", () => {
  const result = dnaCopyNumber({
    mass: 0.33,
    massUnit: "ug",
    lengthBp: 1000,
    daltonsPerBp: 330,
  });

  assertFiniteSuccess(result);
  approx(result.value, 6.02214076e11, 1e-3);
  assert.equal(result.molecularWeightDa, 330000);
});

test("OD260 concentration uses dsDNA defaults with dilution and path correction", () => {
  const result = od260NucleicAcidConcentration({
    absorbance: 0.5,
    dilutionFactor: 10,
    pathLengthCm: 0.5,
    nucleicAcid: "dsDNA",
    concentrationUnit: "ng/uL",
  });

  assertFiniteSuccess(result);
  approx(result.correctedAbsorbance, 10);
  approx(result.value, 500);
  assert.equal(result.unit, "ng/uL");
  assert.equal(result.conversionFactorUgPerMl, 50);
});

test("OD260 supports ssDNA, RNA, and custom conversion factors", () => {
  const ss = od260NucleicAcidConcentration({
    absorbance: 1,
    nucleicAcid: "ssDNA",
  });
  const rna = od260NucleicAcidConcentration({
    absorbance: 0.2,
    dilutionFactor: 5,
    nucleicAcid: "RNA",
  });
  const custom = od260NucleicAcidConcentration({
    absorbance: 2,
    nucleicAcid: "custom-oligo",
    conversionFactorUgPerMl: 25,
    concentrationUnit: "mg/L",
  });

  assertFiniteSuccess(ss);
  assertFiniteSuccess(rna);
  assertFiniteSuccess(custom);
  approx(ss.value, 33);
  assert.equal(ss.unit, "ug/mL");
  approx(rna.value, 40);
  assert.equal(rna.unit, "ug/mL");
  approx(custom.value, 50);
  assert.equal(custom.unit, "mg/L");
});

test("rejects incompatible concentration units instead of silently converting", () => {
  const result = solveDilution({
    c1: 100,
    c1Unit: "uM",
    v1: 1,
    v1Unit: "uL",
    c2: 10,
    c2Unit: "ng/uL",
  });

  assert.equal(result.ok, false);
  assert.match(result.reason, /cannot mix molar and mass/);
});

test("rejects invalid arity, unsupported units, and nonpositive values", () => {
  assert.match(solveDilution({ c1: 1, v1: 1 }).reason, /provide exactly three/);
  assert.match(
    massToMoles({ mass: 1, massUnit: "stone", molecularWeightDa: 1 }).reason,
    /unsupported mass unit/,
  );
  assert.match(
    molesToMass({ amount: 0, molecularWeightDa: 1 }).reason,
    /amount must be greater than 0/,
  );
  assert.match(
    serialDilution({
      startConcentration: 1,
      dilutionFactor: 1,
      steps: 3,
    }).reason,
    /dilutionFactor must be greater than 1/,
  );
  assert.match(
    dnaCopyNumber({ mass: 1, lengthBp: 0 }).reason,
    /lengthBp must be greater than 0/,
  );
  assert.match(
    od260NucleicAcidConcentration({ absorbance: 1, nucleicAcid: "protein" })
      .reason,
    /unsupported nucleicAcid/,
  );
  assert.match(
    od260NucleicAcidConcentration({
      absorbance: 1,
      concentrationUnit: "nM",
    }).reason,
    /cannot return mass concentration as molar unit/,
  );
});

test("ligation insert mass scales by length ratio and molar ratio", () => {
  // insert = vector_mass * (insert_len / vector_len) * ratio.
  // 3:1 with insert one third the vector length -> equal mass.
  const equal = ligationInsertMass({
    vectorMass: 50,
    vectorMassUnit: "ng",
    vectorLengthBp: 3000,
    insertLengthBp: 1000,
    molarRatio: 3,
    insertMassUnit: "ng",
  });
  assertFiniteSuccess(equal);
  approx(equal.value, 50);
  assert.equal(equal.unit, "ng");

  // Half the insert length -> half the mass.
  const half = ligationInsertMass({
    vectorMass: 50,
    vectorMassUnit: "ng",
    vectorLengthBp: 3000,
    insertLengthBp: 500,
    molarRatio: 3,
    insertMassUnit: "ng",
  });
  assertFiniteSuccess(half);
  approx(half.value, 25);

  // Mass units convert independently: 1 ug vector, 3:1, insert 1/3 length -> 1 ug.
  const ug = ligationInsertMass({
    vectorMass: 1,
    vectorMassUnit: "ug",
    vectorLengthBp: 3000,
    insertLengthBp: 1000,
    molarRatio: 3,
    insertMassUnit: "ug",
  });
  assertFiniteSuccess(ug);
  approx(ug.value, 1);
});

test("ligation insert mass matches committed synthetic golden cases", () => {
  for (const testCase of ligationFixture.cases) {
    const expected = ligationGolden.cases[testCase.id];
    assert.ok(expected, `missing golden for ${testCase.id}`);
    const result = ligationInsertMass(testCase.input);
    assertFiniteSuccess(result);
    approx(result.value, expected.value);
    assert.equal(result.unit, expected.unit);
  }
});

test("ligation insert mass rejects non-positive inputs", () => {
  const bad = [
    {
      vectorMass: 0,
      vectorLengthBp: 3000,
      insertLengthBp: 1000,
      molarRatio: 3,
    },
    { vectorMass: 50, vectorLengthBp: 0, insertLengthBp: 1000, molarRatio: 3 },
    {
      vectorMass: 50,
      vectorLengthBp: 3000,
      insertLengthBp: 1000,
      molarRatio: -1,
    },
  ];
  for (const input of bad) {
    assert.equal(ligationInsertMass(input).ok, false);
  }
});
