// Deterministic custom restriction-enzyme library builder for Tools > Enzymes.
//
// Interface contract for UI/command callers:
//   customEnzymeLibrary(entries, {
//     builtIns?: EnzymeEntry[],
//     includeBuiltIns?: boolean,
//     favoriteNames?: string[],
//     panels?: Record<string, string[]>,
//     maxCutOffset?: number
//   }) -> {
//     ok: boolean,
//     toolId: "custom-enzyme-library",
//     enzymes: EnzymeEntry[],
//     favorites: EnzymeEntry[],
//     panels: { name:string, enzymes:EnzymeEntry[], missing:string[] }[],
//     summary: {
//       customCount:number,
//       builtInCount:number,
//       totalCount:number,
//       favoriteCount:number,
//       panelCount:number,
//       warningCount:number,
//       errorCount:number
//     },
//     warnings:string[],
//     errors:string[],
//     reason?: string
//   }
//
// EnzymeEntry follows src/features/enzymes/restrictionEnzymes.js:
//   { name, site, cutTop, cutBottom, overhang:"5'"|"3'"|"blunt", length }
//
// Geometry and safety conventions:
// - `site` is an IUPAC DNA recognition sequence written 5'->3' on the top
//   strand. User records may include ambiguity codes, but an all-N site is
//   rejected because it would report non-informative cuts everywhere.
// - `cutTop` and `cutBottom` are 0-based bond offsets from the start of the
//   recognition site in the same coordinate convention as the built-in enzyme
//   registry. Offsets may be outside the recognition site for Type IIS-like
//   custom enzymes, up to `maxCutOffset`.
// - overhang is derived from cut geometry. A supplied overhang must match the
//   derived geometry; the engine refuses to silently fix contradictory input.
// - Built-in enzyme names are reserved by default to prevent accidental shadow
//   copies of curated entries. UI can still display built-ins by setting
//   includeBuiltIns:true.

import { ENZYMES } from "./restrictionEnzymes.js";

const TOOL_ID = "custom-enzyme-library";
const IUPAC_SITE = /^[ACGTRYSWKMBDHVN]+$/;
const CONCRETE_BASE = /[ACGT]/;
const VALID_OVERHANGS = new Set(["5'", "3'", "blunt"]);

const normalizeName = (name) => String(name || "").trim();
const keyFor = (name) => normalizeName(name).toUpperCase();

const asInteger = (value) =>
  Number.isInteger(value)
    ? value
    : Number.isFinite(value)
      ? Math.trunc(value)
      : NaN;

const deriveOverhang = (cutTop, cutBottom) => {
  if (cutBottom > cutTop) return "5'";
  if (cutBottom < cutTop) return "3'";
  return "blunt";
};

const publicEntry = (entry) =>
  Object.freeze({
    name: entry.name,
    site: entry.site,
    cutTop: entry.cutTop,
    cutBottom: entry.cutBottom,
    overhang: entry.overhang,
    length: entry.length,
  });

const normalizeBuiltIn = (entry) =>
  publicEntry({
    name: normalizeName(entry.name),
    site: String(entry.site || "").toUpperCase(),
    cutTop: asInteger(entry.cutTop),
    cutBottom: asInteger(entry.cutBottom),
    overhang: entry.overhang,
    length: String(entry.site || "").length,
  });

const validateCustomEntry = (entry, index, maxCutOffset) => {
  if (!entry || typeof entry !== "object") {
    return { error: `entry[${index}] must be an enzyme object` };
  }

  const name = normalizeName(entry.name);
  if (!name) return { error: `entry[${index}] is missing name` };

  const site = String(entry.site || "")
    .toUpperCase()
    .replace(/\s+/g, "");
  if (!site) return { error: `${name}: site is required` };
  if (!IUPAC_SITE.test(site)) {
    return { error: `${name}: site contains unsupported IUPAC letters` };
  }
  if (!CONCRETE_BASE.test(site)) {
    return { error: `${name}: site must include at least one concrete base` };
  }

  // Enforce the "must be integers" contract on the RAW input. Running the
  // values through asInteger first would truncate a fractional offset
  // (1.5 -> 1) and silently accept it, quietly moving where the custom enzyme
  // cuts (and thus its overhang) without telling the user.
  if (!Number.isInteger(entry.cutTop) || !Number.isInteger(entry.cutBottom)) {
    return { error: `${name}: cutTop and cutBottom must be integers` };
  }
  const cutTop = entry.cutTop;
  const cutBottom = entry.cutBottom;
  if (
    cutTop < 0 ||
    cutBottom < 0 ||
    cutTop > maxCutOffset ||
    cutBottom > maxCutOffset
  ) {
    return {
      error: `${name}: cut offsets must be between 0 and ${maxCutOffset}`,
    };
  }

  const overhang = deriveOverhang(cutTop, cutBottom);
  if (entry.overhang != null) {
    const supplied = String(entry.overhang);
    if (!VALID_OVERHANGS.has(supplied)) {
      return { error: `${name}: overhang must be 5', 3', or blunt` };
    }
    if (supplied !== overhang) {
      return {
        error: `${name}: overhang ${supplied} contradicts cut geometry ${overhang}`,
      };
    }
  }

  return {
    enzyme: publicEntry({
      name,
      site,
      cutTop,
      cutBottom,
      overhang,
      length: site.length,
    }),
  };
};

const buildNameIndex = (enzymes) => {
  const index = new Map();
  for (const enzyme of enzymes) index.set(keyFor(enzyme.name), enzyme);
  return index;
};

const resolveNames = (names, index, label, warnings) => {
  const enzymes = [];
  const missing = [];
  const seen = new Set();
  for (const rawName of names || []) {
    const name = normalizeName(rawName);
    const key = keyFor(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const enzyme = index.get(key);
    if (enzyme) {
      enzymes.push(enzyme);
    } else {
      missing.push(name);
      warnings.push(`${label}: enzyme not found: ${name}`);
    }
  }
  return { enzymes, missing };
};

export const customEnzymeLibrary = (
  entries = [],
  {
    builtIns = ENZYMES,
    includeBuiltIns = false,
    favoriteNames = [],
    panels = {},
    maxCutOffset = 50,
  } = {},
) => {
  const errors = [];
  const warnings = [];
  const customEntries = Array.isArray(entries) ? entries : [];
  if (!Array.isArray(entries)) {
    errors.push("entries must be an array");
  }

  const normalizedBuiltIns = (Array.isArray(builtIns) ? builtIns : []).map(
    normalizeBuiltIn,
  );
  const reservedBuiltInNames = new Set(
    normalizedBuiltIns.map((entry) => keyFor(entry.name)),
  );
  const custom = [];
  const customNames = new Set();

  for (const [index, entry] of customEntries.entries()) {
    const result = validateCustomEntry(entry, index, maxCutOffset);
    if (result.error) {
      errors.push(result.error);
      continue;
    }
    const key = keyFor(result.enzyme.name);
    if (customNames.has(key)) {
      errors.push(`${result.enzyme.name}: duplicate custom enzyme name`);
      continue;
    }
    if (reservedBuiltInNames.has(key)) {
      errors.push(`${result.enzyme.name}: name conflicts with built-in enzyme`);
      continue;
    }
    customNames.add(key);
    custom.push(result.enzyme);
  }

  if (errors.length) {
    return {
      ok: false,
      toolId: TOOL_ID,
      enzymes: [],
      favorites: [],
      panels: [],
      summary: {
        customCount: 0,
        builtInCount: includeBuiltIns ? normalizedBuiltIns.length : 0,
        totalCount: 0,
        favoriteCount: 0,
        panelCount: 0,
        warningCount: warnings.length,
        errorCount: errors.length,
      },
      warnings,
      errors,
      reason: errors.join("; "),
    };
  }

  const enzymes = includeBuiltIns ? [...normalizedBuiltIns, ...custom] : custom;
  const index = buildNameIndex(enzymes);
  const favorites = resolveNames(
    favoriteNames,
    index,
    "favorites",
    warnings,
  ).enzymes;
  const panelEntries = Object.entries(panels || {}).map(([name, names]) => {
    const resolved = resolveNames(names, index, `panel ${name}`, warnings);
    return Object.freeze({
      name: String(name),
      enzymes: Object.freeze(resolved.enzymes),
      missing: Object.freeze(resolved.missing),
    });
  });

  return {
    ok: true,
    toolId: TOOL_ID,
    enzymes: Object.freeze(enzymes),
    favorites: Object.freeze(favorites),
    panels: Object.freeze(panelEntries),
    summary: {
      customCount: custom.length,
      builtInCount: includeBuiltIns ? normalizedBuiltIns.length : 0,
      totalCount: enzymes.length,
      favoriteCount: favorites.length,
      panelCount: panelEntries.length,
      warningCount: warnings.length,
      errorCount: 0,
    },
    warnings,
    errors,
  };
};

export default customEnzymeLibrary;
