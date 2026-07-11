// Deterministic methylation-aware restriction-site filtering for Tools > Enzymes.
//
// Interface contract for UI/command callers:
//   methylationAwareRestrictionScan(sequence, enzymes, opts?) -> {
//     ok:boolean,
//     cutSites:{
//       enzyme:string, cut:number, start:number, end:number, strand:1|-1,
//       site:string, matched:string, crossesOrigin:boolean
//     }[],
//     blockedSites:{
//       enzyme:string, cut:number, start:number, end:number, strand:1|-1,
//       site:string, matched:string, crossesOrigin:boolean,
//       blockedBy:{ ruleId:string, offset:number, modification:{pos,type,strand} }[]
//     }[],
//     enzymeResults:{
//       enzyme:string, totalSites:number, cutCount:number,
//       blockedCount:number, cutPositions:number[], blockedPositions:number[]
//     }[],
//     summary:{
//       enzymeCount:number, totalSites:number, cutCount:number,
//       blockedCount:number, ruleCount:number, modificationCount:number
//     },
//     warnings:string[],
//     reason?:string
//   }
//
// Input convention:
// - `enzymes` use the src/features/enzymes/restrictionEnzymes.js EnzymeEntry
//   shape: { name, site, cutTop, cutBottom, overhang, length }.
// - `opts.modifications` are user/provenance supplied records:
//     { pos:number, type?:string, strand?:1|-1|0 }
//   `pos` is a 0-based coordinate on the normalized top-strand sequence.
//   `strand` is optional; omitted/0 means the modification can satisfy either
//   binding-strand rule.
// - `opts.rules` are also caller supplied, not bundled reference data:
//     { id?:string, enzyme:string|string[]|"*", offsets:number[],
//       modification?:string|string[], strands?:(1|-1)[] }
//   `offsets` are 0-based offsets inside the enzyme recognition sequence in
//   the enzyme's own 5'->3' site orientation. For reverse-strand matches, an
//   offset maps to top-strand coordinate `start + site.length - 1 - offset`.
//
// Compliance boundary:
// - This file does not ship methylation sensitivity tables from REBASE or any
//   commercial vendor. It only applies explicit caller-provided rules to the
//   sequence and enzyme entries already present in the local deterministic
//   engine.

import { normalizeSeq } from "../sequencing/circularAlign.js";

const IUPAC = Object.freeze({
  A: "A",
  C: "C",
  G: "G",
  T: "T",
  R: "AG",
  Y: "CT",
  S: "GC",
  W: "AT",
  K: "GT",
  M: "AC",
  B: "CGT",
  D: "AGT",
  H: "ACT",
  V: "ACG",
  N: "ACGT",
});

const RC_IUPAC = Object.freeze({
  A: "T",
  C: "G",
  G: "C",
  T: "A",
  R: "Y",
  Y: "R",
  S: "S",
  W: "W",
  K: "M",
  M: "K",
  B: "V",
  D: "H",
  H: "D",
  V: "B",
  N: "N",
});

const asArray = (value) =>
  Array.isArray(value) ? value : value == null ? [] : [value];

const mod = (value, length) => ((value % length) + length) % length;

const reverseComplementSite = (site) =>
  site
    .toUpperCase()
    .split("")
    .reverse()
    .map((base) => RC_IUPAC[base] || "N")
    .join("");

const isPalindrome = (site) => site === reverseComplementSite(site);

const baseMatches = (siteLetter, seqBase) => {
  if (seqBase === "N") return false;
  const allowed = IUPAC[siteLetter];
  return allowed ? allowed.includes(seqBase) : false;
};

const matchesAt = (seq, pattern, start, circular) => {
  const n = seq.length;
  for (let k = 0; k < pattern.length; k += 1) {
    let index = start + k;
    if (index >= n) {
      if (!circular) return false;
      index -= n;
    }
    if (!baseMatches(pattern[k], seq[index])) return false;
  }
  return true;
};

const sliceMatch = (seq, start, length, circular) => {
  const out = [];
  for (let i = 0; i < length; i += 1) {
    const index = start + i;
    if (index >= seq.length && !circular) break;
    out.push(seq[mod(index, seq.length)]);
  }
  return out.join("");
};

const enzymeValid = (enzyme) =>
  enzyme &&
  typeof enzyme.name === "string" &&
  typeof enzyme.site === "string" &&
  Number.isFinite(enzyme.cutTop) &&
  Number.isFinite(enzyme.cutBottom);

const normalizeRule = (rule, index) => {
  if (!rule || typeof rule !== "object") return null;
  const offsets = asArray(rule.offsets ?? rule.modifiedOffsets)
    .map(Number)
    .filter((offset) => Number.isInteger(offset) && offset >= 0);
  if (!offsets.length) return null;
  return {
    id: String(rule.id || `rule-${index + 1}`),
    enzymes: asArray(rule.enzyme ?? rule.enzymes ?? "*").map((name) =>
      String(name).toLowerCase(),
    ),
    offsets,
    modifications: asArray(rule.modification ?? rule.modifications).map(
      (type) => String(type).toLowerCase(),
    ),
    strands: asArray(rule.strand ?? rule.strands)
      .map(Number)
      .filter((strand) => strand === 1 || strand === -1),
  };
};

const normalizeModification = (modification, seqLength) => {
  if (!modification || typeof modification !== "object") return null;
  const pos = Number(modification.pos ?? modification.position);
  if (!Number.isFinite(pos)) return null;
  const strand = Number(modification.strand ?? 0);
  return {
    pos: mod(Math.trunc(pos), seqLength),
    type:
      modification.type == null
        ? null
        : String(modification.type).toLowerCase(),
    strand: strand === 1 || strand === -1 ? strand : 0,
  };
};

const ruleMatchesEnzyme = (rule, enzyme) =>
  rule.enzymes.includes("*") ||
  rule.enzymes.includes(enzyme.name.toLowerCase());

const ruleMatchesStrand = (rule, strand) =>
  !rule.strands.length || rule.strands.includes(strand);

const ruleMatchesModification = (rule, modification, strand) => {
  if (rule.modifications.length) {
    if (!modification.type || !rule.modifications.includes(modification.type)) {
      return false;
    }
  }
  return modification.strand === 0 || modification.strand === strand;
};

const findSiteInstances = (seq, enzyme, circular) => {
  const site = enzyme.site.toUpperCase();
  const length = site.length;
  if (!seq.length || !length || (length > seq.length && !circular)) return [];

  const patterns = [{ strand: 1, pattern: site }];
  if (!isPalindrome(site)) {
    patterns.push({ strand: -1, pattern: reverseComplementSite(site) });
  }

  const lastStart = circular ? seq.length - 1 : seq.length - length;
  const instances = [];
  for (const { strand, pattern } of patterns) {
    for (let start = 0; start <= lastStart; start += 1) {
      if (!matchesAt(seq, pattern, start, circular)) continue;
      const cut =
        strand === 1
          ? start + enzyme.cutTop
          : start + (length - enzyme.cutBottom);
      instances.push({
        enzyme: enzyme.name,
        cut: mod(cut, seq.length),
        start,
        end: start + length,
        strand,
        site,
        matched: sliceMatch(seq, start, length, circular),
        crossesOrigin: circular && start + length > seq.length,
      });
    }
  }
  return instances.sort((a, b) => a.cut - b.cut || a.start - b.start);
};

const offsetToTopPosition = (instance, offset, seqLength) =>
  instance.strand === 1
    ? mod(instance.start + offset, seqLength)
    : mod(instance.start + instance.site.length - 1 - offset, seqLength);

const blockedByRules = (instance, rules, modifications, seqLength, enzyme) => {
  const blockedBy = [];
  for (const rule of rules) {
    if (
      !ruleMatchesEnzyme(rule, enzyme) ||
      !ruleMatchesStrand(rule, instance.strand)
    ) {
      continue;
    }
    for (const offset of rule.offsets) {
      if (offset >= instance.site.length) continue;
      const pos = offsetToTopPosition(instance, offset, seqLength);
      const modification = modifications.find(
        (item) =>
          item.pos === pos &&
          ruleMatchesModification(rule, item, instance.strand),
      );
      if (modification) {
        blockedBy.push({
          ruleId: rule.id,
          offset,
          modification: {
            pos: modification.pos,
            type: modification.type,
            strand: modification.strand,
          },
        });
      }
    }
  }
  return blockedBy;
};

const uniqueSorted = (values) =>
  [...new Set(values)].sort((a, b) => Number(a) - Number(b));

const fail = (reason) => ({
  ok: false,
  cutSites: [],
  blockedSites: [],
  enzymeResults: [],
  summary: {
    enzymeCount: 0,
    totalSites: 0,
    cutCount: 0,
    blockedCount: 0,
    ruleCount: 0,
    modificationCount: 0,
  },
  warnings: [],
  reason,
});

export const methylationAwareRestrictionScan = (
  sequence,
  enzymes,
  { circular = false, modifications = [], rules = [] } = {},
) => {
  if (typeof sequence !== "string") {
    return fail("methylationAwareRestrictionScan: sequence must be a string");
  }
  const seq = normalizeSeq(sequence);
  if (!seq.length) {
    return fail("methylationAwareRestrictionScan: sequence is empty");
  }

  const enzymeList = asArray(enzymes).filter(enzymeValid);
  if (!enzymeList.length) {
    return fail(
      "methylationAwareRestrictionScan: at least one valid enzyme is required",
    );
  }

  const warnings = [];
  const ruleList = asArray(rules).map(normalizeRule).filter(Boolean);
  const modificationList = asArray(modifications)
    .map((item) => normalizeModification(item, seq.length))
    .filter(Boolean);
  if (!ruleList.length) warnings.push("no methylation rules supplied");
  if (asArray(rules).length !== ruleList.length) {
    warnings.push("some methylation rules were ignored as invalid");
  }
  if (asArray(modifications).length !== modificationList.length) {
    warnings.push("some methylation modifications were ignored as invalid");
  }

  const cutSites = [];
  const blockedSites = [];
  const enzymeResults = [];

  for (const enzyme of enzymeList) {
    const instances = findSiteInstances(seq, enzyme, circular);
    const enzymeCutSites = [];
    const enzymeBlockedSites = [];

    for (const instance of instances) {
      const blockedBy = blockedByRules(
        instance,
        ruleList,
        modificationList,
        seq.length,
        enzyme,
      );
      if (blockedBy.length) {
        const blocked = { ...instance, blockedBy };
        blockedSites.push(blocked);
        enzymeBlockedSites.push(blocked);
      } else {
        cutSites.push(instance);
        enzymeCutSites.push(instance);
      }
    }

    enzymeResults.push({
      enzyme: enzyme.name,
      totalSites: instances.length,
      cutCount: enzymeCutSites.length,
      blockedCount: enzymeBlockedSites.length,
      cutPositions: uniqueSorted(enzymeCutSites.map((site) => site.cut)),
      blockedPositions: uniqueSorted(
        enzymeBlockedSites.map((site) => site.cut),
      ),
    });
  }

  return {
    ok: true,
    cutSites: cutSites.sort(
      (a, b) => a.cut - b.cut || a.enzyme.localeCompare(b.enzyme),
    ),
    blockedSites: blockedSites.sort(
      (a, b) => a.cut - b.cut || a.enzyme.localeCompare(b.enzyme),
    ),
    enzymeResults,
    summary: {
      enzymeCount: enzymeList.length,
      totalSites: cutSites.length + blockedSites.length,
      cutCount: cutSites.length,
      blockedCount: blockedSites.length,
      ruleCount: ruleList.length,
      modificationCount: modificationList.length,
    },
    warnings,
  };
};

export default methylationAwareRestrictionScan;
