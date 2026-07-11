// Salt-corrected nearest-neighbor melting temperature for DNA oligos.
//
// Interface contract for UI/command callers:
//   nearestNeighborTm(seq, {
//     primerConc = 0.25e-6,  // per-strand oligo concentration, mol/L
//     naConc = 0.05,         // monovalent sodium concentration, mol/L
//     mgConc = 0,            // unsupported in this Na-only model; nonzero -> null
//   }) -> number | null      // Tm in degrees Celsius, rounded to 0.1 C
//
// Model:
// - SantaLucia (1998) unified DNA/DNA nearest-neighbor thermodynamics as the
//   Biopython DNA_NN3 table: 10 Watson-Crick stack terms plus terminal A/T,
//   terminal G/C, and symmetry corrections.
// - Na+ correction: SantaLucia entropy correction used by Biopython saltcorr=5:
//     dS_salt = dS_1M_Na + 0.368 * (N - 1) * ln([Na+])
//   with [Na+] in mol/L. This implementation deliberately does NOT apply a
//   Mg2+ model yet; callers that pass mgConc > 0 get null so the UI can fall
//   back to the basic estimator instead of presenting an unverified Mg result.
// - Concentration term follows the same convention as Biopython Tm_NN for
//   equimolar oligo/oligo duplexes: non-self-complementary uses C/2, while
//   self-complementary uses C and applies the symmetry correction.
//
// Validated by tests/analysis/nnTm.test.mjs against independent Biopython 1.87
// Tm_NN outputs under the same model/conditions. Parameters are public values
// from published literature; no proprietary primer-design data is bundled.
import { normalizeSeq, reverseComplement } from "./codonTable.js";

const R = 1.987; // cal / (K mol)
const COMPLEMENT = Object.freeze({ A: "T", T: "A", C: "G", G: "C" });

export const NN_PARAMS = Object.freeze({
  init: Object.freeze({ h: 0, s: 0 }),
  terminalAT: Object.freeze({ h: 2.3, s: 4.1 }),
  terminalGC: Object.freeze({ h: 0.1, s: -2.8 }),
  symmetry: Object.freeze({ h: 0, s: -1.4 }),
  stacks: Object.freeze({
    "AA/TT": Object.freeze({ h: -7.9, s: -22.2 }),
    "AT/TA": Object.freeze({ h: -7.2, s: -20.4 }),
    "TA/AT": Object.freeze({ h: -7.2, s: -21.3 }),
    "CA/GT": Object.freeze({ h: -8.5, s: -22.7 }),
    "GT/CA": Object.freeze({ h: -8.4, s: -22.4 }),
    "CT/GA": Object.freeze({ h: -7.8, s: -21.0 }),
    "GA/CT": Object.freeze({ h: -8.2, s: -22.2 }),
    "CG/GC": Object.freeze({ h: -10.6, s: -27.2 }),
    "GC/CG": Object.freeze({ h: -9.8, s: -24.4 }),
    "GG/CC": Object.freeze({ h: -8.0, s: -19.9 }),
  }),
});

const add = (sum, term) => {
  sum.h += term.h;
  sum.s += term.s;
};

const complement = (dinuc) =>
  dinuc
    .split("")
    .map((base) => COMPLEMENT[base])
    .join("");

const stackKey = (dinuc) => `${dinuc}/${complement(dinuc)}`;
const reverseKey = (key) => key.split("").reverse().join("");

const terminalTerm = (base) => {
  if (base === "A" || base === "T") return NN_PARAMS.terminalAT;
  return NN_PARAMS.terminalGC;
};

export const nearestNeighborTm = (
  seq,
  { primerConc = 0.25e-6, naConc = 0.05, mgConc = 0 } = {},
) => {
  const s = normalizeSeq(seq);
  const n = s.length;
  if (n < 12 || n > 40) return null;
  if (s.includes("N")) return null;
  if (!Number.isFinite(primerConc) || primerConc <= 0) return null;
  if (!Number.isFinite(naConc) || naConc <= 0) return null;
  if (!Number.isFinite(mgConc) || mgConc !== 0) return null;

  const thermo = { h: NN_PARAMS.init.h, s: NN_PARAMS.init.s };
  add(thermo, terminalTerm(s[0]));
  add(thermo, terminalTerm(s[n - 1]));

  for (let i = 0; i < n - 1; i++) {
    const key = stackKey(s.slice(i, i + 2));
    const term = NN_PARAMS.stacks[key] || NN_PARAMS.stacks[reverseKey(key)];
    if (!term) return null;
    add(thermo, term);
  }

  const selfComplementary = s === reverseComplement(s);
  if (selfComplementary) add(thermo, NN_PARAMS.symmetry);

  const entropyWithSalt = thermo.s + 0.368 * (n - 1) * Math.log(naConc);
  const effectiveConc = selfComplementary ? primerConc : primerConc / 2;
  const kelvin =
    (1000 * thermo.h) / (entropyWithSalt + R * Math.log(effectiveConc));
  const tm = kelvin - 273.15;
  if (!Number.isFinite(tm)) return null;
  return Math.round(tm * 10) / 10;
};

export default nearestNeighborTm;
