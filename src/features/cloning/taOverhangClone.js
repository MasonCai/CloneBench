// Deterministic A/T single-base overhang cloning engine for Tools > Clone.
//
// Interface contract for UI/command callers:
//   taOverhangClone({
//     vector: Dseq | string | { sequence:string, circular?:boolean },
//     insert: Dseq | string | { sequence:string, circular?:boolean },
//     vectorOverhang?: "T",
//     insertOverhang?: "A",
//     circular?: boolean
//   }) -> {
//     product: Dseq | null,
//     products: { product:Dseq, junctions:object[], orientation:"forward"|"reverse"|"unknown" }[],
//     junctions: object[],
//     summary: {
//       productCount, vectorLength, insertLength,
//       vectorOverhang, insertOverhang, nonDirectional
//     },
//     warnings:string[],
//     reason?: string
//   }
//
// Geometry:
// - Raw string/object inputs are interpreted as the double-stranded core of a
//   linear fragment. The engine adds a one-base 3' overhang to both ends using
//   the requested overhang base. This models generic A/T-end cloning without
//   naming or encoding any commercial kit workflow.
// - Supplied Dseq inputs are used as-is and must already have matching 3'
//   single-base overhangs on both ends.
// - The vector is anchored in its supplied orientation; insert orientation is
//   enumerated by ligate(). A/T cloning is therefore non-directional unless the
//   insert is reverse-complement symmetric.
// - Failure paths return product:null with a reason and never emit an apparent
//   clone when overhang polarity, sequence, or complementarity is wrong.

import {
  normalizeSeq,
  reverseComplement as rcSeq,
} from "../analysis/codonTable.js";
import { fromOverhangs, leftEnd, length, rightEnd } from "./dseq.js";
import { compatibleEnds, ligate } from "./ligate.js";

const DEFAULT_VECTOR_OVERHANG = "T";
const DEFAULT_INSERT_OVERHANG = "A";

const normalizeBase = (value, label) => {
  const base = normalizeSeq(value || "");
  if (!/^[ACGT]$/.test(base)) {
    return { reason: `taOverhangClone: ${label} must be one A/C/G/T base` };
  }
  return { base };
};

const isDseq = (value) =>
  !!value &&
  typeof value === "object" &&
  typeof value.watson === "string" &&
  typeof value.crick === "string" &&
  typeof value.ovhg === "number";

const rawSequence = (value) => {
  if (typeof value === "string") return value;
  if (value && typeof value.sequence === "string") return value.sequence;
  return "";
};

const withEndMeta = (fragment, label, overhang) =>
  Object.freeze({
    ...fragment,
    ends: Object.freeze({
      left: Object.freeze({ enzyme: `3'-${overhang} ${label}` }),
      right: Object.freeze({ enzyme: `3'-${overhang} ${label}` }),
    }),
  });

export const addThreePrimeOverhangs = (
  sequence,
  overhangBase,
  label = "end",
) => {
  const seq = normalizeSeq(sequence);
  if (!seq.length) {
    return {
      fragment: null,
      reason: `taOverhangClone: ${label} sequence must contain DNA bases`,
    };
  }
  if (seq.includes("N")) {
    return {
      fragment: null,
      reason: `taOverhangClone: ${label} sequence cannot contain N`,
    };
  }
  const baseResult = normalizeBase(overhangBase, `${label} overhang`);
  if (baseResult.reason) return { fragment: null, reason: baseResult.reason };

  const { base } = baseResult;
  return {
    fragment: withEndMeta(
      fromOverhangs(seq + base, rcSeq(seq) + base, -1),
      label,
      base,
    ),
  };
};

const validateThreePrimeEnds = (fragment, overhang, label) => {
  if (!fragment || fragment.circular) {
    return `taOverhangClone: ${label} must be a linear Dseq fragment`;
  }
  const left = leftEnd(fragment);
  const right = rightEnd(fragment);
  if (
    left?.kind !== "3'" ||
    right?.kind !== "3'" ||
    left.seq !== overhang ||
    right.seq !== overhang
  ) {
    return `taOverhangClone: ${label} must have matching 3' ${overhang} overhangs on both ends`;
  }
  return null;
};

const prepareFragment = (value, overhang, label) => {
  if (isDseq(value)) {
    const invalid = validateThreePrimeEnds(value, overhang, label);
    return invalid
      ? { fragment: null, reason: invalid }
      : { fragment: withEndMeta(value, label, overhang) };
  }
  if (value?.circular) {
    return {
      fragment: null,
      reason: `taOverhangClone: ${label} input must be linearized`,
    };
  }
  return addThreePrimeOverhangs(rawSequence(value), overhang, label);
};

const orientationFor = (product, insertCore) => {
  const forward = normalizeSeq(insertCore);
  const reverse = rcSeq(forward);
  const seq = product.watson;
  const hasForward = forward.length > 0 && seq.includes(forward);
  const hasReverse = reverse.length > 0 && seq.includes(reverse);
  if (hasForward && !hasReverse) return "forward";
  if (hasReverse && !hasForward) return "reverse";
  return "unknown";
};

const cloneKey = (entry) =>
  [
    entry.product.watson,
    entry.product.crick,
    entry.orientation,
    ...(entry.junctions || []).map(
      (junction) =>
        `${junction.pos}:${junction.leftEnzyme || ""}:${junction.rightEnzyme || ""}`,
    ),
  ].join("|");

export const taOverhangClone = ({
  vector,
  insert,
  vectorOverhang = DEFAULT_VECTOR_OVERHANG,
  insertOverhang = DEFAULT_INSERT_OVERHANG,
  circular = true,
} = {}) => {
  const vectorBase = normalizeBase(vectorOverhang, "vectorOverhang");
  if (vectorBase.reason) {
    return {
      product: null,
      products: [],
      junctions: [],
      summary: null,
      warnings: [],
      reason: vectorBase.reason,
    };
  }
  const insertBase = normalizeBase(insertOverhang, "insertOverhang");
  if (insertBase.reason) {
    return {
      product: null,
      products: [],
      junctions: [],
      summary: null,
      warnings: [],
      reason: insertBase.reason,
    };
  }

  const right = { kind: "3'", seq: vectorBase.base };
  const left = { kind: "3'", seq: insertBase.base };
  if (!compatibleEnds(right, left)) {
    return {
      product: null,
      products: [],
      junctions: [],
      summary: null,
      warnings: [],
      reason:
        "taOverhangClone: vector and insert single-base overhangs are not complementary",
    };
  }

  const vectorPrepared = prepareFragment(vector, vectorBase.base, "vector");
  if (vectorPrepared.reason) {
    return {
      product: null,
      products: [],
      junctions: [],
      summary: null,
      warnings: [],
      reason: vectorPrepared.reason,
    };
  }
  const insertPrepared = prepareFragment(insert, insertBase.base, "insert");
  if (insertPrepared.reason) {
    return {
      product: null,
      products: [],
      junctions: [],
      summary: null,
      warnings: [],
      reason: insertPrepared.reason,
    };
  }

  const ligation = ligate([vectorPrepared.fragment, insertPrepared.fragment], {
    circular,
  });
  const insertCore = isDseq(insert)
    ? insert.watson.slice(0, Math.max(0, insert.watson.length - 1))
    : rawSequence(insert);
  const seen = new Set();
  const products = [];
  for (const product of ligation.products) {
    const entry = Object.freeze({
      product,
      junctions: product.junctions || [],
      orientation: orientationFor(product, insertCore),
    });
    const key = cloneKey(entry);
    if (!seen.has(key)) {
      seen.add(key);
      products.push(entry);
    }
  }

  products.sort(
    (a, b) =>
      length(a.product) - length(b.product) ||
      a.product.watson.localeCompare(b.product.watson) ||
      a.orientation.localeCompare(b.orientation),
  );

  const warnings =
    products.length > 1
      ? [
          "A/T overhang cloning is non-directional; multiple insert orientations were produced",
        ]
      : [];
  if (products.length === 0) {
    return {
      product: null,
      products: [],
      junctions: [],
      summary: {
        productCount: 0,
        vectorLength: length(vectorPrepared.fragment),
        insertLength: length(insertPrepared.fragment),
        vectorOverhang: vectorBase.base,
        insertOverhang: insertBase.base,
        nonDirectional: false,
      },
      warnings,
      reason: "taOverhangClone: no compatible A/T overhang ligation product",
    };
  }

  return {
    product: products[0].product,
    products,
    junctions: products[0].junctions,
    summary: {
      productCount: products.length,
      vectorLength: length(vectorPrepared.fragment),
      insertLength: length(insertPrepared.fragment),
      vectorOverhang: vectorBase.base,
      insertOverhang: insertBase.base,
      nonDirectional: products.length > 1,
    },
    warnings,
  };
};

export default taOverhangClone;
