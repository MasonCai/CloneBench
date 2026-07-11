// Caller-supplied recombination-site assembly for Tools > Clone.
//
// Interface contract for UI/command callers:
//   recombinationAssembly(parts, sites, opts?) -> {
//     product:Dseq|null,
//     order:number[],
//     orientations:(1|-1)[],
//     junctions:{ pos:number, site:string, seq:string, leftPart:number, rightPart:number }[],
//     reason?:string
//   }
//
// Model and compliance boundary:
// - `sites` are caller-supplied records `{ name:string, sequence:string }`.
//   This engine ships no proprietary recombination-site database, commercial
//   kit recipe, or vendor naming scheme.
// - Each oriented part must have exactly one recognized left terminal site and
//   exactly one recognized right terminal site. Adjacent parts are compatible
//   when the previous right-site name equals the next left-site name.
// - Assembly keeps one copy of each junction site. For circular assembly, the
//   closing right terminal site is dropped because the product already starts
//   with the same site. Failure returns `{ product:null, reason }`; no guessed
//   product is emitted.
// - This is deterministic sequence geometry, not a wet-lab efficiency model.

import { normalizeSeq } from "../sequencing/circularAlign.js";
import { circularize, fromBlunt, length, reverseComplement } from "./dseq.js";

const DEFAULTS = Object.freeze({
  circular: true,
  minSiteLength: 6,
});

const fail = (reason) => ({
  product: null,
  order: [],
  orientations: [],
  junctions: [],
  reason,
});

const asArray = (value) =>
  Array.isArray(value) ? value : value == null ? [] : [value];

const dseqFrom = (part) => {
  if (part?.watson && part?.crick) return part;
  if (typeof part === "string") return fromBlunt(part);
  if (typeof part?.sequence === "string") return fromBlunt(part.sequence);
  return null;
};

const normalizeSites = (sites, minSiteLength) => {
  const normalized = [];
  const seenNames = new Set();
  const seenSeqs = new Set();
  for (const site of asArray(sites)) {
    const name = String(site?.name || "").trim();
    const seq = normalizeSeq(site?.sequence || "");
    if (!name || seq.length < minSiteLength) continue;
    const nameKey = name.toLowerCase();
    if (seenNames.has(nameKey) || seenSeqs.has(seq)) {
      return {
        reason: "recombinationAssembly: duplicate site name or sequence",
      };
    }
    seenNames.add(nameKey);
    seenSeqs.add(seq);
    normalized.push(Object.freeze({ name, seq }));
  }
  if (!normalized.length) {
    return {
      reason: "recombinationAssembly: at least one valid site is required",
    };
  }
  return { sites: Object.freeze(normalized) };
};

const terminalMatches = (seq, sites, side) =>
  sites.filter((site) =>
    side === "left" ? seq.startsWith(site.seq) : seq.endsWith(site.seq),
  );

const orientedPart = (dseq, index, orientation, sites) => {
  const molecule = orientation === 1 ? dseq : reverseComplement(dseq);
  const seq = molecule.watson;
  const left = terminalMatches(seq, sites, "left");
  const right = terminalMatches(seq, sites, "right");
  if (left.length !== 1 || right.length !== 1) return null;
  if (left[0].seq.length + right[0].seq.length > seq.length) return null;
  return Object.freeze({
    index,
    orientation,
    molecule,
    seq,
    left: left[0],
    right: right[0],
    core: seq.slice(left[0].seq.length, seq.length - right[0].seq.length),
  });
};

const partOrientations = (part, index, sites) =>
  [1, -1]
    .map((orientation) => orientedPart(part, index, orientation, sites))
    .filter(Boolean);

const keyForAssembly = (assembly) =>
  assembly.map((item) => `${item.index}:${item.orientation}`).join("|");

const rotateToSmallestPart = (assembly) => {
  let best = assembly;
  for (let i = 1; i < assembly.length; i += 1) {
    const rotated = assembly.slice(i).concat(assembly.slice(0, i));
    if (keyForAssembly(rotated) < keyForAssembly(best)) best = rotated;
  }
  return best;
};

const compatible = (leftPart, rightPart) =>
  leftPart.right.name === rightPart.left.name;

const findAssemblies = (orientationChoices, circular) => {
  const assemblies = [];
  const used = new Set();

  const extend = (chain) => {
    if (chain.length === orientationChoices.length) {
      if (!circular || compatible(chain[chain.length - 1], chain[0])) {
        assemblies.push(circular ? rotateToSmallestPart(chain) : chain);
      }
      return;
    }

    const last = chain[chain.length - 1];
    for (let i = 0; i < orientationChoices.length; i += 1) {
      if (used.has(i)) continue;
      for (const candidate of orientationChoices[i]) {
        if (last && !compatible(last, candidate)) continue;
        used.add(i);
        extend([...chain, candidate]);
        used.delete(i);
      }
    }
  };

  for (let i = 0; i < orientationChoices.length; i += 1) {
    used.add(i);
    for (const candidate of orientationChoices[i]) extend([candidate]);
    used.delete(i);
  }

  const unique = new Map();
  for (const assembly of assemblies)
    unique.set(keyForAssembly(assembly), assembly);
  return [...unique.values()];
};

const buildProduct = (assembly, circular) => {
  let seq = assembly[0].seq;
  const junctions = [];
  let pos = assembly[0].seq.length - assembly[0].right.seq.length;

  for (let i = 1; i < assembly.length; i += 1) {
    const previous = assembly[i - 1];
    const current = assembly[i];
    junctions.push({
      pos,
      site: previous.right.name,
      seq: previous.right.seq,
      leftPart: previous.index,
      rightPart: current.index,
    });
    seq += current.seq.slice(current.left.seq.length);
    pos = seq.length - current.right.seq.length;
  }

  if (circular) {
    const last = assembly[assembly.length - 1];
    const first = assembly[0];
    junctions.push({
      pos,
      site: last.right.name,
      seq: last.right.seq,
      leftPart: last.index,
      rightPart: first.index,
    });
    seq = seq.slice(0, seq.length - last.right.seq.length);
  }

  const product = circular ? circularize(fromBlunt(seq)) : fromBlunt(seq);
  return {
    product,
    junctions: junctions.map((junction) => ({
      ...junction,
      pos: junction.pos % length(product),
    })),
  };
};

export const recombinationAssembly = (
  parts,
  sites,
  { circular = DEFAULTS.circular, minSiteLength = DEFAULTS.minSiteLength } = {},
) => {
  const partList = asArray(parts).map(dseqFrom);
  if (!partList.length || partList.some((part) => !part)) {
    return fail(
      "recombinationAssembly: parts must be Dseq, sequence objects, or strings",
    );
  }
  if (partList.length < 2) {
    return fail("recombinationAssembly: at least two parts are required");
  }

  const siteResult = normalizeSites(sites, minSiteLength);
  if (siteResult.reason) return fail(siteResult.reason);
  const { sites: siteList } = siteResult;

  const orientationChoices = partList.map((part, index) =>
    partOrientations(part, index, siteList),
  );
  const badPart = orientationChoices.findIndex(
    (choices) => choices.length === 0,
  );
  if (badPart !== -1) {
    return fail(
      `recombinationAssembly: part ${badPart} does not have unique terminal sites`,
    );
  }

  const assemblies = findAssemblies(orientationChoices, circular);
  if (assemblies.length === 0) {
    return fail(
      "recombinationAssembly: no closed compatible site order was found",
    );
  }
  if (assemblies.length > 1) {
    return fail("recombinationAssembly: site order is ambiguous");
  }

  const assembly = assemblies[0];
  const { product, junctions } = buildProduct(assembly, circular);
  return {
    product,
    order: assembly.map((item) => item.index),
    orientations: assembly.map((item) => item.orientation),
    junctions,
  };
};

export default recombinationAssembly;
