import "./CalculatorsDialog.css";

import { Dialog } from "@blueprintjs/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import * as solutionCalculators from "@/features/calculators/solutionCalculators.js";
import { langFormat } from "@/lang";

// Tools > Calculators surface. A thin UI shell over the deterministic, golden-
// tested engines in src/features/calculators/solutionCalculators.js — it parses
// inputs and renders engine output, never re-implementing any math. Each entry
// maps 1:1 to a catalog tool id so the Tools launcher can deep-link to it.

// Blueprint v3's Dialog typings omit `children`; cast as the app does elsewhere.
const DialogBox = Dialog as unknown as (props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon: string;
  className: string;
  children: ReactNode;
}) => JSX.Element;

const MASS = ["ng", "ug", "mg", "pg", "g"];
const AMOUNT = ["pmol", "nmol", "fmol", "umol", "mmol", "mol"];
const MOLAR = ["nM", "uM", "mM", "pM", "M"];
const MASS_CONC = ["ng/uL", "ug/mL", "ug/uL", "mg/mL", "ng/mL", "g/L", "mg/L"];
const VOL = ["uL", "mL", "nL", "L"];
const NUCLEIC = ["dsDNA", "ssDNA", "RNA"];

type Field =
  | {
      type: "num";
      key: string;
      label: string;
      unitKey?: string;
      units?: string[];
    }
  | { type: "unit"; key: string; label: string; units: string[] }
  | { type: "select"; key: string; label: string; options: string[] };

type EngineResult = {
  ok: boolean;
  value?: number | null;
  unit?: string;
  reason?: string;
  assumptions?: string[];
  warnings?: string[];
  diluentVolume?: { value: number; unit: string };
  molecularWeightDa?: number;
  points?: {
    step: number;
    concentration: number;
    unit: string;
    dilution: number;
  }[];
};

type Vals = Record<string, string>;

// The engines are plain JS; bind them through one permissive signature so the
// declarative call sites stay readable (and TS stops rejecting valid args that
// the JS files don't annotate). Named props (not an index signature) so they
// are not widened to `| undefined` under noUncheckedIndexedAccess.
type CalcFn = (args: Record<string, unknown>) => EngineResult;
const calc = solutionCalculators as unknown as {
  massToMoles: CalcFn;
  molesToMass: CalcFn;
  massConcentrationToMolarity: CalcFn;
  molarityToMassConcentration: CalcFn;
  solveDilution: CalcFn;
  serialDilution: CalcFn;
  od260NucleicAcidConcentration: CalcFn;
  dnaCopyNumber: CalcFn;
  ligationInsertMass: CalcFn;
};

type CalcDef = {
  id: string;
  fields: Field[];
  defaults: Vals;
  hint?: string;
  run: (v: Vals) => EngineResult;
};

// "" / undefined -> undefined so the engine sees a genuinely missing value
// (used by the dilution solver, which infers the one blank field).
const num = (v: Vals, k: string): number | undefined =>
  v[k] === undefined || v[k] === "" ? undefined : Number(v[k]);
const fmt = (n: number | null | undefined): string => {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return n.toExponential(3);
  return String(Number(n.toPrecision(4)));
};

const f = {
  mass: (key = "mass"): Field => ({
    type: "num",
    key,
    label: langFormat("calc.field.mass"),
    unitKey: `${key}Unit`,
    units: MASS,
  }),
  mw: (): Field => ({
    type: "num",
    key: "mw",
    label: langFormat("calc.field.mw"),
  }),
};

const CALCULATORS: CalcDef[] = [
  {
    id: "calculators.mass-to-moles",
    fields: [
      f.mass(),
      f.mw(),
      {
        type: "unit",
        key: "amountUnit",
        label: langFormat("calc.field.outputUnit"),
        units: AMOUNT,
      },
    ],
    defaults: { mass: "100", massUnit: "ng", mw: "660", amountUnit: "pmol" },
    run: (v) =>
      calc.massToMoles({
        mass: num(v, "mass"),
        massUnit: v.massUnit,
        molecularWeightDa: num(v, "mw"),
        amountUnit: v.amountUnit,
      }),
  },
  {
    id: "calculators.moles-to-mass",
    fields: [
      {
        type: "num",
        key: "amount",
        label: langFormat("calc.field.amount"),
        unitKey: "amountUnit",
        units: AMOUNT,
      },
      f.mw(),
      {
        type: "unit",
        key: "massUnit",
        label: langFormat("calc.field.outputUnit"),
        units: MASS,
      },
    ],
    defaults: { amount: "10", amountUnit: "pmol", mw: "660", massUnit: "ng" },
    run: (v) =>
      calc.molesToMass({
        amount: num(v, "amount"),
        amountUnit: v.amountUnit,
        molecularWeightDa: num(v, "mw"),
        massUnit: v.massUnit,
      }),
  },
  {
    id: "calculators.mass-concentration",
    fields: [
      {
        type: "num",
        key: "conc",
        label: langFormat("calc.field.massConc"),
        unitKey: "concUnit",
        units: MASS_CONC,
      },
      f.mw(),
      {
        type: "unit",
        key: "molarityUnit",
        label: langFormat("calc.field.outputUnit"),
        units: MOLAR,
      },
    ],
    defaults: { conc: "50", concUnit: "ng/uL", mw: "660", molarityUnit: "nM" },
    run: (v) =>
      calc.massConcentrationToMolarity({
        concentration: num(v, "conc"),
        concentrationUnit: v.concUnit,
        molecularWeightDa: num(v, "mw"),
        molarityUnit: v.molarityUnit,
      }),
  },
  {
    id: "calculators.molarity",
    fields: [
      {
        type: "num",
        key: "molarity",
        label: langFormat("calc.field.molarity"),
        unitKey: "molarityUnit",
        units: MOLAR,
      },
      f.mw(),
      {
        type: "unit",
        key: "concUnit",
        label: langFormat("calc.field.outputUnit"),
        units: MASS_CONC,
      },
    ],
    defaults: {
      molarity: "100",
      molarityUnit: "nM",
      mw: "660",
      concUnit: "ng/uL",
    },
    run: (v) =>
      calc.molarityToMassConcentration({
        molarity: num(v, "molarity"),
        molarityUnit: v.molarityUnit,
        molecularWeightDa: num(v, "mw"),
        concentrationUnit: v.concUnit,
      }),
  },
  {
    id: "calculators.dilution",
    hint: langFormat("calc.field.dilutionHint"),
    fields: [
      {
        type: "num",
        key: "c1",
        label: langFormat("calc.field.c1"),
        unitKey: "cUnit",
        units: [...MOLAR, ...MASS_CONC],
      },
      {
        type: "num",
        key: "v1",
        label: langFormat("calc.field.v1"),
        unitKey: "vUnit",
        units: VOL,
      },
      {
        type: "num",
        key: "c2",
        label: langFormat("calc.field.c2"),
        unitKey: "cUnit",
        units: [...MOLAR, ...MASS_CONC],
      },
      {
        type: "num",
        key: "v2",
        label: langFormat("calc.field.v2"),
        unitKey: "vUnit",
        units: VOL,
      },
    ],
    defaults: {
      c1: "100",
      v1: "",
      c2: "10",
      v2: "50",
      cUnit: "nM",
      vUnit: "uL",
    },
    run: (v) =>
      calc.solveDilution({
        c1: num(v, "c1"),
        c1Unit: v.cUnit,
        v1: num(v, "v1"),
        v1Unit: v.vUnit,
        c2: num(v, "c2"),
        c2Unit: v.cUnit,
        v2: num(v, "v2"),
        v2Unit: v.vUnit,
      }),
  },
  {
    id: "calculators.serial-dilution",
    fields: [
      {
        type: "num",
        key: "start",
        label: langFormat("calc.field.startConc"),
        unitKey: "startUnit",
        units: [...MOLAR, ...MASS_CONC],
      },
      {
        type: "num",
        key: "factor",
        label: langFormat("calc.field.dilutionFactor"),
      },
      { type: "num", key: "steps", label: langFormat("calc.field.steps") },
    ],
    defaults: { start: "1000", startUnit: "nM", factor: "10", steps: "5" },
    run: (v) =>
      calc.serialDilution({
        startConcentration: num(v, "start"),
        startUnit: v.startUnit,
        dilutionFactor: num(v, "factor"),
        steps: num(v, "steps"),
        outUnit: v.startUnit,
      }),
  },
  {
    id: "calculators.od260-nucleic-acid",
    fields: [
      {
        type: "num",
        key: "absorbance",
        label: langFormat("calc.field.absorbance"),
      },
      {
        type: "num",
        key: "dilution",
        label: langFormat("calc.field.dilutionFactor"),
      },
      { type: "num", key: "path", label: langFormat("calc.field.pathLength") },
      {
        type: "select",
        key: "nucleicAcid",
        label: langFormat("calc.field.nucleicAcid"),
        options: NUCLEIC,
      },
      {
        type: "unit",
        key: "concUnit",
        label: langFormat("calc.field.outputUnit"),
        units: MASS_CONC,
      },
    ],
    defaults: {
      absorbance: "1",
      dilution: "1",
      path: "1",
      nucleicAcid: "dsDNA",
      concUnit: "ug/mL",
    },
    run: (v) =>
      calc.od260NucleicAcidConcentration({
        absorbance: num(v, "absorbance"),
        dilutionFactor: num(v, "dilution"),
        pathLengthCm: num(v, "path"),
        nucleicAcid: v.nucleicAcid,
        concentrationUnit: v.concUnit,
      }),
  },
  {
    id: "calculators.copy-number",
    fields: [
      f.mass(),
      { type: "num", key: "length", label: langFormat("calc.field.lengthBp") },
      {
        type: "num",
        key: "daltons",
        label: langFormat("calc.field.daltonsPerBp"),
      },
    ],
    defaults: { mass: "100", massUnit: "ng", length: "5000", daltons: "660" },
    run: (v) =>
      calc.dnaCopyNumber({
        mass: num(v, "mass"),
        massUnit: v.massUnit,
        lengthBp: num(v, "length"),
        daltonsPerBp: num(v, "daltons"),
      }),
  },
  {
    id: "calculators.ligation-ratio",
    fields: [
      {
        type: "num",
        key: "vectorMass",
        label: langFormat("calc.field.vectorMass"),
        unitKey: "vectorMassUnit",
        units: MASS,
      },
      {
        type: "num",
        key: "vectorLength",
        label: langFormat("calc.field.vectorLength"),
      },
      {
        type: "num",
        key: "insertLength",
        label: langFormat("calc.field.insertLength"),
      },
      {
        type: "num",
        key: "molarRatio",
        label: langFormat("calc.field.molarRatio"),
      },
      {
        type: "unit",
        key: "insertMassUnit",
        label: langFormat("calc.field.outputUnit"),
        units: MASS,
      },
    ],
    defaults: {
      vectorMass: "50",
      vectorMassUnit: "ng",
      vectorLength: "3000",
      insertLength: "1000",
      molarRatio: "3",
      insertMassUnit: "ng",
    },
    run: (v) =>
      calc.ligationInsertMass({
        vectorMass: num(v, "vectorMass"),
        vectorMassUnit: v.vectorMassUnit,
        vectorLengthBp: num(v, "vectorLength"),
        insertLengthBp: num(v, "insertLength"),
        molarRatio: num(v, "molarRatio"),
        insertMassUnit: v.insertMassUnit,
      }),
  },
];

const FieldRow = ({
  field,
  values,
  set,
}: {
  field: Field;
  values: Vals;
  set: (key: string, value: string) => void;
}) => {
  if (field.type === "unit" || field.type === "select") {
    const options = field.type === "unit" ? field.units : field.options;
    return (
      <label className="ibf-calc__field">
        <span className="ibf-calc__field-label">{field.label}</span>
        <select
          className="ibf-calc__select"
          value={values[field.key] ?? ""}
          onChange={(e) => set(field.key, e.currentTarget.value)}
        >
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const { unitKey, units } = field;
  return (
    <label className="ibf-calc__field">
      <span className="ibf-calc__field-label">{field.label}</span>
      <div className="ibf-calc__input-row">
        <input
          className="ibf-calc__input"
          type="number"
          inputMode="decimal"
          value={values[field.key] ?? ""}
          onChange={(e) => set(field.key, e.currentTarget.value)}
        />
        {unitKey && units ? (
          <select
            className="ibf-calc__select ibf-calc__select--unit"
            value={values[unitKey] ?? ""}
            onChange={(e) => set(unitKey, e.currentTarget.value)}
          >
            {units.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : null}
      </div>
    </label>
  );
};

const ResultView = ({ result }: { result: EngineResult }) => {
  if (!result.ok) {
    return (
      <div className="ibf-calc__result ibf-calc__result--invalid">
        {result.reason ?? langFormat("calc.invalid")}
      </div>
    );
  }
  if (result.points) {
    return (
      <div className="ibf-calc__result">
        <div className="ibf-calc__table-wrap">
          <table className="ibf-calc__table">
            <thead>
              <tr>
                <th>{langFormat("calc.out.step")}</th>
                <th>{langFormat("calc.out.dilution")}</th>
                <th>{langFormat("calc.out.concentration")}</th>
              </tr>
            </thead>
            <tbody>
              {result.points.map((p) => (
                <tr key={p.step}>
                  <td>{p.step}</td>
                  <td>1:{fmt(p.dilution)}</td>
                  <td>
                    {fmt(p.concentration)} {p.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
  return (
    <div className="ibf-calc__result">
      <div className="ibf-calc__value">
        {fmt(result.value)}
        <span className="ibf-calc__value-unit">{result.unit}</span>
      </div>
      {result.diluentVolume ? (
        <div className="ibf-calc__note">
          {langFormat("calc.out.diluent")}: {fmt(result.diluentVolume.value)}{" "}
          {result.diluentVolume.unit}
        </div>
      ) : null}
      {result.molecularWeightDa ? (
        <div className="ibf-calc__note">
          {langFormat("calc.out.mw")}: {fmt(result.molecularWeightDa)} Da
        </div>
      ) : null}
      {(result.warnings ?? []).map((w) => (
        <div key={w} className="ibf-calc__note ibf-calc__note--warn">
          {w}
        </div>
      ))}
      {(result.assumptions ?? []).length ? (
        <div className="ibf-calc__assume">
          <span className="ibf-calc__assume-title">
            {langFormat("calc.out.assumptions")}
          </span>
          <ul>{result.assumptions?.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      ) : null}
    </div>
  );
};

const CalculatorsDialog = ({
  isOpen,
  onClose,
  initialTool,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialTool?: string | null;
}) => {
  const [activeId, setActiveId] = useState(CALCULATORS[0]?.id ?? "");
  const [valuesById, setValuesById] = useState<Record<string, Vals>>(() =>
    Object.fromEntries(CALCULATORS.map((c) => [c.id, { ...c.defaults }])),
  );

  // Deep-link: focus the calculator the launcher asked for, each time it opens.
  useEffect(() => {
    if (
      isOpen &&
      initialTool &&
      CALCULATORS.some((c) => c.id === initialTool)
    ) {
      setActiveId(initialTool);
    }
  }, [isOpen, initialTool]);

  const active = CALCULATORS.find((c) => c.id === activeId) ?? CALCULATORS[0];
  const values: Vals =
    (active ? valuesById[active.id] : undefined) ?? active?.defaults ?? {};
  const result = useMemo(
    () => (active ? active.run(values) : { ok: false }),
    [active, values],
  );

  // CALCULATORS is a non-empty literal, so this is unreachable — it just lets
  // TS narrow `active` to a defined value for the JSX below.
  if (!active) return null;

  const set = (key: string, value: string) =>
    setValuesById((prev) => ({
      ...prev,
      [active.id]: { ...prev[active.id], [key]: value },
    }));

  return (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("calc.title")}
      icon="calculator"
      className="ibf-calc"
    >
      <div className="ibf-calc__body">
        <nav className="ibf-calc__nav" aria-label={langFormat("calc.title")}>
          {CALCULATORS.map((c) => (
            <button
              type="button"
              key={c.id}
              className={`ibf-calc__nav-item${c.id === active.id ? " is-active" : ""}`}
              onClick={() => setActiveId(c.id)}
            >
              {langFormat(`calc.tool.${c.id.slice("calculators.".length)}`)}
            </button>
          ))}
        </nav>
        <div className="ibf-calc__panel">
          {active.hint ? (
            <div className="ibf-calc__hint">{active.hint}</div>
          ) : null}
          <div className="ibf-calc__fields">
            {active.fields.map((field) => (
              <FieldRow
                key={field.key}
                field={field}
                values={values}
                set={set}
              />
            ))}
          </div>
          <ResultView result={result} />
        </div>
      </div>
    </DialogBox>
  );
};

export default CalculatorsDialog;
