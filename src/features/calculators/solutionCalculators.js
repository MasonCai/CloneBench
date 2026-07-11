// Deterministic solution calculators for Tools > Calculators.
//
// Interface contract for UI consumers:
//   massToMoles({ mass, massUnit = "ng", molecularWeightDa, amountUnit = "pmol" })
//     -> { ok, value, unit, reason? }
//   molesToMass({ amount, amountUnit = "pmol", molecularWeightDa, massUnit = "ng" })
//     -> { ok, value, unit, reason? }
//   massConcentrationToMolarity({
//     concentration, concentrationUnit = "ng/uL", molecularWeightDa,
//     molarityUnit = "nM"
//   }) -> { ok, value, unit, reason? }
//   molarityToMassConcentration({
//     molarity, molarityUnit = "nM", molecularWeightDa,
//     concentrationUnit = "ng/uL"
//   }) -> { ok, value, unit, reason? }
//   solveDilution({
//     c1, c1Unit, v1, v1Unit = "uL",
//     c2, c2Unit, v2, v2Unit = "uL",
//     outConcentrationUnit?, outVolumeUnit = "uL"
//   }) -> { ok, missing, value, unit, solved, diluentVolume?, warnings, reason? }
//   serialDilution({
//     startConcentration, startUnit = "nM", dilutionFactor, steps,
//     outUnit = startUnit
//   }) -> { ok, points, reason? }
//   dnaCopyNumber({
//     mass, massUnit = "ng", lengthBp, daltonsPerBp = 660
//   }) -> { ok, value, unit:"copies", molecularWeightDa, assumptions, reason? }
//   od260NucleicAcidConcentration({
//     absorbance, dilutionFactor = 1, pathLengthCm = 1,
//     nucleicAcid = "dsDNA", concentrationUnit = "ug/mL",
//     conversionFactorUgPerMl?
//   }) -> { ok, value, unit, correctedAbsorbance, conversionFactorUgPerMl, assumptions, reason? }
//
// Geometry/math convention:
// - Molecular weight in Da is treated as g/mol, so mol = grams / MW.
// - Concentrations are converted through SI base units: molar -> mol/L and
//   mass concentration -> g/L.
// - solveDilution applies C1 * V1 = C2 * V2 and requires exactly one of
//   c1, v1, c2, v2 to be omitted. Molar and mass-concentration units are not
//   mixed inside a single dilution calculation; use the mass/molar conversion
//   helpers first when a molecular weight is known.
// - dnaCopyNumber uses the exact SI Avogadro constant and the common average
//   dsDNA approximation 660 Da/bp by default. Callers can override
//   daltonsPerBp for explicitly documented molecule classes.
// - OD260 concentration uses the standard 1 cm path-length conventions:
//   A260=1 -> 50 ug/mL dsDNA, 33 ug/mL ssDNA, or 40 ug/mL RNA. These are
//   spectrophotometry assumptions, not sequence-specific extinction
//   coefficients, and are surfaced in the returned assumptions array.

const MASS_UNITS = Object.freeze({
  g: 1,
  mg: 1e-3,
  ug: 1e-6,
  ng: 1e-9,
  pg: 1e-12,
});

const AMOUNT_UNITS = Object.freeze({
  mol: 1,
  mmol: 1e-3,
  umol: 1e-6,
  nmol: 1e-9,
  pmol: 1e-12,
  fmol: 1e-15,
});

const VOLUME_UNITS = Object.freeze({
  L: 1,
  mL: 1e-3,
  uL: 1e-6,
  nL: 1e-9,
});

const CONCENTRATION_UNITS = Object.freeze({
  M: { kind: "molar", factor: 1 },
  mM: { kind: "molar", factor: 1e-3 },
  uM: { kind: "molar", factor: 1e-6 },
  nM: { kind: "molar", factor: 1e-9 },
  pM: { kind: "molar", factor: 1e-12 },
  "g/L": { kind: "mass", factor: 1 },
  "mg/mL": { kind: "mass", factor: 1 },
  "ug/uL": { kind: "mass", factor: 1 },
  "mg/L": { kind: "mass", factor: 1e-3 },
  "ug/mL": { kind: "mass", factor: 1e-3 },
  "ng/uL": { kind: "mass", factor: 1e-3 },
  "ng/mL": { kind: "mass", factor: 1e-6 },
});

export const AVOGADRO = 6.02214076e23;

export const OD260_CONVERSION_FACTORS_UG_PER_ML = Object.freeze({
  dsDNA: 50,
  ssDNA: 33,
  RNA: 40,
});

const UNIT_ALIASES = Object.freeze({
  ul: "uL",
  microliter: "uL",
  microliters: "uL",
  ml: "mL",
  milliliter: "mL",
  milliliters: "mL",
  l: "L",
});

const fail = (reason) => ({ ok: false, value: null, reason });

const okValue = (value, unit, extra = {}) => ({
  ok: true,
  value,
  unit,
  ...extra,
});

const normalizeUnit = (unit) => {
  const raw = String(unit ?? "")
    .trim()
    .replace(/\u00b5|\u03bc/g, "u");
  return UNIT_ALIASES[raw] ?? raw;
};

const finiteNumber = (value) =>
  typeof value === "number" && Number.isFinite(value);

const missing = (value) =>
  value === null || value === undefined || value === "";

const requirePositive = (value, label) => {
  if (!finiteNumber(value)) return `${label} must be a finite number`;
  if (value <= 0) return `${label} must be greater than 0`;
  return null;
};

const parseUnit = (unit, table, label) => {
  const normalized = normalizeUnit(unit);
  const factor = table[normalized];
  if (!factor)
    return { ok: false, reason: `unsupported ${label} unit: ${unit}` };
  return { ok: true, unit: normalized, factor };
};

const toBaseMass = (value, unit) => {
  const parsed = parseUnit(unit, MASS_UNITS, "mass");
  if (!parsed.ok) return parsed;
  return { ok: true, value: value * parsed.factor, unit: parsed.unit };
};

const fromBaseMass = (grams, unit) => {
  const parsed = parseUnit(unit, MASS_UNITS, "mass");
  if (!parsed.ok) return parsed;
  return { ok: true, value: grams / parsed.factor, unit: parsed.unit };
};

const toBaseAmount = (value, unit) => {
  const parsed = parseUnit(unit, AMOUNT_UNITS, "amount");
  if (!parsed.ok) return parsed;
  return { ok: true, value: value * parsed.factor, unit: parsed.unit };
};

const fromBaseAmount = (moles, unit) => {
  const parsed = parseUnit(unit, AMOUNT_UNITS, "amount");
  if (!parsed.ok) return parsed;
  return { ok: true, value: moles / parsed.factor, unit: parsed.unit };
};

const toBaseVolume = (value, unit) => {
  const parsed = parseUnit(unit, VOLUME_UNITS, "volume");
  if (!parsed.ok) return parsed;
  return { ok: true, value: value * parsed.factor, unit: parsed.unit };
};

const fromBaseVolume = (liters, unit) => {
  const parsed = parseUnit(unit, VOLUME_UNITS, "volume");
  if (!parsed.ok) return parsed;
  return { ok: true, value: liters / parsed.factor, unit: parsed.unit };
};

const parseConcentrationUnit = (unit) => {
  const normalized = normalizeUnit(unit);
  const entry = CONCENTRATION_UNITS[normalized];
  if (!entry)
    return { ok: false, reason: `unsupported concentration unit: ${unit}` };
  return { ok: true, unit: normalized, ...entry };
};

const toBaseConcentration = (value, unit) => {
  const parsed = parseConcentrationUnit(unit);
  if (!parsed.ok) return parsed;
  return {
    ok: true,
    value: value * parsed.factor,
    unit: parsed.unit,
    kind: parsed.kind,
  };
};

const fromBaseConcentration = (value, unit, expectedKind) => {
  const parsed = parseConcentrationUnit(unit);
  if (!parsed.ok) return parsed;
  if (expectedKind && parsed.kind !== expectedKind) {
    return {
      ok: false,
      reason: `cannot return ${expectedKind} concentration as ${parsed.kind} unit ${unit}`,
    };
  }
  return {
    ok: true,
    value: value / parsed.factor,
    unit: parsed.unit,
    kind: parsed.kind,
  };
};

export const massToMoles = ({
  mass,
  massUnit = "ng",
  molecularWeightDa,
  amountUnit = "pmol",
} = {}) => {
  const massError = requirePositive(mass, "mass");
  if (massError) return fail(massError);
  const mwError = requirePositive(molecularWeightDa, "molecularWeightDa");
  if (mwError) return fail(mwError);

  const grams = toBaseMass(mass, massUnit);
  if (!grams.ok) return fail(grams.reason);
  const amount = fromBaseAmount(grams.value / molecularWeightDa, amountUnit);
  if (!amount.ok) return fail(amount.reason);
  return okValue(amount.value, amount.unit);
};

// Ligation insert-mass calculator (a daily cloning bench calc): given a vector
// amount, the vector and insert lengths (bp), and the desired insert:vector
// MOLAR ratio, the insert mass to add is
//   m_insert = m_vector * (len_insert / len_vector) * ratio
// Mass is proportional to length at fixed molarity, so molecular weight cancels
// and no per-bp mass constant is needed. Units convert through the shared mass
// table, so the vector and output mass units may differ.
export const ligationInsertMass = ({
  vectorMass,
  vectorMassUnit = "ng",
  vectorLengthBp,
  insertLengthBp,
  molarRatio = 3,
  insertMassUnit = "ng",
} = {}) => {
  const massError = requirePositive(vectorMass, "vectorMass");
  if (massError) return fail(massError);
  const vectorLenError = requirePositive(vectorLengthBp, "vectorLengthBp");
  if (vectorLenError) return fail(vectorLenError);
  const insertLenError = requirePositive(insertLengthBp, "insertLengthBp");
  if (insertLenError) return fail(insertLenError);
  const ratioError = requirePositive(molarRatio, "molarRatio");
  if (ratioError) return fail(ratioError);

  const grams = toBaseMass(vectorMass, vectorMassUnit);
  if (!grams.ok) return fail(grams.reason);
  const insertGrams =
    (grams.value * insertLengthBp * molarRatio) / vectorLengthBp;
  const out = fromBaseMass(insertGrams, insertMassUnit);
  if (!out.ok) return fail(out.reason);
  return okValue(out.value, out.unit);
};

export const molesToMass = ({
  amount,
  amountUnit = "pmol",
  molecularWeightDa,
  massUnit = "ng",
} = {}) => {
  const amountError = requirePositive(amount, "amount");
  if (amountError) return fail(amountError);
  const mwError = requirePositive(molecularWeightDa, "molecularWeightDa");
  if (mwError) return fail(mwError);

  const moles = toBaseAmount(amount, amountUnit);
  if (!moles.ok) return fail(moles.reason);
  const mass = fromBaseMass(moles.value * molecularWeightDa, massUnit);
  if (!mass.ok) return fail(mass.reason);
  return okValue(mass.value, mass.unit);
};

export const massConcentrationToMolarity = ({
  concentration,
  concentrationUnit = "ng/uL",
  molecularWeightDa,
  molarityUnit = "nM",
} = {}) => {
  const concentrationError = requirePositive(concentration, "concentration");
  if (concentrationError) return fail(concentrationError);
  const mwError = requirePositive(molecularWeightDa, "molecularWeightDa");
  if (mwError) return fail(mwError);

  const massConc = toBaseConcentration(concentration, concentrationUnit);
  if (!massConc.ok) return fail(massConc.reason);
  if (massConc.kind !== "mass") {
    return fail(`expected a mass concentration unit, got ${concentrationUnit}`);
  }
  const molarity = fromBaseConcentration(
    massConc.value / molecularWeightDa,
    molarityUnit,
    "molar",
  );
  if (!molarity.ok) return fail(molarity.reason);
  return okValue(molarity.value, molarity.unit);
};

export const molarityToMassConcentration = ({
  molarity,
  molarityUnit = "nM",
  molecularWeightDa,
  concentrationUnit = "ng/uL",
} = {}) => {
  const molarityError = requirePositive(molarity, "molarity");
  if (molarityError) return fail(molarityError);
  const mwError = requirePositive(molecularWeightDa, "molecularWeightDa");
  if (mwError) return fail(mwError);

  const molarConc = toBaseConcentration(molarity, molarityUnit);
  if (!molarConc.ok) return fail(molarConc.reason);
  if (molarConc.kind !== "molar") {
    return fail(`expected a molar concentration unit, got ${molarityUnit}`);
  }
  const massConc = fromBaseConcentration(
    molarConc.value * molecularWeightDa,
    concentrationUnit,
    "mass",
  );
  if (!massConc.ok) return fail(massConc.reason);
  return okValue(massConc.value, massConc.unit);
};

export const dnaCopyNumber = ({
  mass,
  massUnit = "ng",
  lengthBp,
  daltonsPerBp = 660,
} = {}) => {
  const massError = requirePositive(mass, "mass");
  if (massError) return fail(massError);
  const lengthError = requirePositive(lengthBp, "lengthBp");
  if (lengthError) return fail(lengthError);
  const daltonsError = requirePositive(daltonsPerBp, "daltonsPerBp");
  if (daltonsError) return fail(daltonsError);

  const grams = toBaseMass(mass, massUnit);
  if (!grams.ok) return fail(grams.reason);
  const molecularWeightDa = lengthBp * daltonsPerBp;
  const copies = (grams.value / molecularWeightDa) * AVOGADRO;

  if (!Number.isFinite(copies)) {
    return fail("could not calculate copy number from the provided values");
  }

  return okValue(copies, "copies", {
    molecularWeightDa,
    assumptions: [
      `molecular weight estimated as lengthBp * ${daltonsPerBp} Da/bp`,
      "Avogadro constant 6.02214076e23 mol^-1",
    ],
  });
};

export const od260NucleicAcidConcentration = ({
  absorbance,
  dilutionFactor = 1,
  pathLengthCm = 1,
  nucleicAcid = "dsDNA",
  concentrationUnit = "ug/mL",
  conversionFactorUgPerMl,
} = {}) => {
  const absorbanceError = requirePositive(absorbance, "absorbance");
  if (absorbanceError) return fail(absorbanceError);
  const dilutionError = requirePositive(dilutionFactor, "dilutionFactor");
  if (dilutionError) return fail(dilutionError);
  const pathError = requirePositive(pathLengthCm, "pathLengthCm");
  if (pathError) return fail(pathError);

  const factor =
    conversionFactorUgPerMl ?? OD260_CONVERSION_FACTORS_UG_PER_ML[nucleicAcid];
  const factorError = requirePositive(factor, "conversionFactorUgPerMl");
  if (factorError) {
    return fail(
      conversionFactorUgPerMl === undefined
        ? `unsupported nucleicAcid: ${nucleicAcid}`
        : factorError,
    );
  }

  const correctedAbsorbance = (absorbance * dilutionFactor) / pathLengthCm;
  const ugPerMl = correctedAbsorbance * factor;
  const baseMassConcentration = ugPerMl * CONCENTRATION_UNITS["ug/mL"].factor;
  const concentration = fromBaseConcentration(
    baseMassConcentration,
    concentrationUnit,
    "mass",
  );
  if (!concentration.ok) return fail(concentration.reason);

  return okValue(concentration.value, concentration.unit, {
    correctedAbsorbance,
    conversionFactorUgPerMl: factor,
    assumptions: [
      "OD260 factors assume a 1 cm path length before pathLengthCm correction",
      "default factors: dsDNA 50 ug/mL, ssDNA 33 ug/mL, RNA 40 ug/mL per A260",
      "sequence-specific extinction coefficients are not applied",
    ],
  });
};

const concentrationUnitFor = (primary, fallback) => primary ?? fallback ?? "nM";
const volumeUnitFor = (primary, fallback) => primary ?? fallback ?? "uL";

const requireCompatibleConcentrations = (items) => {
  const parsed = [];
  for (const item of items) {
    if (missing(item.value)) continue;
    const valueError = requirePositive(item.value, item.label);
    if (valueError) return { ok: false, reason: valueError };
    const base = toBaseConcentration(item.value, item.unit);
    if (!base.ok) return { ok: false, reason: base.reason };
    parsed.push({ ...item, ...base });
  }
  const kinds = new Set(parsed.map((item) => item.kind));
  if (kinds.size > 1) {
    return {
      ok: false,
      reason: "cannot mix molar and mass concentration units in one dilution",
    };
  }
  return { ok: true, kind: parsed[0]?.kind ?? null, parsed };
};

export const solveDilution = ({
  c1,
  c1Unit,
  v1,
  v1Unit = "uL",
  c2,
  c2Unit,
  v2,
  v2Unit = "uL",
  outConcentrationUnit,
  outVolumeUnit = "uL",
} = {}) => {
  const fields = { c1, v1, c2, v2 };
  const missingFields = Object.entries(fields)
    .filter(([, value]) => missing(value))
    .map(([key]) => key);
  if (missingFields.length !== 1) {
    return {
      ...fail("provide exactly three of c1, v1, c2, and v2"),
      missing: missingFields,
      warnings: [],
    };
  }
  const missingField = missingFields[0];

  const c1ResolvedUnit = concentrationUnitFor(c1Unit, c2Unit);
  const c2ResolvedUnit = concentrationUnitFor(c2Unit, c1Unit);
  const v1ResolvedUnit = volumeUnitFor(v1Unit, v2Unit);
  const v2ResolvedUnit = volumeUnitFor(v2Unit, v1Unit);

  const concentrations = requireCompatibleConcentrations([
    { label: "c1", value: c1, unit: c1ResolvedUnit },
    { label: "c2", value: c2, unit: c2ResolvedUnit },
  ]);
  if (!concentrations.ok) {
    return {
      ...fail(concentrations.reason),
      missing: missingField,
      warnings: [],
    };
  }

  const volumes = [];
  for (const item of [
    { label: "v1", value: v1, unit: v1ResolvedUnit },
    { label: "v2", value: v2, unit: v2ResolvedUnit },
  ]) {
    if (missing(item.value)) continue;
    const valueError = requirePositive(item.value, item.label);
    if (valueError)
      return { ...fail(valueError), missing: missingField, warnings: [] };
    const base = toBaseVolume(item.value, item.unit);
    if (!base.ok)
      return { ...fail(base.reason), missing: missingField, warnings: [] };
    volumes.push({ ...item, ...base });
  }

  const concentrationKind = concentrations.kind;
  const outputConcentrationUnit =
    outConcentrationUnit ??
    (missingField === "c1" ? c1ResolvedUnit : c2ResolvedUnit);
  const outputVolumeUnit =
    outVolumeUnit ?? (missingField === "v1" ? v1ResolvedUnit : v2ResolvedUnit);
  const base = {
    c1: concentrations.parsed.find((item) => item.label === "c1")?.value,
    c2: concentrations.parsed.find((item) => item.label === "c2")?.value,
    v1: volumes.find((item) => item.label === "v1")?.value,
    v2: volumes.find((item) => item.label === "v2")?.value,
  };

  if (missingField === "c1") base.c1 = (base.c2 * base.v2) / base.v1;
  if (missingField === "v1") base.v1 = (base.c2 * base.v2) / base.c1;
  if (missingField === "c2") base.c2 = (base.c1 * base.v1) / base.v2;
  if (missingField === "v2") base.v2 = (base.c1 * base.v1) / base.c2;

  if (!finiteNumber(base[missingField]) || base[missingField] <= 0) {
    return {
      ...fail(`could not solve ${missingField} from the provided values`),
      missing: missingField,
      warnings: [],
    };
  }

  const solved = {
    c1: fromBaseConcentration(base.c1, c1ResolvedUnit, concentrationKind),
    v1: fromBaseVolume(base.v1, v1ResolvedUnit),
    c2: fromBaseConcentration(base.c2, c2ResolvedUnit, concentrationKind),
    v2: fromBaseVolume(base.v2, v2ResolvedUnit),
  };
  for (const [key, result] of Object.entries(solved)) {
    if (!result.ok) {
      return { ...fail(result.reason), missing: key, warnings: [] };
    }
  }

  const output = missingField.startsWith("c")
    ? fromBaseConcentration(
        base[missingField],
        outputConcentrationUnit,
        concentrationKind,
      )
    : fromBaseVolume(base[missingField], outputVolumeUnit);
  if (!output.ok) {
    return { ...fail(output.reason), missing: missingField, warnings: [] };
  }

  const warnings = [];
  const diluentBase = base.v2 - base.v1;
  const diluent = fromBaseVolume(diluentBase, outputVolumeUnit);
  if (!diluent.ok) {
    return { ...fail(diluent.reason), missing: missingField, warnings: [] };
  }
  if (diluentBase < 0) {
    warnings.push("stock volume exceeds final volume; this is not a dilution");
  }

  return okValue(output.value, output.unit, {
    missing: missingField,
    solved: {
      c1: { value: solved.c1.value, unit: solved.c1.unit },
      v1: { value: solved.v1.value, unit: solved.v1.unit },
      c2: { value: solved.c2.value, unit: solved.c2.unit },
      v2: { value: solved.v2.value, unit: solved.v2.unit },
    },
    diluentVolume: { value: diluent.value, unit: diluent.unit },
    warnings,
  });
};

export const serialDilution = ({
  startConcentration,
  startUnit = "nM",
  dilutionFactor,
  steps,
  outUnit = startUnit,
} = {}) => {
  const concentrationError = requirePositive(
    startConcentration,
    "startConcentration",
  );
  if (concentrationError) return { ...fail(concentrationError), points: [] };
  const factorError = requirePositive(dilutionFactor, "dilutionFactor");
  if (factorError) return { ...fail(factorError), points: [] };
  if (dilutionFactor <= 1) {
    return { ...fail("dilutionFactor must be greater than 1"), points: [] };
  }
  if (!Number.isInteger(steps) || steps < 1) {
    return { ...fail("steps must be a positive integer"), points: [] };
  }

  const start = toBaseConcentration(startConcentration, startUnit);
  if (!start.ok) return { ...fail(start.reason), points: [] };
  const outputUnit = parseConcentrationUnit(outUnit);
  if (!outputUnit.ok) return { ...fail(outputUnit.reason), points: [] };
  if (outputUnit.kind !== start.kind) {
    return {
      ...fail(
        `cannot return ${start.kind} concentration as ${outputUnit.kind} unit ${outUnit}`,
      ),
      points: [],
    };
  }

  const points = [];
  for (let step = 0; step <= steps; step += 1) {
    const baseValue = start.value / dilutionFactor ** step;
    const converted = fromBaseConcentration(
      baseValue,
      outputUnit.unit,
      start.kind,
    );
    if (!converted.ok) return { ...fail(converted.reason), points: [] };
    points.push({
      step,
      concentration: converted.value,
      unit: converted.unit,
      dilution: dilutionFactor ** step,
    });
  }

  return { ok: true, points };
};
