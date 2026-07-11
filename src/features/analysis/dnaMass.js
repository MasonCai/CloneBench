// Molecular weight of a DNA sequence, from its base composition.
//
// Method: sum of average deoxynucleotide-monophosphate (dNMP) residue masses.
// dsDNA mass = top strand + complementary strand. End-group corrections
// (5' phosphate vs 5'-OH, and the linear-vs-circular difference) are below
// 0.01% at plasmid scale and depend on conventions we don't want to bake into a
// displayed number, so they are intentionally omitted — the value is the
// convention-independent residue-mass sum. This makes it exact for circular
// dsDNA up to those <0.01% end effects, and it is golden-tested on small inputs.
//
// Residue masses (g/mol, average) are the standard values used by oligo MW
// calculators. N (ambiguous) has no defined mass, so it is approximated by the
// mean of the four — flagged here rather than hidden.
import { baseComposition } from "./baseComposition.js";

const DNMP = { A: 313.21, C: 289.18, G: 329.21, T: 304.2 };
const N_MASS = (DNMP.A + DNMP.C + DNMP.G + DNMP.T) / 4;

const strandMass = (c) =>
  c.A * DNMP.A + c.C * DNMP.C + c.G * DNMP.G + c.T * DNMP.T + c.N * N_MASS;

// dnaMass(seq) -> { ssDa, dsDa } in g/mol (Daltons). Zeroes for empty input.
export const dnaMass = (seq) => {
  const { counts, total } = baseComposition(seq);
  if (!total) return { ssDa: 0, dsDa: 0 };
  const ss = strandMass(counts);
  // Complementary strand: A<->T, C<->G (N stays N).
  const comp = {
    A: counts.T,
    C: counts.G,
    G: counts.C,
    T: counts.A,
    N: counts.N,
  };
  return { ssDa: ss, dsDa: ss + strandMass(comp) };
};
