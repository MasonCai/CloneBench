// Circular-aware sequencing alignment engine (v0.2 / T8).
//
// Aligns a sequencing read against a (circular or linear) reference and reports
// variants (SNV / insertion / deletion) with reference coordinates that are
// correct across the origin.
//
// Algorithm: a *fitting* pairwise alignment — the read aligns end-to-end while
// the reference is local (the read maps to a substring) — with Gotoh AFFINE gap
// penalties, so a homopolymer/nanopore indel costs gapOpen + (len-1)*gapExtend
// rather than len*gapOpen. Circularity + arbitrary start offset + origin
// crossing are handled by aligning against the DOUBLED reference (ref+ref) and
// mapping coordinates back modulo the reference length. Both strands are tried
// (the read may be the reverse complement) and the higher-scoring one is kept.
//
// Limitations (recorded per the T8 acceptance):
// - Small references run a full O(read x reference) DP. Large references
//   (>= ANCHOR_MIN_REF bp) use a k-mer-anchored + banded fast path that scales
//   to BAC size while returning identical results when the alignment lies in
//   the window (proven by an anchored==full-DP equivalence test). MAX_PRODUCT
//   still guards the per-window DP.
// - Anchored fallbacks: a read with no seed (e.g. shorter than k, or highly
//   divergent) on a large reference returns null (treated as unaligned); a
//   highly repetitive reference may pick a different-but-equal-scoring locus
//   than full DP. Both are documented edges, not silent corruption.

const COMPLEMENT = { A: "T", C: "G", G: "C", T: "A", U: "A", N: "N" };
const NEG_INF = -1e9;
// Refuse alignments whose DP matrix would be larger than this (read*ref cells).
const MAX_PRODUCT = 40_000_000;

// k-mer-anchored fast path tunables (engages only for large references; small
// references keep the byte-identical full-DP path so existing goldens are
// unaffected). The anchored path seeds the read against a k-mer index of the
// doubled reference, votes a diagonal, then runs the SAME affine fitAlign in a
// banded window — so coordinates and variants are identical to the slow path
// whenever the true alignment lies inside the window (verified by an
// anchored==full-DP equivalence test).
const ANCHOR_K = 15; // 4^15 >> a BAC, so most 15-mers are unique
const ANCHOR_MIN_REF = 20_000; // reference bp at/above which anchoring engages
const DEFAULT_BAND = 256; // half-window slack (bp) around the anchor
const MAX_SEEDS = 64; // cap on query k-mers sampled for the diagonal vote
const FREQ_CAP = 32; // ignore k-mers with more hits than this (repeat masking)

const DEFAULT_SCORING = Object.freeze({
  match: 2,
  mismatch: -4,
  gapOpen: -6, // cost of the first base of a gap
  gapExtend: -1, // cost of each additional gap base
});

export const normalizeSeq = (seq) =>
  String(seq || "")
    .toUpperCase()
    .replace(/[^ACGTUN]/g, "")
    .replace(/U/g, "T");

export const reverseComplement = (seq) =>
  normalizeSeq(seq)
    .split("")
    .reverse()
    .map((b) => COMPLEMENT[b] || "N")
    .join("");

const mod = (v, n) => ((v % n) + n) % n;

// Fitting alignment of `read` (consumed fully) into `reference` (local).
// Returns { score, start, end, alignedRef, alignedRead } where start/end are
// 0-based half-open positions into `reference`. Returns null if the read or
// reference is empty.
export const fitAlign = (reference, read, scoring = DEFAULT_SCORING) => {
  const T = reference;
  const R = read;
  const n = T.length;
  const m = R.length;
  if (!n || !m) return null;
  if (m * n > MAX_PRODUCT) {
    throw new Error(
      `alignment too large (${m}x${n}); references this big need k-mer anchoring`,
    );
  }
  const { match, mismatch, gapOpen, gapExtend } = scoring;

  // 3-state Gotoh matrices, row-major (m+1) x (n+1).
  const width = n + 1;
  const M = new Float64Array((m + 1) * width);
  const Ix = new Float64Array((m + 1) * width); // gap in reference (insertion in read)
  const Iy = new Float64Array((m + 1) * width); // gap in read (deletion)
  // Traceback: which state we came from for M (0=M,1=Ix,2=Iy); Ix/Iy track open vs extend.
  const tbM = new Uint8Array((m + 1) * width);
  const tbX = new Uint8Array((m + 1) * width); // 0=open(from M), 1=extend(from Ix)
  const tbY = new Uint8Array((m + 1) * width);

  const at = (i, j) => i * width + j;

  // Row 0: free to start anywhere in the reference (M=0); no read consumed.
  for (let j = 0; j <= n; j++) {
    M[at(0, j)] = 0;
    Ix[at(0, j)] = NEG_INF;
    Iy[at(0, j)] = NEG_INF;
  }
  // Column 0 (no reference consumed): read leading bases are penalized insertions.
  for (let i = 1; i <= m; i++) {
    M[at(i, 0)] = NEG_INF;
    Iy[at(i, 0)] = NEG_INF;
    Ix[at(i, 0)] = i === 1 ? gapOpen : Ix[at(i - 1, 0)] + gapExtend;
    tbX[at(i, 0)] = i === 1 ? 0 : 1;
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      // Ix: gap in reference (consume read base R[i], not T[j]).
      const xOpen = M[at(i - 1, j)] + gapOpen;
      const xExt = Ix[at(i - 1, j)] + gapExtend;
      if (xExt > xOpen) {
        Ix[at(i, j)] = xExt;
        tbX[at(i, j)] = 1;
      } else {
        Ix[at(i, j)] = xOpen;
        tbX[at(i, j)] = 0;
      }
      // Iy: gap in read (consume T[j], not R[i]) -> deletion.
      const yOpen = M[at(i, j - 1)] + gapOpen;
      const yExt = Iy[at(i, j - 1)] + gapExtend;
      if (yExt > yOpen) {
        Iy[at(i, j)] = yExt;
        tbY[at(i, j)] = 1;
      } else {
        Iy[at(i, j)] = yOpen;
        tbY[at(i, j)] = 0;
      }
      // M: R[i] aligned to T[j].
      const s = R[i - 1] === T[j - 1] ? match : mismatch;
      const dM = M[at(i - 1, j - 1)];
      const dX = Ix[at(i - 1, j - 1)];
      const dY = Iy[at(i - 1, j - 1)];
      let best = dM;
      let from = 0;
      if (dX > best) {
        best = dX;
        from = 1;
      }
      if (dY > best) {
        best = dY;
        from = 2;
      }
      M[at(i, j)] = best + s;
      tbM[at(i, j)] = from;
    }
  }

  // Best end: read fully consumed (row m), reference may end anywhere (local).
  let bestScore = NEG_INF;
  let endJ = 0;
  let endState = 0; // 0=M,1=Ix,2=Iy
  for (let j = 0; j <= n; j++) {
    if (M[at(m, j)] > bestScore) {
      bestScore = M[at(m, j)];
      endJ = j;
      endState = 0;
    }
    if (Ix[at(m, j)] > bestScore) {
      bestScore = Ix[at(m, j)];
      endJ = j;
      endState = 1;
    }
    if (Iy[at(m, j)] > bestScore) {
      bestScore = Iy[at(m, j)];
      endJ = j;
      endState = 2;
    }
  }

  // Traceback.
  const ar = [];
  const aq = [];
  let i = m;
  let j = endJ;
  let state = endState;
  while (i > 0) {
    if (state === 0) {
      ar.push(T[j - 1]);
      aq.push(R[i - 1]);
      const from = tbM[at(i, j)];
      i -= 1;
      j -= 1;
      state = from;
    } else if (state === 1) {
      ar.push("-");
      aq.push(R[i - 1]);
      const ext = tbX[at(i, j)];
      i -= 1;
      state = ext === 1 ? 1 : 0;
    } else {
      ar.push(T[j - 1]);
      aq.push("-");
      const ext = tbY[at(i, j)];
      j -= 1;
      state = ext === 1 ? 2 : 0;
    }
  }
  ar.reverse();
  aq.reverse();
  const start = j; // reference position where the read alignment begins
  return {
    score: bestScore,
    start,
    end: endJ,
    alignedRef: ar.join(""),
    alignedRead: aq.join(""),
  };
};

// Walk a gapped alignment and emit variants with reference coordinates.
// refStart is the 0-based start on the (possibly circular) reference of length
// refLen; coordinates are taken modulo refLen so origin-crossing reads report
// correct positions.
const callVariants = (alignedRef, alignedRead, refStart, refLen, circular) => {
  const variants = [];
  let refPos = refStart;
  const pos = (p) => (circular ? mod(p, refLen) : p);
  for (let k = 0; k < alignedRef.length; k++) {
    const rb = alignedRef[k];
    const qb = alignedRead[k];
    if (rb !== "-" && qb !== "-") {
      if (rb !== qb) {
        variants.push({ type: "snv", refPos: pos(refPos), ref: rb, read: qb });
      }
      refPos += 1;
    } else if (rb === "-") {
      // Insertion in read (between refPos-1 and refPos on the reference).
      const last = variants[variants.length - 1];
      if (last && last.type === "insertion" && last.refPos === pos(refPos)) {
        last.bases += qb;
      } else {
        variants.push({ type: "insertion", refPos: pos(refPos), bases: qb });
      }
    } else {
      // Deletion: reference base not present in the read.
      const last = variants[variants.length - 1];
      if (last && last.type === "deletion" && last.endRefPos === refPos) {
        last.bases += rb;
        last.endRefPos = refPos + 1;
      } else {
        variants.push({
          type: "deletion",
          refPos: pos(refPos),
          bases: rb,
          endRefPos: refPos + 1,
        });
      }
      refPos += 1;
    }
  }
  // Drop internal bookkeeping (the deletion-grouping cursor).
  return variants.map(({ endRefPos: _endRefPos, ...v }) => v);
};

// --- k-mer-anchored fast path --------------------------------------------

// Index target k-mers -> sorted positions, over [0, limit). N-containing k-mers
// are skipped (they can't seed a confident match).
export const buildKmerIndex = (target, k = ANCHOR_K, limit = target.length) => {
  const index = new Map();
  const end = Math.min(limit, target.length - k + 1);
  for (let p = 0; p < end; p++) {
    const kmer = target.slice(p, p + k);
    if (kmer.indexOf("N") !== -1) continue;
    const hits = index.get(kmer);
    if (hits) hits.push(p);
    else index.set(kmer, [p]);
  }
  return index;
};

// Vote a diagonal (refPos - queryPos) from seed hits and return the implied
// target start of the read, or null if nothing seeds. Repeat-heavy k-mers
// (> FREQ_CAP hits) are ignored so they can't swamp the vote.
export const findAnchor = (index, k, query, { band = DEFAULT_BAND } = {}) => {
  const m = query.length;
  if (m < k) return null;
  const step = Math.max(1, Math.floor((m - k + 1) / MAX_SEEDS));
  const binVotes = new Map(); // diagonal bin -> { count, sumDiag }
  for (let qi = 0; qi + k <= m; qi += step) {
    const kmer = query.slice(qi, qi + k);
    if (kmer.indexOf("N") !== -1) continue;
    const hits = index.get(kmer);
    if (!hits || hits.length > FREQ_CAP) continue;
    for (const rj of hits) {
      const diag = rj - qi;
      const bin = Math.round(diag / band);
      const v = binVotes.get(bin) || { count: 0, sumDiag: 0 };
      v.count += 1;
      v.sumDiag += diag;
      binVotes.set(bin, v);
    }
  }
  let best = null;
  for (const v of binVotes.values()) {
    if (!best || v.count > best.count) best = v;
  }
  if (!best) return null;
  const diag = Math.round(best.sumDiag / best.count);
  return { refStart: Math.max(0, diag), diag, seedCount: best.count };
};

// Run the existing affine fitAlign on just a banded window of `target` around
// the anchor, translating coordinates back to target space. `touchedEdge` tells
// the caller the alignment may extend past the window and a widen retry is due.
const bandedFitAlign = (target, query, { refStart, band, scoring }) => {
  const winStart = Math.max(0, refStart - band);
  const winEnd = Math.min(target.length, refStart + query.length + band);
  const window = target.slice(winStart, winEnd);
  const a = fitAlign(window, query, scoring);
  if (!a) return null;
  const touchedEdge =
    (a.start === 0 && winStart > 0) ||
    (a.end === window.length && winEnd < target.length);
  return {
    ...a,
    start: a.start + winStart,
    end: a.end + winStart,
    touchedEdge,
  };
};

// Dispatch: small targets use full DP (byte-identical to before); large targets
// use the anchored+banded path. `index` is prebuilt once per call and shared by
// both strands.
const alignCore = (target, query, scoring, { useAnchor, index, band }) => {
  if (!useAnchor) return fitAlign(target, query, scoring);
  const anchor = findAnchor(index, ANCHOR_K, query, { band });
  if (!anchor) return null;
  let a = bandedFitAlign(target, query, {
    refStart: anchor.refStart,
    band,
    scoring,
  });
  if (a && a.touchedEdge) {
    // Widen once: the alignment may extend past the first window.
    a = bandedFitAlign(target, query, {
      refStart: anchor.refStart,
      band: band * 8,
      scoring,
    });
  }
  return a;
};

// Align a read to a reference. For circular references the read may start at any
// offset and cross the origin; both strands are tried.
//
// Returns null if no alignment is possible, otherwise:
//   { strand: 1|-1, refStart, refEnd, crossesOrigin, score, identity, variants }
// refStart is 0-based in [0, refLen); refEnd may exceed refLen when the read
// crosses the origin (refEnd - refLen bases wrap past position 0).
export const alignReadToReference = (
  reference,
  read,
  {
    circular = true,
    checkReverseComplement = true,
    scoring = DEFAULT_SCORING,
    // Test/escape hatches: force the slow path, or lower the anchoring
    // threshold so the fast path can be exercised on a small reference.
    forceFullDP = false,
    anchorMinRef = ANCHOR_MIN_REF,
    band = DEFAULT_BAND,
  } = {},
) => {
  const ref = normalizeSeq(reference);
  const fwdRead = normalizeSeq(read);
  const n = ref.length;
  if (!n || !fwdRead.length) return null;

  const target = circular ? ref + ref : ref;

  // Engage the anchored fast path only for large references (small ones keep
  // the byte-identical full-DP path). The k-mer index is built once over the
  // region a read's seeds can reach and reused for both strands.
  const useAnchor = !forceFullDP && n >= anchorMinRef;
  const index = useAnchor
    ? buildKmerIndex(target, ANCHOR_K, n + fwdRead.length + band)
    : null;

  const evaluate = (query, strand) => {
    const a = alignCore(target, query, scoring, { useAnchor, index, band });
    if (!a) return null;
    let { start, end } = a;
    let crossesOrigin = false;
    if (circular) {
      if (start >= n) {
        // Aligned entirely in the duplicated copy — fold back to [0, n).
        start -= n;
        end -= n;
      }
      crossesOrigin = end > n;
    }
    const variants = callVariants(
      a.alignedRef,
      a.alignedRead,
      start,
      n,
      circular,
    );
    const aligned = a.alignedRef.length;
    const matches =
      aligned -
      variants.reduce(
        (acc, v) =>
          acc +
          (v.type === "snv"
            ? 1
            : v.type === "insertion"
              ? v.bases.length
              : v.bases.length),
        0,
      );
    return {
      strand,
      refStart: start,
      refEnd: end,
      crossesOrigin,
      score: a.score,
      identity: aligned ? matches / aligned : 0,
      variants,
      // The real gapped alignment strings the DP produced, in the
      // single-reference coordinate frame. Folding start/end back over the
      // origin (start >= n) only renumbers coordinates; the characters are
      // unchanged, so the same strings describe the alignment whether or not it
      // crosses the origin. `alignedRead` carries the read as aligned to the
      // FORWARD reference (already reverse-complemented when strand === -1).
      // Exposed for adapters that need the gapped pairwise view (A3); existing
      // callers ignore these extra fields.
      alignedRef: a.alignedRef,
      alignedRead: a.alignedRead,
    };
  };

  const forward = evaluate(fwdRead, 1);
  if (!checkReverseComplement) return forward;
  const reverse = evaluate(reverseComplement(read), -1);
  if (!forward) return reverse;
  if (!reverse) return forward;
  return reverse.score > forward.score ? reverse : forward;
};
