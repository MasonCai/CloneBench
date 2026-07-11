// Deterministic PCR product simulation engine.
//
// Interface contract for UI/command callers:
//   simulatePcr(template, { forward, reverse }, {
//     circular = false,
//     minPrimerLength = 12,
//     maxPrimerLength = 60,
//     maxAmpliconLength = 50000,
//     maxProducts = 100,
//     primerConc = 0.25e-6,
//     naConc = 0.05,
//     mgConc = 0
//   }) -> {
//     products: [{
//       sequence,
//       start,
//       end,
//       length,
//       circular,
//       forwardBinding,
//       reverseBinding,
//       warnings: string[]
//     }],
//     bindings: { forward: Binding[], reverse: Binding[] },
//     summary: { productCount, forwardBindingCount, reverseBindingCount },
//     warnings: string[],
//     reason?: string
//   }
//
// Geometry:
// - Coordinates are 0-based half-open on the forward template. A circular span
//   that wraps the origin is reported with start > end.
// - The forward primer is provided 5'->3', binds the forward template strand,
//   and extends toward increasing coordinates.
// - The reverse primer is provided 5'->3' as the oligo sequence. It binds where
//   reverseComplement(reverse) matches the forward template and extends toward
//   decreasing coordinates.
// - Linear products are valid only when the full forward binding interval lies
//   upstream of the reverse binding interval.
// - Circular products follow the clockwise path from the forward binding start
//   through the reverse binding interval. Binding intervals may wrap the origin.
//
// Model:
// - Binding is exact-match only. No mismatch thermodynamics are introduced here.
// - Tm metadata is computed by nearestNeighborTm when the primer falls inside
//   that engine's validated 12-40 nt window; otherwise tm is null and a warning
//   is emitted. Product calls themselves require exact binding, not Tm success.
// - Failure paths return products:[] with a clear reason; the engine never emits
//   a plausible-looking PCR product when orientation/binding is invalid.

import { normalizeSeq, reverseComplement } from "../analysis/codonTable.js";
import { nearestNeighborTm } from "../analysis/nnTm.js";

const DEFAULTS = Object.freeze({
  circular: false,
  minPrimerLength: 12,
  maxPrimerLength: 60,
  maxAmpliconLength: 50_000,
  maxProducts: 100,
  primerConc: 0.25e-6,
  naConc: 0.05,
  mgConc: 0,
});

const mod = (value, length) => ((value % length) + length) % length;

const round1 = (value) => Math.round(value * 10) / 10;

const gcPercent = (seq) => {
  if (!seq.length) return 0;
  let gc = 0;
  for (const base of seq) if (base === "G" || base === "C") gc += 1;
  return round1((100 * gc) / seq.length);
};

const summaryFor = (bindings, productCount) => ({
  productCount,
  forwardBindingCount: bindings.forward.length,
  reverseBindingCount: bindings.reverse.length,
});

const fail = (
  reason,
  bindings = { forward: [], reverse: [] },
  warnings = [],
) => ({
  products: [],
  bindings,
  summary: summaryFor(bindings, 0),
  warnings,
  reason,
});

const rawPrimerSeq = (primer) => {
  if (typeof primer === "string") return primer;
  if (primer && typeof primer.seq === "string") return primer.seq;
  if (primer && typeof primer.sequence === "string") return primer.sequence;
  return "";
};

const normalizePrimer = (primer, label, cfg) => {
  const raw = rawPrimerSeq(primer)
    .toUpperCase()
    .replace(/U/g, "T")
    .replace(/\s+/g, "");
  if (!raw) return { error: `simulatePcr: ${label} primer is required` };
  if (/[^ACGT]/.test(raw)) {
    return {
      error: `simulatePcr: ${label} primer must contain only unambiguous A/C/G/T bases`,
    };
  }
  if (raw.length < cfg.minPrimerLength) {
    return {
      error: `simulatePcr: ${label} primer is shorter than minPrimerLength`,
    };
  }
  if (raw.length > cfg.maxPrimerLength) {
    return {
      error: `simulatePcr: ${label} primer is longer than maxPrimerLength`,
    };
  }
  return { seq: raw };
};

const circularSlice = (seq, start, len) => {
  const n = seq.length;
  let out = "";
  for (let i = 0; i < len; i++) out += seq[mod(start + i, n)];
  return out;
};

const findLinearMatches = (seq, query) => {
  const starts = [];
  let at = seq.indexOf(query);
  while (at !== -1) {
    starts.push(at);
    at = seq.indexOf(query, at + 1);
  }
  return starts;
};

const findCircularMatches = (seq, query) => {
  if (query.length > seq.length) return [];
  const starts = [];
  for (let start = 0; start < seq.length; start++) {
    if (circularSlice(seq, start, query.length) === query) starts.push(start);
  }
  return starts;
};

const primerTm = (seq, cfg) =>
  nearestNeighborTm(seq, {
    primerConc: cfg.primerConc,
    naConc: cfg.naConc,
    mgConc: cfg.mgConc,
  });

const bindingFor = (seq, primerSeq, querySeq, role, start, circular, cfg) => {
  const n = seq.length;
  const end = circular
    ? mod(start + querySeq.length, n)
    : start + querySeq.length;
  return Object.freeze({
    primer: role,
    primerSeq,
    templateSeq: querySeq,
    strand: role === "forward" ? 1 : -1,
    start,
    end,
    length: querySeq.length,
    tm: primerTm(primerSeq, cfg),
    gc: gcPercent(primerSeq),
  });
};

const collectBindings = (seq, primerSeq, role, circular, cfg) => {
  const querySeq =
    role === "reverse" ? reverseComplement(primerSeq) : primerSeq;
  const starts = circular
    ? findCircularMatches(seq, querySeq)
    : findLinearMatches(seq, querySeq);
  return starts.map((start) =>
    bindingFor(seq, primerSeq, querySeq, role, start, circular, cfg),
  );
};

const distanceClockwise = (from, to, n) => mod(to - from, n);

const linearProduct = (seq, forward, reverse, cfg) => {
  if (forward.end > reverse.start) return null;
  const length = reverse.end - forward.start;
  if (length > cfg.maxAmpliconLength) return null;
  return {
    sequence: seq.slice(forward.start, reverse.end),
    start: forward.start,
    end: reverse.end,
    length,
    circular: false,
    forwardBinding: forward,
    reverseBinding: reverse,
    warnings: [],
  };
};

const circularProduct = (seq, forward, reverse, cfg) => {
  const n = seq.length;
  const reverseStartOffset = distanceClockwise(forward.start, reverse.start, n);
  if (forward.length > reverseStartOffset) return null;

  const length = reverseStartOffset + reverse.length;
  if (length > n || length > cfg.maxAmpliconLength) return null;

  const end = mod(forward.start + length, n);
  const warnings =
    end <= forward.start ? ["product crosses circular origin"] : [];
  return {
    sequence: circularSlice(seq, forward.start, length),
    start: forward.start,
    end,
    length,
    circular: true,
    forwardBinding: forward,
    reverseBinding: reverse,
    warnings,
  };
};

const productKey = (product) =>
  [
    product.start,
    product.end,
    product.length,
    product.forwardBinding.start,
    product.reverseBinding.start,
  ].join(":");

const collectProducts = (seq, bindings, cfg) => {
  const products = [];
  const seen = new Set();
  for (const forward of bindings.forward) {
    for (const reverse of bindings.reverse) {
      const product = cfg.circular
        ? circularProduct(seq, forward, reverse, cfg)
        : linearProduct(seq, forward, reverse, cfg);
      if (!product) continue;
      const key = productKey(product);
      if (seen.has(key)) continue;
      seen.add(key);
      products.push(Object.freeze(product));
    }
  }
  products.sort((a, b) => a.length - b.length || a.start - b.start);
  return products;
};

const warningsFor = (bindings, products, truncated) => {
  const warnings = [];
  if (bindings.forward.length > 1) {
    warnings.push(`forward primer binds ${bindings.forward.length} sites`);
  }
  if (bindings.reverse.length > 1) {
    warnings.push(`reverse primer binds ${bindings.reverse.length} sites`);
  }
  if (products.length > 1) {
    warnings.push(`multiple PCR products predicted (${products.length})`);
  }
  for (const [label, list] of Object.entries(bindings)) {
    for (const binding of list) {
      if (binding.tm == null) {
        warnings.push(
          `${label} primer Tm unavailable outside NN validated window`,
        );
        break;
      }
    }
  }
  if (truncated) warnings.push("PCR product list truncated at maxProducts");
  return Array.from(new Set(warnings));
};

export const simulatePcr = (template, primers = {}, opts = {}) => {
  const merged = { ...DEFAULTS, ...opts };
  // A non-positive/NaN maxAmpliconLength (e.g. an empty UI field read as
  // Number("") === 0, or an explicit undefined overriding the default) would
  // reject every product via `length > 0` — reporting "no productive
  // orientation" for a perfectly valid PCR. Only a finite >= 1 cap is a real
  // limit; anything else falls back to the default. (U43)
  const cfg = Object.freeze({
    ...merged,
    maxAmpliconLength:
      Number.isFinite(merged.maxAmpliconLength) && merged.maxAmpliconLength >= 1
        ? Math.trunc(merged.maxAmpliconLength)
        : DEFAULTS.maxAmpliconLength,
  });
  const seq = normalizeSeq(template);
  if (!seq.length) {
    return fail("simulatePcr: template must contain DNA bases");
  }
  if (cfg.circular && seq.length < cfg.minPrimerLength) {
    return fail(
      "simulatePcr: circular template is shorter than minPrimerLength",
    );
  }

  const forward = normalizePrimer(primers.forward, "forward", cfg);
  if (forward.error) return fail(forward.error);
  const reverse = normalizePrimer(primers.reverse, "reverse", cfg);
  if (reverse.error) return fail(reverse.error);

  const bindings = {
    forward: collectBindings(seq, forward.seq, "forward", !!cfg.circular, cfg),
    reverse: collectBindings(seq, reverse.seq, "reverse", !!cfg.circular, cfg),
  };

  if (bindings.forward.length === 0) {
    return fail(
      "simulatePcr: forward primer has no exact binding site",
      bindings,
    );
  }
  if (bindings.reverse.length === 0) {
    return fail(
      "simulatePcr: reverse primer has no exact binding site",
      bindings,
    );
  }

  const allProducts = collectProducts(seq, bindings, cfg);
  if (allProducts.length === 0) {
    return fail(
      "simulatePcr: no primer pair has a productive orientation",
      bindings,
      warningsFor(bindings, [], false),
    );
  }

  // Guard the cap: an invalid maxProducts (NaN from an empty UI field, or an
  // explicit undefined overriding the default via spread) would make
  // Math.max(1, Math.trunc(NaN)) NaN, and slice(0, NaN) drops every product —
  // returning zero products for a valid PCR. Fall back to the default. (U43)
  const maxProducts =
    Number.isFinite(cfg.maxProducts) && cfg.maxProducts >= 1
      ? Math.trunc(cfg.maxProducts)
      : DEFAULTS.maxProducts;
  const products = allProducts.slice(0, maxProducts);
  const truncated = allProducts.length > products.length;
  const warnings = warningsFor(bindings, products, truncated);

  return {
    products,
    bindings,
    summary: summaryFor(bindings, products.length),
    warnings,
  };
};

export default simulatePcr;
