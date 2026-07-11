// Deterministic virtual-gel band model.
//
// Interface contract for UI/command callers:
//   virtualGel(fragments, {
//     minSize?: number,          // display range lower bound in bp
//     maxSize?: number,          // display range upper bound in bp
//     resolution?: number        // normalized migration delta merged as one band
//   }) -> {
//     bands: [{
//       size,                    // mass-weighted representative bp size
//       sizes,                   // exact fragment sizes represented by this band
//       copies,                  // summed fragment copy count
//       mass,
//       massFraction,
//       relativeIntensity,
//       position,                // 0 = well/top, 1 = bottom/front
//       unresolved
//     }],
//     fragments: [{
//       size,
//       copies,
//       mass,
//       massFraction,
//       relativeIntensity,
//       position
//     }],
//     range: { minSize, maxSize },
//     warnings: string[],
//     reason?: string
//   }
//
// Input geometry:
// - `fragments` may be numbers (bp sizes) or objects with `length`, `size`,
//   `bp`, or `basePairs`. Optional `copies` represents molar copy count.
// - This engine consumes outputs from digestFragments/restrictionMap without
//   depending on the enzyme scanner or UI.
//
// Model:
// - Migration is a deterministic display approximation:
//     position = (log10(maxSize) - log10(size)) /
//                (log10(maxSize) - log10(minSize))
//   clamped to [0, 1]. Large fragments stay near the wells, smaller fragments
//   migrate farther.
// - Band intensity is proportional to DNA mass: size(bp) * copies. This matches
//   the standard visual intuition for equal-molar digest fragments without
//   introducing ladder/vendor-specific staining data.
// - Bands whose normalized positions differ by <= resolution are merged and
//   reported as unresolved. This is a display warning, not a biological change.

const DEFAULTS = Object.freeze({
  resolution: 0.025,
});

const round4 = (value) => Math.round(value * 10_000) / 10_000;

const clamp01 = (value) => Math.max(0, Math.min(1, value));

const fragmentSize = (fragment) => {
  if (typeof fragment === "number") return fragment;
  if (!fragment || typeof fragment !== "object") return NaN;
  return fragment.length ?? fragment.size ?? fragment.bp ?? fragment.basePairs;
};

const fragmentCopies = (fragment) => {
  if (!fragment || typeof fragment !== "object") return 1;
  const raw = fragment.copies ?? fragment.copyCount ?? 1;
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
};

const normalizeFragments = (fragments) => {
  const warnings = [];
  const bySize = new Map();
  for (const fragment of fragments || []) {
    const size = Math.trunc(Number(fragmentSize(fragment)));
    if (!Number.isFinite(size) || size <= 0) {
      warnings.push("ignored fragment with invalid size");
      continue;
    }
    const copies = fragmentCopies(fragment);
    bySize.set(size, (bySize.get(size) || 0) + copies);
  }
  const normalized = [...bySize.entries()]
    .map(([size, copies]) => ({ size, copies }))
    .sort((a, b) => b.size - a.size);
  return { fragments: normalized, warnings: Array.from(new Set(warnings)) };
};

const rangeFor = (fragments, opts) => {
  const sizes = fragments.map((fragment) => fragment.size);
  const minObserved = Math.min(...sizes);
  const maxObserved = Math.max(...sizes);
  let minSize = Math.trunc(Number(opts.minSize ?? minObserved));
  let maxSize = Math.trunc(Number(opts.maxSize ?? maxObserved));
  if (!Number.isFinite(minSize) || minSize <= 0) minSize = minObserved;
  if (!Number.isFinite(maxSize) || maxSize <= 0) maxSize = maxObserved;
  if (minSize > maxSize) [minSize, maxSize] = [maxSize, minSize];
  if (minSize === maxSize) {
    minSize = Math.max(1, Math.floor(minSize / 10));
    if (minSize === maxSize) maxSize += 1;
  }
  return { minSize, maxSize };
};

const migrationPosition = (size, range) => {
  const logMin = Math.log10(range.minSize);
  const logMax = Math.log10(range.maxSize);
  if (logMin === logMax) return 0.5;
  return round4(clamp01((logMax - Math.log10(size)) / (logMax - logMin)));
};

const annotateFragments = (fragments, range) => {
  const masses = fragments.map((fragment) => fragment.size * fragment.copies);
  const totalMass = masses.reduce((sum, mass) => sum + mass, 0);
  const maxMass = Math.max(...masses);
  return fragments
    .map((fragment, index) => {
      const mass = masses[index];
      return Object.freeze({
        size: fragment.size,
        copies: fragment.copies,
        mass: round4(mass),
        massFraction: round4(mass / totalMass),
        relativeIntensity: round4(mass / maxMass),
        position: migrationPosition(fragment.size, range),
      });
    })
    .sort((a, b) => a.position - b.position || b.size - a.size);
};

const representativeSize = (entries) => {
  const mass = entries.reduce((sum, entry) => sum + entry.mass, 0);
  const weighted = entries.reduce(
    (sum, entry) => sum + entry.size * entry.mass,
    0,
  );
  return Math.round(weighted / mass);
};

const representativePosition = (entries) => {
  const mass = entries.reduce((sum, entry) => sum + entry.mass, 0);
  const weighted = entries.reduce(
    (sum, entry) => sum + entry.position * entry.mass,
    0,
  );
  return round4(weighted / mass);
};

const bandFrom = (entries, maxBandMass, totalMass) => {
  const mass = entries.reduce((sum, entry) => sum + entry.mass, 0);
  const copies = entries.reduce((sum, entry) => sum + entry.copies, 0);
  const sizes = entries.map((entry) => entry.size).sort((a, b) => b - a);
  return Object.freeze({
    size: representativeSize(entries),
    sizes,
    copies,
    mass: round4(mass),
    massFraction: round4(mass / totalMass),
    relativeIntensity: round4(mass / maxBandMass),
    position: representativePosition(entries),
    unresolved: sizes.length > 1,
  });
};

const mergeBands = (fragments, resolution) => {
  const groups = [];
  for (const fragment of fragments) {
    const last = groups[groups.length - 1];
    if (
      !last ||
      Math.abs(fragment.position - last[last.length - 1].position) > resolution
    ) {
      groups.push([fragment]);
    } else {
      last.push(fragment);
    }
  }

  const totalMass = fragments.reduce((sum, fragment) => sum + fragment.mass, 0);
  const groupMasses = groups.map((group) =>
    group.reduce((sum, fragment) => sum + fragment.mass, 0),
  );
  const maxBandMass = Math.max(...groupMasses);
  return groups.map((group) => bandFrom(group, maxBandMass, totalMass));
};

const rangeWarnings = (fragments, range) => {
  const outOfRange = fragments.some(
    (fragment) =>
      fragment.size < range.minSize || fragment.size > range.maxSize,
  );
  return outOfRange ? ["fragments outside display range are clamped"] : [];
};

const bandWarnings = (bands) =>
  bands
    .filter((band) => band.unresolved)
    .map(
      (band) =>
        `unresolved band contains ${band.sizes.map((size) => `${size} bp`).join(", ")}`,
    );

export const virtualGel = (fragments, opts = {}) => {
  const cfg = Object.freeze({ ...DEFAULTS, ...opts });
  const normalized = normalizeFragments(fragments);
  if (normalized.fragments.length === 0) {
    return {
      bands: [],
      fragments: [],
      range: null,
      warnings: normalized.warnings,
      reason: "virtualGel: no valid fragment sizes",
    };
  }

  const range = rangeFor(normalized.fragments, cfg);
  const annotated = annotateFragments(normalized.fragments, range);
  const resolution = Math.max(0, Number(cfg.resolution) || 0);
  const bands = mergeBands(annotated, resolution);
  const warnings = Array.from(
    new Set([
      ...normalized.warnings,
      ...rangeWarnings(annotated, range),
      ...bandWarnings(bands),
    ]),
  );

  return {
    bands,
    fragments: annotated,
    range,
    warnings,
  };
};

export default virtualGel;
