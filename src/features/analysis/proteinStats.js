// Protein property analysis (Roadmap analysis layer). Pure, self-contained
// functions over a one-letter amino-acid string (e.g. the output of
// translate()), with documented, standard published constants so every result
// is golden-testable against an independent source of truth.
//
// Deliberately self-contained (no imports from src/features/sequencing/) so it
// builds and tests in isolation. Stop codons ("*") and unknown residues ("X")
// are ignored by the quantitative measures (they carry no defined mass/charge).

// Average residue masses, g/mol (Expasy / standard average isotopic masses).
const RESIDUE_MASS = {
  A: 71.0788,
  R: 156.1875,
  N: 114.1038,
  D: 115.0886,
  C: 103.1388,
  E: 129.1155,
  Q: 128.1307,
  G: 57.0519,
  H: 137.1411,
  I: 113.1594,
  L: 113.1594,
  K: 128.1741,
  M: 131.1926,
  F: 147.1766,
  P: 97.1167,
  S: 87.0782,
  T: 101.1051,
  W: 186.2132,
  Y: 163.176,
  V: 99.1326,
};
const WATER_MASS = 18.01528;

// Kyte & Doolittle hydropathy index (1982) — used for the GRAVY score.
const KD_HYDROPATHY = {
  A: 1.8,
  R: -4.5,
  N: -3.5,
  D: -3.5,
  C: 2.5,
  Q: -3.5,
  E: -3.5,
  G: -0.4,
  H: -3.2,
  I: 4.5,
  L: 3.8,
  K: -3.9,
  M: 1.9,
  F: 2.8,
  P: -1.6,
  S: -0.8,
  T: -0.7,
  W: -0.9,
  Y: -1.3,
  V: 4.2,
};

// pKa values for isoelectric point (EMBOSS set). Documented choice — different
// tools use slightly different pKa sets, so pI is reported as an estimate.
const PKA = {
  nTerm: 8.6,
  cTerm: 3.6,
  C: 8.5,
  D: 3.9,
  E: 4.1,
  H: 6.5,
  K: 10.8,
  R: 12.5,
  Y: 10.1,
};

const AMINO_ACIDS = Object.keys(RESIDUE_MASS);

const cleanProtein = (protein) =>
  String(protein ?? "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");

// Exact residue composition over the 20 standard amino acids (X / * excluded).
export const aaComposition = (protein) => {
  const counts = Object.fromEntries(AMINO_ACIDS.map((a) => [a, 0]));
  let length = 0;
  for (const aa of cleanProtein(protein)) {
    if (aa in counts) {
      counts[aa] += 1;
      length += 1;
    }
  }
  return { counts, length };
};

// Average molecular weight (g/mol): sum of residue masses + one water for the
// terminal -OH / -H. Unknown residues are skipped. 0 for an empty peptide.
export const molecularWeight = (protein) => {
  const seq = cleanProtein(protein);
  let mass = 0;
  let n = 0;
  for (const aa of seq) {
    if (aa in RESIDUE_MASS) {
      mass += RESIDUE_MASS[aa];
      n += 1;
    }
  }
  return n ? mass + WATER_MASS : 0;
};

// GRAVY: mean Kyte-Doolittle hydropathy over the recognized residues. 0 when
// there are none. Positive = hydrophobic overall, negative = hydrophilic.
export const gravy = (protein) => {
  let sum = 0;
  let n = 0;
  for (const aa of cleanProtein(protein)) {
    if (aa in KD_HYDROPATHY) {
      sum += KD_HYDROPATHY[aa];
      n += 1;
    }
  }
  return n ? sum / n : 0;
};

// Net charge of the peptide at a given pH (Henderson-Hasselbalch over the
// ionizable groups: N/C termini + C,D,E,H,K,R,Y side chains).
const netCharge = (counts, pH) => {
  const pos = (pKa, n) => (n * 1) / (1 + Math.pow(10, pH - pKa));
  const neg = (pKa, n) => (n * 1) / (1 + Math.pow(10, pKa - pH));
  let charge = 0;
  charge += pos(PKA.nTerm, 1);
  charge += pos(PKA.K, counts.K) + pos(PKA.R, counts.R) + pos(PKA.H, counts.H);
  charge -= neg(PKA.cTerm, 1);
  charge -=
    neg(PKA.D, counts.D) +
    neg(PKA.E, counts.E) +
    neg(PKA.C, counts.C) +
    neg(PKA.Y, counts.Y);
  return charge;
};

// Isoelectric point: the pH where net charge is 0, found by bisection over
// [0, 14]. Estimate (depends on the documented pKa set). 0 for an empty peptide.
export const isoelectricPoint = (protein) => {
  const { counts, length } = aaComposition(protein);
  if (!length) return 0;
  let lo = 0;
  let hi = 14;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    const charge = netCharge(counts, mid);
    if (Math.abs(charge) < 1e-6) return mid;
    if (charge > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
};

// Panel-ready bundle.
export const proteinStats = (protein) => {
  const { counts, length } = aaComposition(protein);
  return {
    length,
    composition: counts,
    molecularWeight: molecularWeight(protein),
    gravy: gravy(protein),
    isoelectricPoint: isoelectricPoint(protein),
  };
};
