// Golden Gate / MoClo Type IIS directional assembly engine.
//
// Interface contract for UI/command callers:
//   goldenGate(
//     parts: (Dseq | { sequence:string, circular?:boolean } | string)[],
//     enzyme: EnzymeEntry,
//     opts?: { circular?: boolean }
//   ) -> {
//     product: Dseq | null,
//     order: number[],
//     orientations?: (1|-1)[],
//     reason?: string
//   }
//
// EnzymeEntry uses src/features/enzymes/restrictionEnzymes.js:
// { name, site, cutTop, cutBottom, overhang, length }.
//
// Geometry contract:
// - Each part is digested with the supplied Type IIS enzyme via ./digest.js.
// - Exactly one released insert fragment must remain per part: both ends are cut
//   by the enzyme, both ends carry the enzyme's defined sticky overhang, and the
//   released fragment itself no longer contains the recognition site.
// - Sticky-end compatibility and final Dseq construction are delegated to
//   ligate(parts, { circular }). Multiple ligation products are treated as an
//   ambiguous assembly, not silently picked.
// - circular=true expects one unique closed assembly. The product must be
//   scarless with respect to the supplied Type IIS enzyme: no recognition site
//   may remain on either strand (checked with findCutSites).
//
// Data provenance/compliance:
// No external biological database is bundled here. The enzyme entry is supplied
// by the repository's self-built restriction-enzyme table.

import { findRecognitionSites } from "../enzymes/findCutSites.js";
import { digest } from "./digest.js";
import {
  leftEnd,
  length,
  reverseComplement as reverseComplementDseq,
  rightEnd,
} from "./dseq.js";
import { compatibleEnds, ligate } from "./ligate.js";

const isTypeIIS = (enzyme) =>
  enzyme &&
  typeof enzyme.site === "string" &&
  Number.isInteger(enzyme.cutTop) &&
  Number.isInteger(enzyme.cutBottom) &&
  Math.max(enzyme.cutTop, enzyme.cutBottom) > enzyme.site.length &&
  Math.abs(enzyme.cutBottom - enzyme.cutTop) > 0;

const overhangLength = (enzyme) => Math.abs(enzyme.cutBottom - enzyme.cutTop);

const hasCutEndsFrom = (fragment, enzyme) =>
  fragment?.ends?.left?.enzyme === enzyme.name &&
  fragment?.ends?.right?.enzyme === enzyme.name;

const hasDefinedStickyEnds = (fragment, enzyme) => {
  const expectedLen = overhangLength(enzyme);
  const left = leftEnd(fragment);
  const right = rightEnd(fragment);
  return (
    left?.kind === enzyme.overhang &&
    right?.kind === enzyme.overhang &&
    left.seq.length === expectedLen &&
    right.seq.length === expectedLen &&
    /^[ACGT]+$/.test(left.seq) &&
    /^[ACGT]+$/.test(right.seq)
  );
};

// A part/product is NOT scarless if the enzyme's recognition site occurs
// anywhere in it. Use site PRESENCE (findRecognitionSites), not cut position:
// a Type IIS site can sit near a linear fragment's end with its downstream cut
// falling off that end, yet the site is still there and would be re-cut once the
// fragment is ligated into the assembled product.
const hasRecognitionSite = (dseq, enzyme, circular) =>
  findRecognitionSites(dseq.watson, enzyme, { circular }).length > 0;

const releasedInsertCandidates = (part, enzyme) =>
  digest(part, enzyme).filter(
    (fragment) =>
      hasCutEndsFrom(fragment, enzyme) &&
      hasDefinedStickyEnds(fragment, enzyme) &&
      !hasRecognitionSite(fragment, enzyme, false),
  );

const chooseReleasedInsert = (part, enzyme, index) => {
  let candidates;
  try {
    candidates = releasedInsertCandidates(part, enzyme);
  } catch (error) {
    return {
      fragment: null,
      reason: `goldenGate: part ${index} could not be digested (${error.message})`,
    };
  }
  if (candidates.length === 0) {
    return {
      fragment: null,
      reason: `goldenGate: part ${index} did not release a scarless Type IIS insert`,
    };
  }
  if (candidates.length > 1) {
    return {
      fragment: null,
      reason: `goldenGate: part ${index} released multiple candidate inserts`,
    };
  }
  return { fragment: candidates[0], reason: null };
};

const orientFragment = (fragment, index, orientation) => {
  if (orientation === 1) return { fragment, index, orientation };
  const rc = reverseComplementDseq(fragment);
  return { fragment: rc, index, orientation };
};

const orientationsFor = (fragment, index) => {
  const forward = orientFragment(fragment, index, 1);
  const reverse = orientFragment(fragment, index, -1);
  return forward.fragment.watson === reverse.fragment.watson &&
    forward.fragment.crick === reverse.fragment.crick &&
    forward.fragment.ovhg === reverse.fragment.ovhg
    ? [forward]
    : [forward, reverse];
};

const solutionKey = (solution) =>
  solution.map((entry) => `${entry.index}:${entry.orientation}`).join(",");

const enumerateCircularOrders = (fragments) => {
  const all = fragments.map((fragment, index) =>
    orientationsFor(fragment, index),
  );
  const anchor = all[0].find((entry) => entry.orientation === 1);
  const solutions = [];
  const seen = new Set();

  const recurse = (ordered, used) => {
    if (ordered.length === fragments.length) {
      if (
        !compatibleEnds(
          rightEnd(ordered[ordered.length - 1].fragment),
          leftEnd(ordered[0].fragment),
        )
      ) {
        return;
      }
      const key = solutionKey(ordered);
      if (!seen.has(key)) {
        seen.add(key);
        solutions.push(ordered);
      }
      return;
    }

    const last = ordered[ordered.length - 1];
    for (let i = 1; i < fragments.length; i++) {
      if (used.has(i)) continue;
      for (const candidate of all[i]) {
        if (
          !compatibleEnds(rightEnd(last.fragment), leftEnd(candidate.fragment))
        ) {
          continue;
        }
        used.add(i);
        recurse(ordered.concat(candidate), used);
        used.delete(i);
        if (solutions.length > 1) return;
      }
    }
  };

  recurse([anchor], new Set([0]));
  return solutions;
};

const enumerateLinearOrders = (fragments) => {
  const all = fragments.map((fragment, index) =>
    orientationsFor(fragment, index),
  );
  const solutions = [];
  const seen = new Set();

  const recurse = (ordered, used) => {
    if (ordered.length === fragments.length) {
      const key = solutionKey(ordered);
      if (!seen.has(key)) {
        seen.add(key);
        solutions.push(ordered);
      }
      return;
    }

    for (let i = 0; i < fragments.length; i++) {
      if (used.has(i)) continue;
      for (const candidate of all[i]) {
        if (
          ordered.length > 0 &&
          !compatibleEnds(
            rightEnd(ordered[ordered.length - 1].fragment),
            leftEnd(candidate.fragment),
          )
        ) {
          continue;
        }
        used.add(i);
        recurse(ordered.concat(candidate), used);
        used.delete(i);
        if (solutions.length > 1) return;
      }
    }
  };

  recurse([], new Set());
  return solutions;
};

export const goldenGate = (parts, enzyme, { circular = true } = {}) => {
  if (!Array.isArray(parts) || parts.length === 0) {
    return {
      product: null,
      order: [],
      reason: "goldenGate: at least one part is required",
    };
  }
  if (!isTypeIIS(enzyme)) {
    return {
      product: null,
      order: [],
      reason:
        "goldenGate: enzyme must be a Type IIS entry with a sticky overhang",
    };
  }
  if (overhangLength(enzyme) !== 4) {
    return {
      product: null,
      order: [],
      reason:
        "goldenGate: this engine currently requires 4 nt Type IIS overhangs",
    };
  }

  const inserts = [];
  for (let i = 0; i < parts.length; i++) {
    const { fragment, reason } = chooseReleasedInsert(parts[i], enzyme, i);
    if (reason) return { product: null, order: [], reason };
    inserts.push(fragment);
  }

  const ligation = ligate(inserts, { circular });
  if (ligation.products.length === 0) {
    return {
      product: null,
      order: [],
      reason: "goldenGate: no compatible Type IIS overhang assembly was found",
    };
  }
  if (ligation.products.length > 1) {
    return {
      product: null,
      order: [],
      reason: "goldenGate: Type IIS overhang assembly is ambiguous",
    };
  }

  const orders = circular
    ? enumerateCircularOrders(inserts)
    : enumerateLinearOrders(inserts);
  if (orders.length !== 1) {
    return {
      product: null,
      order: [],
      reason:
        orders.length === 0
          ? "goldenGate: no unique directional order matches the ligation product"
          : "goldenGate: Type IIS overhang order is ambiguous",
    };
  }

  const product = ligation.products[0];
  if (hasRecognitionSite(product, enzyme, product.circular)) {
    return {
      product: null,
      order: [],
      reason: `goldenGate: assembled product still contains ${enzyme.name} recognition site`,
    };
  }

  return {
    product,
    order: orders[0].map((entry) => entry.index),
    orientations: orders[0].map((entry) => entry.orientation),
    junctions: product.junctions || [],
    insertLengths: inserts.map((fragment) => length(fragment)),
  };
};

export default goldenGate;
