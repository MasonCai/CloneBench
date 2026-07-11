// Restriction-enzyme cloning workflow (C cloning engine §3). Pure JS only.
//
// Interface contract for UI/command callers:
//   restrictionClone({
//     vector: Dseq,
//     insert: Dseq,
//     enzymes: EnzymeEntry[]
//   }) -> {
//     product: Dseq | null,
//     junctions: { pos: number, leftEnzyme: string|null, rightEnzyme: string|null }[],
//     reason?: string,
//     products?: { product: Dseq, junctions: Junction[] }[]
//   }
//
// EnzymeEntry uses the src/features/enzymes/restrictionEnzymes.js shape:
// { name, site, cutTop, cutBottom, overhang, length }.
//
// Geometry contract:
// - digest(vector, enzymes) and digest(insert, enzymes) provide Dseq fragments
//   with `ends.left/right.enzyme` metadata.
// - Candidate vector/insert fragments must have both ends created by restriction
//   cuts; uncut fragments and terminal flanks are not silently cloned.
// - ligate([vectorBackbone, insertFragment], { circular: true }) performs the
//   end-compatibility checks. Ambiguous/non-directional single-enzyme cloning is
//   returned as multiple products; `product` is the first deterministic product.
import { digest } from "./digest.js";
import { length } from "./dseq.js";
import { ligate } from "./ligate.js";

const asArray = (enzymes) => {
  if (!enzymes) return [];
  return Array.isArray(enzymes) ? enzymes : [enzymes];
};

const hasCutEnds = (fragment) =>
  !!fragment?.ends?.left?.enzyme && !!fragment?.ends?.right?.enzyme;

const sortLargestFirst = (fragments) =>
  fragments.slice().sort((a, b) => length(b) - length(a) || a.start - b.start);

const candidateFragments = (template, enzymes) =>
  sortLargestFirst(digest(template, enzymes).filter(hasCutEnds));

const largestFragments = (fragments) => {
  if (fragments.length === 0) return [];
  const maxLength = length(fragments[0]);
  return fragments.filter((fragment) => length(fragment) === maxLength);
};

const cloneKey = (clone) =>
  [
    clone.product.watson,
    clone.product.crick,
    ...(clone.junctions || []).map(
      (j) => `${j.pos}:${j.leftEnzyme || ""}:${j.rightEnzyme || ""}`,
    ),
  ].join("|");

export const restrictionClone = ({ vector, insert, enzymes } = {}) => {
  const enzymeList = asArray(enzymes).filter(Boolean);
  if (enzymeList.length === 0) {
    return {
      product: null,
      junctions: [],
      reason: "restrictionClone: at least one enzyme is required",
    };
  }

  const vectorFragments = largestFragments(
    candidateFragments(vector, enzymeList),
  );
  if (vectorFragments.length === 0) {
    return {
      product: null,
      junctions: [],
      reason: "restrictionClone: vector did not yield a cut backbone fragment",
    };
  }

  const insertFragments = candidateFragments(insert, enzymeList);
  if (insertFragments.length === 0) {
    return {
      product: null,
      junctions: [],
      reason: "restrictionClone: insert did not yield a cut insert fragment",
    };
  }

  const products = [];
  const seen = new Set();
  for (const vectorFragment of vectorFragments) {
    for (const insertFragment of insertFragments) {
      const ligation = ligate([vectorFragment, insertFragment], {
        circular: true,
      });
      for (const product of ligation.products) {
        const clone = Object.freeze({
          product,
          junctions: product.junctions || [],
        });
        const key = cloneKey(clone);
        if (!seen.has(key)) {
          seen.add(key);
          products.push(clone);
        }
      }
    }
  }

  products.sort(
    (a, b) =>
      length(a.product) - length(b.product) ||
      a.product.watson.localeCompare(b.product.watson),
  );

  if (products.length === 0) {
    return {
      product: null,
      junctions: [],
      reason:
        "restrictionClone: no compatible vector/insert ligation product was found",
    };
  }

  return {
    product: products[0].product,
    junctions: products[0].junctions,
    products,
  };
};

export default restrictionClone;
