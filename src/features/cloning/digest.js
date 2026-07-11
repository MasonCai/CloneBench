// Restriction digest engine (C cloning engine §2). Pure JS, golden-tested.
//
//   digest(input, enzymes, opts) -> Fragment[]
//
// `input` is a Dseq (linear or circular), a { sequence, circular } object, or a
// bare string (treated as linear). `enzymes` is one enzyme entry from
// src/features/enzymes/restrictionEnzymes.js, or an array of them.
//
// Each cut is a pair of single-strand nicks: a TOP-strand nick at position T
// (from findCutSites) and a BOTTOM-strand nick at position B. Because the
// bottom offset minus the top offset is an enzyme constant
//   delta = cutBottom - cutTop          (>0 => 5' overhang, <0 => 3', 0 => blunt)
// and that delta is invariant under forward/reverse matches, every cut's bottom
// nick is simply B = T + delta. A fragment between a left cut (T_L, B_L) and a
// right cut (T_R, B_R) is then, in Dseq terms:
//   watson = seq[T_L : T_R]          (top strand 5'->3')
//   crick  = revcomp(seq[B_L : B_R]) (bottom strand 5'->3')
//   ovhg   = B_L - T_L               (left-end stagger; see dseq.js CONVENTION)
// This reproduces the canonical fragments exactly (EcoRI on GAATTC yields the
// §1 worked-example "G"/"AATTC" and "AATTC"/"G" fragments — see the golden
// tests). The same geometry handles 5'/3'/blunt ends uniformly.
//
// Linear template: n cuts -> n+1 fragments; the two terminal ends are inherited
// from the input (this pass supports blunt linear inputs only — a linear
// molecule that already carries overhangs throws rather than guessing).
// Circular template: n cuts -> n fragments; a single cut linearizes the circle
// (one fragment with two cohesive ends); zero cuts -> the molecule is returned
// uncut. Origin-crossing fragments are handled with modular slicing.
//
// NOTE: Type IIS enzymes (cut OUTSIDE the recognition site, non-palindromic) are
// the basis of Golden Gate (§4.3) and are exercised there once their dataset
// entries land; this engine's geometry already supports any (T, B) cut pair.
import { findCutSites } from "../enzymes/findCutSites.js";
import {
  normalizeSeq,
  reverseComplement as rcSeq,
} from "../sequencing/circularAlign.js";
import { fromOverhangs, rightEnd } from "./dseq.js";

// Circular-aware slice: `len` bases starting at `from` (may be negative or wrap).
const sliceMod = (seq, from, len) => {
  const L = seq.length;
  let out = "";
  for (let i = 0; i < len; i++) out += seq[(((from + i) % L) + L) % L];
  return out;
};

const mod = (x, L) => ((x % L) + L) % L;

// Resolve any accepted input shape to { seq, circular }. Linear molecules that
// already carry overhangs are rejected (not faked) in this pass.
const resolveInput = (input) => {
  if (typeof input === "string") {
    return { seq: normalizeSeq(input), circular: false };
  }
  if (input && typeof input === "object" && typeof input.watson === "string") {
    // A Dseq.
    if (!input.circular) {
      const re = rightEnd(input);
      if (input.ovhg !== 0 || re.kind !== "blunt") {
        throw new Error(
          "digest: cutting a linear molecule that already has overhangs is not supported in this pass",
        );
      }
    }
    return { seq: normalizeSeq(input.watson), circular: !!input.circular };
  }
  if (input && typeof input === "object" && input.sequence != null) {
    return { seq: normalizeSeq(input.sequence), circular: !!input.circular };
  }
  throw new TypeError(
    "digest: input must be a Dseq, {sequence, circular}, or string",
  );
};

// Build one fragment Dseq between a left boundary A and a right boundary B, each
// { top, bottom, cut }. Returns null for a degenerate (non-positive-length)
// fragment (cuts too close / overhangs overlapping).
const makeFragment = (seq, circular, A, B) => {
  const L = seq.length;
  const lenW = B.top - A.top;
  const lenC = B.bottom - A.bottom;
  if (lenW <= 0 || lenC <= 0) return null;
  const watson = circular
    ? sliceMod(seq, A.top, lenW)
    : seq.slice(A.top, B.top);
  const crickTop = circular
    ? sliceMod(seq, A.bottom, lenC)
    : seq.slice(A.bottom, B.bottom);
  const dseq = fromOverhangs(watson, rcSeq(crickTop), A.bottom - A.top);
  return Object.freeze({
    ...dseq,
    start: mod(A.top, L),
    ends: {
      left: A.cut ? { enzyme: A.cut, pos: mod(A.top, L) } : null,
      right: B.cut ? { enzyme: B.cut, pos: mod(B.top, L) } : null,
    },
  });
};

export const digest = (input, enzymes) => {
  const { seq, circular } = resolveInput(input);
  const L = seq.length;
  const enzList = Array.isArray(enzymes) ? enzymes : [enzymes];

  // One (top, bottom, enzyme) record per physical cut.
  const cuts = [];
  for (const enz of enzList) {
    if (!enz || !enz.site) continue;
    const delta = enz.cutBottom - enz.cutTop;
    for (const top of findCutSites(seq, enz, { circular })) {
      cuts.push({ top, bottom: top + delta, cut: enz.name });
    }
  }
  cuts.sort(
    (a, b) => a.top - b.top || a.bottom - b.bottom || (a.cut < b.cut ? -1 : 1),
  );

  // Uncut: return the whole molecule unchanged.
  if (cuts.length === 0) {
    const whole = Object.freeze({
      watson: seq,
      crick: rcSeq(seq),
      ovhg: 0,
      circular,
      start: 0,
      ends: { left: null, right: null },
    });
    return [whole];
  }

  const fragments = [];
  if (circular) {
    const n = cuts.length;
    for (let k = 0; k < n; k++) {
      const A = cuts[k];
      const next = cuts[(k + 1) % n];
      // The last fragment wraps the origin: shift the right boundary by +L.
      const wrap = k === n - 1;
      const B = {
        top: wrap ? next.top + L : next.top,
        bottom: wrap ? next.bottom + L : next.bottom,
        cut: next.cut,
      };
      const frag = makeFragment(seq, true, A, B);
      if (frag) fragments.push(frag);
    }
  } else {
    const boundaries = [
      { top: 0, bottom: 0, cut: null },
      ...cuts,
      { top: L, bottom: L, cut: null },
    ];
    for (let i = 0; i < boundaries.length - 1; i++) {
      const frag = makeFragment(seq, false, boundaries[i], boundaries[i + 1]);
      if (frag) fragments.push(frag);
    }
  }

  return fragments.sort((a, b) => a.start - b.start);
};

export default digest;
