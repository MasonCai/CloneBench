// Double-stranded DNA molecule model (C cloning engine §1, the foundation).
//
// Pure JS, no OVE/Redux/React/I-O — matches the style of src/features/enzymes/.
// This is a standard representation (pydna-style `Dseq`), implemented
// independently; no code copied.
//
//   Dseq = {
//     watson:   string,   // top strand, 5'->3'
//     crick:    string,   // bottom strand, 5'->3' (the reverse-complement strand)
//     ovhg:     number,   // signed LEFT-end stagger (see CONVENTION below)
//     circular: boolean,  // circular molecules have no ends; ovhg === 0
//   }
//
// ---------------------------------------------------------------------------
// CONVENTION (authoritative — read before building the digest/ligate engines)
// ---------------------------------------------------------------------------
// Lay the duplex out in columns, watson 5'->3' left-to-right at columns
// [0, len(watson)); the bottom strand drawn 3'->5' left-to-right is
// reverse(crick), placed at columns [ovhg, ovhg + len(crick)). So `ovhg` is the
// left offset of the bottom strand relative to the top strand, and:
//
//   ovhg > 0  => 5' overhang on the LEFT  (watson's 5' end protrudes by  ovhg nt)
//   ovhg < 0  => 3' overhang on the LEFT  (crick's  3' end protrudes by -ovhg nt)
//   ovhg == 0 => blunt left end
//
// The right end is derived: rightOvhg = len(watson) - len(crick) - ovhg, with
//   rightOvhg > 0 => 3' overhang on the RIGHT (watson's 3' end protrudes)
//   rightOvhg < 0 => 5' overhang on the RIGHT (crick's  5' end protrudes)
//   rightOvhg == 0 => blunt right end
//
// This follows the pydna sign convention (positive ovhg == 5' overhang).
//
// NOTE / doc discrepancy: docs/C_CLONING_ENGINE.md §1 prose is internally
// inconsistent — its formula "ovhg = watson 5'-end minus crick 3'-end" yields
// the OPPOSITE sign to its "ovhg > 0 => 5' overhang" label, and its
// "(crick/watson protrudes)" parentheticals don't match the physics (on the
// left end a 5' overhang is watson protruding, not crick). This module is the
// source of truth; §1's prose should be reconciled to it. The §1 hard
// acceptance — the EcoRI G^AATTC fragments both render as 5' "AATT" overhangs —
// is satisfied exactly (see tests/cloning/dseq.test.mjs).
import {
  normalizeSeq,
  reverseComplement as rcSeq,
} from "../sequencing/circularAlign.js";

const COMPLEMENT = { A: "T", T: "A", G: "C", C: "G", N: "N" };
const complementBase = (b) => COMPLEMENT[b] || "N";
const reverse = (s) => s.split("").reverse().join("");

// Throw if watson and crick are not base-complementary across the columns where
// both strands are present (the paired/duplex region). Single-stranded overhang
// columns are unconstrained.
const assertPaired = (watson, crick, ovhg) => {
  const bottom = reverse(crick); // bottom strand 3'->5', aligned under watson
  const start = Math.max(0, ovhg);
  const end = Math.min(watson.length, ovhg + crick.length);
  for (let col = start; col < end; col++) {
    const w = watson[col];
    const b = bottom[col - ovhg];
    if (complementBase(w) !== b) {
      throw new Error(
        `Dseq: watson/crick not complementary at column ${col} (${w}/${b})`,
      );
    }
  }
};

// A blunt linear duplex from a single top-strand sequence.
export const fromBlunt = (seq) => {
  const watson = normalizeSeq(seq);
  return Object.freeze({
    watson,
    crick: rcSeq(watson),
    ovhg: 0,
    circular: false,
  });
};

// A linear duplex from explicit strands and a left-end stagger (see CONVENTION).
// Validates that the paired region is actually complementary.
export const fromOverhangs = (watson, crick, ovhg = 0) => {
  const w = normalizeSeq(watson);
  const c = normalizeSeq(crick);
  assertPaired(w, c, ovhg);
  return Object.freeze({ watson: w, crick: c, ovhg, circular: false });
};

// Molecule length = the longer strand (nucleotides per strand, ≈ bp; matches
// pydna's len()). Circular: watson spans the whole circle. NOTE: this is NOT
// the column footprint — a fragment with overhangs on BOTH ends (e.g. a
// staggered-cut linearized circle) spans more columns than its strand length,
// but the two complementary sticky overhangs are the same bp split apart, so
// the strand length is the biologically meaningful size.
export const length = (dseq) => {
  if (dseq.circular) return dseq.watson.length;
  return Math.max(dseq.watson.length, dseq.crick.length);
};

// The left end as { kind: "blunt" | "5'" | "3'", seq } where seq is the
// single-stranded overhang read 5'->3' ("" for blunt). Circular -> null.
export const leftEnd = (dseq) => {
  if (dseq.circular) return null;
  const { watson, crick, ovhg } = dseq;
  if (ovhg === 0) return { kind: "blunt", seq: "" };
  if (ovhg > 0) {
    // watson protrudes on the left: its 5'-terminal `ovhg` bases.
    return { kind: "5'", seq: watson.slice(0, ovhg) };
  }
  // crick protrudes on the left: its 3'-terminal `-ovhg` bases (5'->3').
  return { kind: "3'", seq: crick.slice(crick.length + ovhg) };
};

// The right end, same shape as leftEnd. Circular -> null.
export const rightEnd = (dseq) => {
  if (dseq.circular) return null;
  const { watson, crick, ovhg } = dseq;
  const rightOvhg = watson.length - crick.length - ovhg;
  if (rightOvhg === 0) return { kind: "blunt", seq: "" };
  if (rightOvhg > 0) {
    // watson protrudes on the right: its 3'-terminal `rightOvhg` bases.
    return { kind: "3'", seq: watson.slice(watson.length - rightOvhg) };
  }
  // crick protrudes on the right: its 5'-terminal `-rightOvhg` bases (5'->3').
  return { kind: "5'", seq: crick.slice(0, -rightOvhg) };
};

// The reverse complement of the whole molecule: strands swap, and the old right
// end becomes the new left end (newOvhg = -(old rightOvhg)). Overhang polarity
// is preserved (a 3' overhang stays a 3' overhang). Involutive.
export const reverseComplement = (dseq) => {
  if (dseq.circular) {
    return Object.freeze({
      watson: dseq.crick,
      crick: dseq.watson,
      ovhg: 0,
      circular: true,
    });
  }
  const newOvhg = dseq.crick.length - dseq.watson.length + dseq.ovhg;
  return Object.freeze({
    watson: dseq.crick,
    crick: dseq.watson,
    ovhg: newOvhg,
    circular: false,
  });
};

// A fixed two-line ASCII duplex render for test readability. Top line is watson
// (5'->3'); bottom line is reverse(crick) (the bottom strand 3'->5'); both are
// space-padded so paired bases sit in the same column. Circular molecules render
// as a single annotated strand (no ends).
export const toString = (dseq) => {
  if (dseq.circular) return `o${dseq.watson}`;
  const { watson, crick, ovhg } = dseq;
  const minCol = Math.min(0, ovhg);
  const top = " ".repeat(0 - minCol) + watson;
  const bottom = " ".repeat(ovhg - minCol) + reverse(crick);
  return `${top}\n${bottom}`;
};

// Ligate a linear molecule's own two ends into a circle, if they are
// self-compatible: blunt+blunt, or matching cohesive ends (same kind, and the
// left overhang is the reverse complement of the right overhang). The shared
// overhang is counted once; the result's crick is recomputed as the exact
// reverse complement of watson (a circle has no overhang).
export const circularize = (dseq) => {
  if (dseq.circular) return dseq;
  const left = leftEnd(dseq);
  const right = rightEnd(dseq);
  const compatible =
    (left.kind === "blunt" && right.kind === "blunt") ||
    (left.kind !== "blunt" &&
      left.kind === right.kind &&
      left.seq === rcSeq(right.seq));
  if (!compatible) {
    throw new Error("Dseq.circularize: ends are not self-compatible");
  }
  if (dseq.watson.length !== dseq.crick.length) {
    throw new Error(
      "Dseq.circularize: strand lengths differ; cannot form a clean circle",
    );
  }
  return Object.freeze({
    watson: dseq.watson,
    crick: rcSeq(dseq.watson),
    ovhg: 0,
    circular: true,
  });
};
