// DNA ligation engine (C cloning engine §3). Pure JS, no UI/OVE/Redux/I-O.
//
// Interface contract for UI/command callers:
//   ligate(fragments: Dseq[], opts?: { circular?: boolean }) -> { products: Dseq[] }
//
// Geometry contract:
// - Fragments use the Dseq convention from ./dseq.js.
// - A right end can ligate to a left end when both are blunt, or when both
//   sticky ends have the same polarity ("5'" with "5'", or "3'" with "3'") and
//   the protruding sequences are reverse-complements in their own 5'->3'
//   directions.
// - Joining A.right to B.left concatenates A.watson+B.watson and B.crick+A.crick;
//   the sticky overlap is therefore counted once in the resulting duplex.
// - opts.circular=true uses every input fragment once, keeps fragment[0] in its
//   supplied orientation to avoid circular-rotation duplicates, and returns all
//   compatible insert orientations/permutations. opts.circular=false enumerates
//   compatible linear chains.
import {
  circularize,
  fromOverhangs,
  leftEnd,
  length,
  reverseComplement as reverseComplementDseq,
  rightEnd,
} from "./dseq.js";

const COMPLEMENT = { A: "T", T: "A", G: "C", C: "G", N: "N" };
const reverseComplementSeq = (seq) =>
  String(seq || "")
    .toUpperCase()
    .split("")
    .reverse()
    .map((base) => COMPLEMENT[base] || "N")
    .join("");

export const compatibleEnds = (right, left) => {
  if (!right || !left) return false;
  if (right.kind === "blunt" || left.kind === "blunt") {
    return right.kind === "blunt" && left.kind === "blunt";
  }
  if (!/^[ACGT]+$/.test(right.seq) || !/^[ACGT]+$/.test(left.seq)) {
    return false;
  }
  return (
    right.kind === left.kind && left.seq === reverseComplementSeq(right.seq)
  );
};

const endMeta = (fragment, side) => fragment.ends?.[side] || null;

const makeJunction = (leftFragment, rightFragment, pos) =>
  Object.freeze({
    pos,
    leftEnzyme: endMeta(leftFragment, "right")?.enzyme || null,
    rightEnzyme: endMeta(rightFragment, "left")?.enzyme || null,
  });

const withEnds = (dseq, ends, junctions = []) =>
  Object.freeze({
    ...dseq,
    ends: Object.freeze({
      left: ends.left ? Object.freeze({ ...ends.left }) : null,
      right: ends.right ? Object.freeze({ ...ends.right }) : null,
    }),
    junctions: Object.freeze(junctions.map((j) => Object.freeze({ ...j }))),
  });

const orientFragment = (fragment, reversed) => {
  if (!fragment || fragment.circular) {
    throw new TypeError("ligate: fragments must be linear Dseq objects");
  }
  if (!reversed) {
    return withEnds(
      fragment,
      {
        left: endMeta(fragment, "left"),
        right: endMeta(fragment, "right"),
      },
      fragment.junctions || [],
    );
  }
  const rc = reverseComplementDseq(fragment);
  return withEnds(
    rc,
    {
      left: endMeta(fragment, "right"),
      right: endMeta(fragment, "left"),
    },
    fragment.junctions || [],
  );
};

const orientationsFor = (fragment) => {
  const forward = orientFragment(fragment, false);
  const reverse = orientFragment(fragment, true);
  const same =
    forward.watson === reverse.watson &&
    forward.crick === reverse.crick &&
    forward.ovhg === reverse.ovhg;
  return same ? [forward] : [forward, reverse];
};

const joinTwo = (leftFragment, rightFragment) => {
  if (!compatibleEnds(rightEnd(leftFragment), leftEnd(rightFragment))) {
    return null;
  }
  const joined = fromOverhangs(
    leftFragment.watson + rightFragment.watson,
    rightFragment.crick + leftFragment.crick,
    leftFragment.ovhg,
  );
  const junctions = [
    ...(leftFragment.junctions || []),
    makeJunction(leftFragment, rightFragment, leftFragment.watson.length),
    ...(rightFragment.junctions || []),
  ];
  return withEnds(
    joined,
    {
      left: endMeta(leftFragment, "left"),
      right: endMeta(rightFragment, "right"),
    },
    junctions,
  );
};

const closeCircle = (chain, firstFragment, lastFragment) => {
  if (!compatibleEnds(rightEnd(lastFragment), leftEnd(firstFragment))) {
    return null;
  }
  const closed = circularize(chain);
  const closing = makeJunction(lastFragment, firstFragment, 0);
  return Object.freeze({
    ...closed,
    junctions: Object.freeze([
      ...(chain.junctions || []),
      Object.freeze(closing),
    ]),
  });
};

const productKey = (product) =>
  [
    product.circular ? "c" : "l",
    product.ovhg,
    product.watson,
    product.crick,
    ...(product.junctions || []).map(
      (j) => `${j.pos}:${j.leftEnzyme || ""}:${j.rightEnzyme || ""}`,
    ),
  ].join("|");

const pushUnique = (products, seen, product) => {
  const key = productKey(product);
  if (seen.has(key)) return;
  seen.add(key);
  products.push(product);
};

const buildChain = (orderedFragments) => {
  let chain = orderedFragments[0];
  for (let i = 1; i < orderedFragments.length; i++) {
    chain = joinTwo(chain, orderedFragments[i]);
    if (!chain) return null;
  }
  return chain;
};

export const ligate = (fragments, opts = {}) => {
  if (!Array.isArray(fragments)) {
    throw new TypeError("ligate: fragments must be an array of Dseq objects");
  }
  if (fragments.length === 0) return { products: [] };
  const circular = !!opts.circular;
  const products = [];
  const seen = new Set();

  if (circular && fragments.length === 1) {
    const fragment = orientFragment(fragments[0], false);
    const closed = closeCircle(fragment, fragment, fragment);
    if (closed) pushUnique(products, seen, closed);
    return { products };
  }

  const recurse = (ordered, remaining) => {
    if (remaining.length === 0) {
      const chain = buildChain(ordered);
      if (!chain) return;
      if (circular) {
        const closed = closeCircle(
          chain,
          ordered[0],
          ordered[ordered.length - 1],
        );
        if (closed) pushUnique(products, seen, closed);
      } else {
        pushUnique(products, seen, chain);
      }
      return;
    }

    for (let i = 0; i < remaining.length; i++) {
      const item = remaining[i];
      const rest = remaining.slice(0, i).concat(remaining.slice(i + 1));
      for (const oriented of orientationsFor(item.fragment)) {
        const next = ordered.concat(oriented);
        if (ordered.length > 0) {
          const last = ordered[ordered.length - 1];
          if (!compatibleEnds(rightEnd(last), leftEnd(oriented))) continue;
        }
        recurse(next, rest);
      }
    }
  };

  if (circular) {
    // Treat the first supplied fragment as the anchor (usually the vector
    // backbone); this removes duplicate rotations while still enumerating every
    // orientation/permutation of the remaining fragments.
    recurse(
      [orientFragment(fragments[0], false)],
      fragments.slice(1).map((fragment) => ({ fragment })),
    );
  } else {
    recurse(
      [],
      fragments.map((fragment) => ({ fragment })),
    );
  }

  products.sort(
    (a, b) => length(a) - length(b) || a.watson.localeCompare(b.watson),
  );
  return { products };
};

export default ligate;
