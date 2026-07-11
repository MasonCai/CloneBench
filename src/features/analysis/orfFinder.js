// ORF finder (Roadmap "ORF/翻译"). Scans all six reading frames for
// ATG...STOP runs and reports them in FORWARD-strand coordinates so the editor
// can draw them on a single axis regardless of strand.
//
// Conventions (chosen to match SnapGene / EMBOSS getorf "between STOPs after a
// START"):
//   - An ORF starts at an ATG and ends at the first in-frame stop codon.
//   - `start` / `end` are 0-based, half-open [start, end) on the forward strand:
//     `start` is the first base of the start codon, `end` is one-past the last
//     base of the stop codon. So `lengthNt = end - start` and is a multiple of 3.
//   - `lengthAa` counts amino acids EXCLUDING the stop (protein has no "*").
//   - For minus-strand ORFs the coordinates are still forward-strand: the ATG
//     (5' end on the minus strand) is at the HIGHER forward coordinate.
//   - Circular: an ORF may wrap the origin. We scan a doubled sequence and keep
//     wrapping ORFs whose start index falls in the first copy, de-duplicating.
import {
  normalizeSeq,
  reverseComplement,
  START_CODONS,
  STOP_CODONS,
} from "./codonTable.js";
import { translate } from "./translate.js";

const START_SET = new Set(START_CODONS);
const STOP_SET = new Set(STOP_CODONS);

// Find ORFs in a single linear strand string `s`. Returns runs as
// { startIdx, endIdx } half-open indices into `s` (start = first base of ATG,
// end = one past the stop). `scanLimit` bounds where a START may begin (used by
// the circular path so we don't start new ORFs in the duplicated tail).
const findRunsInStrand = (s, scanLimit = s.length) => {
  const runs = [];
  for (let frame = 0; frame < 3; frame++) {
    let openAt = -1; // index of an open ATG in this frame, or -1
    for (let i = frame; i + 3 <= s.length; i += 3) {
      const codon = s.slice(i, i + 3);
      if (openAt === -1) {
        if (START_SET.has(codon) && i < scanLimit) openAt = i;
      } else if (STOP_SET.has(codon)) {
        runs.push({ startIdx: openAt, endIdx: i + 3 });
        openAt = -1;
      }
    }
    // An ATG with no in-frame stop before the end is NOT a complete ORF and is
    // intentionally dropped (no stop => unverified reading; circular wrapping is
    // handled separately by the doubled-sequence scan).
  }
  return runs;
};

// findOrfs(seq, opts) -> sorted ORF array.
//   minAminoAcids: minimum protein length (excluding stop) to report.
//   circular:      allow ORFs to wrap the origin.
export const findOrfs = (
  seq,
  { minAminoAcids = 30, circular = false } = {},
) => {
  const fwd = normalizeSeq(seq);
  const n = fwd.length;
  if (n < 3) return [];
  const rev = reverseComplement(fwd);

  // Scan length: linear uses the strand itself; circular scans a doubled strand
  // but only starts ORFs within the first copy (scanLimit = n).
  const scanFwd = circular ? fwd + fwd : fwd;
  const scanRev = circular ? rev + rev : rev;
  const scanLimit = n;

  const orfs = [];
  const seen = new Set();

  const push = (startFwd, endFwd, strand) => {
    // Cap runs at one full turn so a self-overlapping origin region can't
    // exceed the molecule length.
    const lengthNt = endFwd - startFwd;
    if (lengthNt <= 0 || lengthNt > n) return;
    const lengthAa = lengthNt / 3 - 1; // minus the stop codon
    if (lengthAa < minAminoAcids) return;

    // Forward-strand half-open coordinates wrapped into [0, n). For an
    // origin-crossing ORF, `end <= start` (it wraps); `end === 0` is reported
    // as `n` so a non-wrapping ORF ending exactly at the origin reads cleanly.
    const start = ((startFwd % n) + n) % n;
    const rawEnd = endFwd % n;
    const end = endFwd > n && rawEnd === 0 ? n : endFwd <= n ? endFwd : rawEnd;

    // De-dup by (strand, start, length): a wrapped run and its origin-crossing
    // twin collapse to the same key.
    const key = `${strand}:${start}:${lengthNt}`;
    if (seen.has(key)) return;
    seen.add(key);

    // Protein from the actual ORF nucleotides (origin-crossing handled by
    // pulling bases circularly from the forward strand for the chosen strand).
    const orfNt = sliceStrand(fwd, n, startFwd, endFwd, strand);
    const protein = translate(orfNt).replace(/\*$/, "");
    orfs.push({
      start,
      end,
      strand,
      frame: start % 3,
      lengthNt,
      lengthAa,
      protein,
    });
  };

  // Plus strand: run indices are already forward coordinates.
  for (const { startIdx, endIdx } of findRunsInStrand(scanFwd, scanLimit)) {
    push(startIdx, endIdx, 1);
  }
  // Minus strand: a run [rStart, rEnd) on the reverse strand maps to forward
  // coordinates [n - rEnd, n - rStart). For circular doubled scans the reverse
  // index lives in [0, 2n); map via the same n - x relation and let push()
  // normalize mod n.
  for (const { startIdx, endIdx } of findRunsInStrand(scanRev, scanLimit)) {
    const fwdStart = n - endIdx; // 5' base of stop on fwd axis (low coordinate)
    const fwdEnd = n - startIdx; // one past the ATG on fwd axis (high coordinate)
    push(fwdStart, fwdEnd, -1);
  }

  // Deterministic order: by start, then strand (+ before −), then longer first.
  orfs.sort(
    (a, b) =>
      a.start - b.start || b.strand - a.strand || b.lengthNt - a.lengthNt,
  );
  return orfs;
};

// Pull the coding nucleotides for an ORF, reading circularly so origin-crossing
// ORFs work. For strand +1 we read forward bases left-to-right; for strand −1
// the ORF occupies forward span [start, end) but is read on the reverse strand,
// i.e. the reverse complement of that forward span.
const sliceStrand = (fwd, n, startFwd, endFwd, strand) => {
  let span = "";
  for (let i = startFwd; i < endFwd; i++) span += fwd[((i % n) + n) % n];
  return strand === 1 ? span : reverseComplement(span);
};
