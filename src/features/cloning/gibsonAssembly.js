// Gibson / In-Fusion / SLIC-style terminal-homology assembly engine.
//
// Interface contract for UI/command callers:
//   gibsonAssembly(
//     fragments: Dseq[],
//     opts?: { minOverlap?: number, circular?: boolean }
//   ) -> {
//     product: Dseq | null,
//     order: number[],
//     orientations?: (1|-1)[],
//     overlaps: { len:number, seq:string }[],
//     reason?: string
//   }
//
// Geometry contract:
// - Input fragments are linear, blunt Dseq molecules using ./dseq.js.
// - Each fragment may be used in its supplied orientation or as its whole-Dseq
//   reverse complement.
// - An assembly edge exists when the previous oriented fragment's 3' end
//   (watson suffix) exactly equals the next oriented fragment's 5' end (watson
//   prefix) for at least minOverlap bases. The longest exact overlap is used.
// - circular=true returns one closed product and trims the closing overlap once
//   from the linearized representation, so product length is:
//     sum(fragment lengths) - sum(overlap lengths).
// - Ambiguity, missing closure, duplicate fragments, self-overlaps, and invalid
//   inputs return { product:null, reason } rather than a guessed construct.
//
// Data provenance/compliance:
// No external biological database or parameter table is bundled here. This is
// a deterministic exact-string model over caller-provided sequences.

import {
  circularize,
  fromBlunt,
  leftEnd,
  length,
  reverseComplement as reverseComplementDseq,
  rightEnd,
} from "./dseq.js";

const DEFAULT_MIN_OVERLAP = 15;

const isLinearDseq = (fragment) =>
  fragment &&
  typeof fragment === "object" &&
  typeof fragment.watson === "string" &&
  typeof fragment.crick === "string" &&
  !fragment.circular;

const isBlunt = (fragment) =>
  leftEnd(fragment)?.kind === "blunt" && rightEnd(fragment)?.kind === "blunt";

const asPositiveInt = (value, fallback) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

const longestTerminalOverlap = (leftSeq, rightSeq, minOverlap) => {
  const max = Math.min(leftSeq.length, rightSeq.length);
  for (let len = max; len >= minOverlap; len--) {
    const suffix = leftSeq.slice(leftSeq.length - len);
    if (suffix === rightSeq.slice(0, len)) {
      return { len, seq: suffix };
    }
  }
  return null;
};

const hasSelfOverlap = (seq, minOverlap) => {
  const max = seq.length - 1;
  for (let len = max; len >= minOverlap; len--) {
    if (seq.slice(seq.length - len) === seq.slice(0, len)) return true;
  }
  return false;
};

const orientedCandidates = (fragment, index) => {
  const forward = {
    index,
    orientation: 1,
    dseq: fragment,
    seq: fragment.watson,
  };
  const rc = reverseComplementDseq(fragment);
  const reverse = {
    index,
    orientation: -1,
    dseq: rc,
    seq: rc.watson,
  };
  return forward.seq === reverse.seq ? [forward] : [forward, reverse];
};

const validateFragments = (fragments, minOverlap) => {
  if (!Array.isArray(fragments) || fragments.length === 0) {
    return "gibsonAssembly: at least one fragment is required";
  }

  const seen = new Map();
  for (let i = 0; i < fragments.length; i++) {
    const fragment = fragments[i];
    if (!isLinearDseq(fragment)) {
      return "gibsonAssembly: fragments must be linear Dseq objects";
    }
    if (!isBlunt(fragment)) {
      return "gibsonAssembly: fragments must be blunt-ended Dseq objects";
    }
    if (length(fragment) <= minOverlap) {
      return "gibsonAssembly: fragments must be longer than minOverlap";
    }
    const candidates = orientedCandidates(fragment, i);
    for (const candidate of candidates) {
      if (hasSelfOverlap(candidate.seq, minOverlap)) {
        return `gibsonAssembly: fragment ${i} has a terminal self-overlap`;
      }
    }
    const canonical = candidates
      .map((candidate) => candidate.seq)
      .sort()
      .join("|");
    if (seen.has(canonical)) {
      return `gibsonAssembly: duplicate fragment geometry at ${seen.get(
        canonical,
      )} and ${i}`;
    }
    seen.set(canonical, i);
  }

  return null;
};

const buildProduct = (solution, circular) => {
  const { ordered, overlaps } = solution;
  let seq = ordered[0].seq;
  const appendCount = circular ? ordered.length - 1 : ordered.length - 1;
  for (let i = 0; i < appendCount; i++) {
    seq += ordered[i + 1].seq.slice(overlaps[i].len);
  }
  if (circular) {
    seq = seq.slice(0, seq.length - overlaps[overlaps.length - 1].len);
    return circularize(fromBlunt(seq));
  }
  return fromBlunt(seq);
};

const solutionKey = (solution, circular) => {
  const forward = solution.ordered.map(
    (entry) => `${entry.index}:${entry.orientation}`,
  );
  if (circular) {
    const overlaps = solution.overlaps
      .map((overlap) => `${overlap.len}:${overlap.seq}`)
      .join(",");
    return [forward.join(","), overlaps, "c"].join("|");
  }
  // A linear chain and the SAME chain read from the other end (fragment order
  // reversed, every orientation flipped) are one physical molecule. Key by the
  // canonical of the two readings so an assembly and its reverse complement are
  // not counted as two distinct solutions — otherwise every valid linear
  // assembly is spuriously reported as ambiguous. Overlaps are a deterministic
  // function of the ordering, so the index:orientation string alone identifies
  // the solution (and the reverse form's overlap seqs are rc'd anyway).
  const reverse = solution.ordered
    .slice()
    .reverse()
    .map((entry) => `${entry.index}:${-entry.orientation}`);
  const f = forward.join(",");
  const r = reverse.join(",");
  return [f <= r ? f : r, "l"].join("|");
};

const enumerateCircularSolutions = (fragments, minOverlap) => {
  const allCandidates = fragments.map((fragment, index) =>
    orientedCandidates(fragment, index),
  );
  const anchor = allCandidates[0].find(
    (candidate) => candidate.orientation === 1,
  );
  const solutions = [];
  const seen = new Set();
  let fullPathWithoutClosure = false;

  const recurse = (ordered, used, overlaps) => {
    if (ordered.length === fragments.length) {
      const closing = longestTerminalOverlap(
        ordered[ordered.length - 1].seq,
        ordered[0].seq,
        minOverlap,
      );
      if (!closing) {
        fullPathWithoutClosure = true;
        return;
      }
      const solution = {
        ordered,
        overlaps: overlaps.concat(closing),
      };
      const key = solutionKey(solution, true);
      if (!seen.has(key)) {
        seen.add(key);
        solutions.push(solution);
      }
      return;
    }

    const last = ordered[ordered.length - 1];
    for (let i = 1; i < fragments.length; i++) {
      if (used.has(i)) continue;
      for (const candidate of allCandidates[i]) {
        const overlap = longestTerminalOverlap(
          last.seq,
          candidate.seq,
          minOverlap,
        );
        if (!overlap) continue;
        used.add(i);
        recurse(ordered.concat(candidate), used, overlaps.concat(overlap));
        used.delete(i);
        if (solutions.length > 1) return;
      }
    }
  };

  recurse([anchor], new Set([0]), []);
  return { solutions, fullPathWithoutClosure };
};

const enumerateLinearSolutions = (fragments, minOverlap) => {
  const allCandidates = fragments.map((fragment, index) =>
    orientedCandidates(fragment, index),
  );
  const solutions = [];
  const seen = new Set();

  const recurse = (ordered, used, overlaps) => {
    if (ordered.length === fragments.length) {
      const solution = { ordered, overlaps };
      const key = solutionKey(solution, false);
      if (!seen.has(key)) {
        seen.add(key);
        solutions.push(solution);
      }
      return;
    }

    for (let i = 0; i < fragments.length; i++) {
      if (used.has(i)) continue;
      for (const candidate of allCandidates[i]) {
        if (ordered.length > 0) {
          const last = ordered[ordered.length - 1];
          const overlap = longestTerminalOverlap(
            last.seq,
            candidate.seq,
            minOverlap,
          );
          if (!overlap) continue;
          used.add(i);
          recurse(ordered.concat(candidate), used, overlaps.concat(overlap));
          used.delete(i);
        } else {
          used.add(i);
          recurse([candidate], used, overlaps);
          used.delete(i);
        }
        if (solutions.length > 1) return;
      }
    }
  };

  recurse([], new Set(), []);
  return { solutions, fullPathWithoutClosure: false };
};

export const gibsonAssembly = (
  fragments,
  { minOverlap = DEFAULT_MIN_OVERLAP, circular = true } = {},
) => {
  const overlapThreshold = asPositiveInt(minOverlap, DEFAULT_MIN_OVERLAP);
  const invalid = validateFragments(fragments, overlapThreshold);
  if (invalid) {
    return { product: null, order: [], overlaps: [], reason: invalid };
  }

  const { solutions, fullPathWithoutClosure } = circular
    ? enumerateCircularSolutions(fragments, overlapThreshold)
    : enumerateLinearSolutions(fragments, overlapThreshold);

  if (solutions.length === 0) {
    return {
      product: null,
      order: [],
      overlaps: [],
      reason: fullPathWithoutClosure
        ? "gibsonAssembly: fragments can be ordered but cannot close into a circle"
        : "gibsonAssembly: no complete overlap ordering was found",
    };
  }
  if (solutions.length > 1) {
    return {
      product: null,
      order: [],
      overlaps: [],
      reason: "gibsonAssembly: overlap graph is ambiguous; no unique ordering",
    };
  }

  const solution = solutions[0];
  return {
    product: buildProduct(solution, circular),
    order: solution.ordered.map((entry) => entry.index),
    orientations: solution.ordered.map((entry) => entry.orientation),
    overlaps: solution.overlaps.map((overlap) => Object.freeze({ ...overlap })),
  };
};

export default gibsonAssembly;
