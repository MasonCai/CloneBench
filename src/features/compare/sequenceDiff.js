// Deterministic sequence diff engine for Tools > Compare.
//
// Interface contract for UI/command callers:
//   sequenceDiff(referenceSeq, querySeq, {
//     circular?: boolean,
//     maxCells?: number
//   }) -> {
//     ok: boolean,
//     toolId: "sequence-diff",
//     variants: Variant[],
//     summary: {
//       referenceLength,
//       queryLength,
//       editDistance,
//       snvCount,
//       insertionCount,
//       deletionCount,
//       queryRotation
//     },
//     alignment: {
//       reference,
//       query,
//       markers
//     } | null,
//     warnings: string[],
//     reason?: string
//   }
//
// Variant geometry:
// - Coordinates are 0-based on the reference sequence.
// - SNV:       { type:"snv", pos, ref, alt }
// - Insertion: { type:"insertion", pos, ref:"", alt, length }
//              `pos` means inserted before reference base pos; pos === length
//              means insertion at the linear right end. In circular mode, that
//              coordinate wraps to 0.
// - Deletion:  { type:"deletion", pos, ref, alt:"", length }
//
// Model:
// - Uses a deterministic global edit-distance alignment with unit costs for
//   mismatch, insertion, and deletion. Traceback prefers diagonal moves, then
//   deletion, then insertion, making SNVs explicit instead of arbitrary
//   del+ins pairs when costs tie.
// - circular=true tries every rotation of the query sequence and chooses the
//   lowest edit distance, then fewest variant records, then smallest rotation.
// - This JS implementation is the golden-tested reference for small/medium
//   records. Large all-vs-all matrices return ok:false so the same contract can
//   be served later by a Rust/k-mer implementation rather than freezing the UI.

import { normalizeSeq } from "../analysis/codonTable.js";

const TOOL_ID = "sequence-diff";
const DEFAULT_MAX_CELLS = 2_000_000;
const FAST_SNV_MIN_LENGTH = 1_000;
const FAST_SNV_SEED_LENGTH = 31;

const rotate = (seq, start) => seq.slice(start) + seq.slice(0, start);

const markerFor = (refBase, queryBase) => {
  if (refBase === "-" || queryBase === "-") return " ";
  return refBase === queryBase ? "|" : "*";
};

const emptyFailure = (reason, referenceLength = 0, queryLength = 0) => ({
  ok: false,
  toolId: TOOL_ID,
  variants: [],
  summary: {
    referenceLength,
    queryLength,
    editDistance: null,
    snvCount: 0,
    insertionCount: 0,
    deletionCount: 0,
    queryRotation: 0,
  },
  alignment: null,
  warnings: [],
  reason,
});

const matrixCellCount = (refLen, queryLen, rotations = 1) =>
  (refLen + 1) * (queryLen + 1) * Math.max(1, rotations);

const buildDp = (ref, query) => {
  const n = ref.length;
  const m = query.length;
  const width = m + 1;
  const dp = new Array((n + 1) * (m + 1)).fill(0);
  const at = (i, j) => i * width + j;

  for (let i = 1; i <= n; i++) dp[at(i, 0)] = i;
  for (let j = 1; j <= m; j++) dp[at(0, j)] = j;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const subCost = ref[i - 1] === query[j - 1] ? 0 : 1;
      const diagonal = dp[at(i - 1, j - 1)] + subCost;
      const deletion = dp[at(i - 1, j)] + 1;
      const insertion = dp[at(i, j - 1)] + 1;
      dp[at(i, j)] = Math.min(diagonal, deletion, insertion);
    }
  }

  return { dp, width, distance: dp[at(n, m)] };
};

const traceback = (ref, query, dpInfo) => {
  const { dp, width } = dpInfo;
  const at = (i, j) => i * width + j;
  let i = ref.length;
  let j = query.length;
  const columns = [];

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const subCost = ref[i - 1] === query[j - 1] ? 0 : 1;
      if (dp[at(i, j)] === dp[at(i - 1, j - 1)] + subCost) {
        columns.push({
          refBase: ref[i - 1],
          queryBase: query[j - 1],
          refPos: i - 1,
        });
        i -= 1;
        j -= 1;
        continue;
      }
    }
    if (i > 0 && dp[at(i, j)] === dp[at(i - 1, j)] + 1) {
      columns.push({ refBase: ref[i - 1], queryBase: "-", refPos: i - 1 });
      i -= 1;
      continue;
    }
    columns.push({ refBase: "-", queryBase: query[j - 1], refPos: i });
    j -= 1;
  }

  return columns.reverse();
};

const alignmentStrings = (columns) => ({
  reference: columns.map((column) => column.refBase).join(""),
  query: columns.map((column) => column.queryBase).join(""),
  markers: columns
    .map((column) => markerFor(column.refBase, column.queryBase))
    .join(""),
});

const coordinate = (pos, refLen, circular) =>
  circular && refLen > 0 ? pos % refLen : pos;

const collectVariants = (columns, refLen, circular) => {
  const variants = [];
  for (let i = 0; i < columns.length; i++) {
    const column = columns[i];
    if (column.refBase === column.queryBase) continue;

    if (column.refBase !== "-" && column.queryBase !== "-") {
      variants.push({
        type: "snv",
        pos: coordinate(column.refPos, refLen, circular),
        ref: column.refBase,
        alt: column.queryBase,
      });
      continue;
    }

    if (column.refBase !== "-" && column.queryBase === "-") {
      const start = column.refPos;
      let ref = "";
      while (
        i < columns.length &&
        columns[i].refBase !== "-" &&
        columns[i].queryBase === "-"
      ) {
        ref += columns[i].refBase;
        i += 1;
      }
      i -= 1;
      variants.push({
        type: "deletion",
        pos: coordinate(start, refLen, circular),
        ref,
        alt: "",
        length: ref.length,
      });
      continue;
    }

    const start = column.refPos;
    let alt = "";
    while (
      i < columns.length &&
      columns[i].refBase === "-" &&
      columns[i].queryBase !== "-"
    ) {
      alt += columns[i].queryBase;
      i += 1;
    }
    i -= 1;
    variants.push({
      type: "insertion",
      pos: coordinate(start, refLen, circular),
      ref: "",
      alt,
      length: alt.length,
    });
  }
  return variants;
};

const summarize = (ref, query, distance, variants, queryRotation) => ({
  referenceLength: ref.length,
  queryLength: query.length,
  editDistance: distance,
  snvCount: variants.filter((variant) => variant.type === "snv").length,
  insertionCount: variants.filter((variant) => variant.type === "insertion")
    .length,
  deletionCount: variants.filter((variant) => variant.type === "deletion")
    .length,
  queryRotation,
});

const diffOnce = (ref, query, queryRotation, circular) => {
  const dpInfo = buildDp(ref, query);
  const columns = traceback(ref, query, dpInfo);
  const variants = collectVariants(columns, ref.length, circular);
  return {
    ok: true,
    toolId: TOOL_ID,
    variants,
    summary: summarize(ref, query, dpInfo.distance, variants, queryRotation),
    alignment: alignmentStrings(columns),
    warnings: [],
  };
};

// Plasmid-scale circular maps make exhaustive rotation x DP prohibitively
// expensive in JavaScript. This conservative path handles the common case of
// equal-length maps with only sparse, isolated substitutions. It refuses
// clustered mismatches (which may hide a compensating insertion/deletion) and
// leaves those cases to the indel-aware engine instead of guessing.
const fastCircularSnvDiff = (ref, query) => {
  const n = ref.length;
  if (n < FAST_SNV_MIN_LENGTH || query.length !== n) return null;

  const rotations = new Set([0]);
  const doubled = ref + ref;
  const sampleCount = 12;
  for (let sample = 0; sample < sampleCount; sample++) {
    const queryStart = Math.floor(
      (sample * Math.max(1, n - FAST_SNV_SEED_LENGTH)) /
        Math.max(1, sampleCount - 1),
    );
    const seed = query.slice(queryStart, queryStart + FAST_SNV_SEED_LENGTH);
    if (seed.length !== FAST_SNV_SEED_LENGTH || seed.includes("N")) continue;
    let hit = doubled.indexOf(seed);
    let hitCount = 0;
    while (hit >= 0 && hit < n && hitCount < 8) {
      rotations.add((queryStart - hit + n) % n);
      hitCount += 1;
      hit = doubled.indexOf(seed, hit + 1);
    }
  }

  let best = null;
  for (const queryRotation of rotations) {
    const rotated = rotate(query, queryRotation);
    const mismatchPositions = [];
    for (let i = 0; i < n; i++) {
      if (ref[i] !== rotated[i]) mismatchPositions.push(i);
    }
    if (
      !best ||
      mismatchPositions.length < best.mismatchPositions.length ||
      (mismatchPositions.length === best.mismatchPositions.length &&
        queryRotation < best.queryRotation)
    ) {
      best = { mismatchPositions, query: rotated, queryRotation };
    }
  }
  if (!best) return null;

  const mismatchLimit = Math.max(12, Math.floor(n * 0.01));
  if (best.mismatchPositions.length > mismatchLimit) return null;
  for (let i = 1; i < best.mismatchPositions.length; i++) {
    if (best.mismatchPositions[i] - best.mismatchPositions[i - 1] <= 1) {
      return null;
    }
  }
  if (
    best.mismatchPositions.length > 1 &&
    best.mismatchPositions[0] === 0 &&
    best.mismatchPositions[best.mismatchPositions.length - 1] === n - 1
  ) {
    return null;
  }

  const variants = best.mismatchPositions.map((pos) => ({
    type: "snv",
    pos,
    ref: ref[pos],
    alt: best.query[pos],
  }));
  return {
    ok: true,
    toolId: TOOL_ID,
    variants,
    summary: summarize(
      ref,
      query,
      variants.length,
      variants,
      best.queryRotation,
    ),
    alignment: {
      reference: ref,
      query: best.query,
      markers: best.query
        .split("")
        .map((base, index) => (base === ref[index] ? "|" : "*"))
        .join(""),
    },
    warnings: ["plasmid-scale-snv-only"],
  };
};

const score = (candidate) => [
  candidate.summary.editDistance,
  candidate.variants.length,
  candidate.summary.queryRotation,
];

const better = (candidate, best) => {
  if (!best) return true;
  const a = score(candidate);
  const b = score(best);
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
};

export const sequenceDiff = (
  referenceSeq,
  querySeq,
  { circular = false, maxCells = DEFAULT_MAX_CELLS } = {},
) => {
  const ref = normalizeSeq(referenceSeq);
  const query = normalizeSeq(querySeq);
  const rotations = circular && query.length > 0 ? query.length : 1;
  const cells = matrixCellCount(ref.length, query.length, rotations);
  if (cells > maxCells) {
    const fast = circular ? fastCircularSnvDiff(ref, query) : null;
    if (fast) return fast;
    return emptyFailure(
      "sequenceDiff: input exceeds JS DP limit; use the Rust diff engine",
      ref.length,
      query.length,
    );
  }

  if (!circular || query.length === 0) {
    return diffOnce(ref, query, 0, false);
  }

  let best = null;
  for (let rotation = 0; rotation < query.length; rotation++) {
    const candidate = diffOnce(ref, rotate(query, rotation), rotation, true);
    if (better(candidate, best)) best = candidate;
  }
  return best;
};

export default sequenceDiff;
