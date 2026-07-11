// Restriction-site scanner (ROADMAP §2 "模拟酶切" / pre-C cloning support).
//
// Pure, dependency-light. Given a DNA sequence and one enzyme entry from
// ../restrictionEnzymes.js, returns the sorted list of TOP-STRAND cut positions
// (the bond index where the enzyme nicks the top strand). Handles:
//   - IUPAC ambiguity codes in the recognition site (e.g. GANTC, RGATCY);
//   - non-palindromic sites, by also scanning the reverse-complement of the
//     site so reverse-strand occurrences are found;
//   - circular templates, where a site may span the origin (wrap-around).
//
// Coordinates: a returned position P means the top strand is cut between base
// P-1 and base P (0-based). For a forward match starting at index i, the cut is
// at i + enzyme.cutTop. For a reverse-strand match the cut offset is mirrored
// (see below). On a circular sequence all positions are reported modulo the
// sequence length.
import { normalizeSeq } from "../sequencing/circularAlign.js";

// IUPAC ambiguity -> the set of concrete bases it matches. normalizeSeq has
// already collapsed the SEQUENCE to A/C/G/T/N, but enzyme SITES may contain
// ambiguity codes, so the matcher expands site letters, not sequence letters.
const IUPAC = {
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
};

// Reverse-complement a recognition site, preserving IUPAC codes (so a site
// written with ambiguity still matches the opposite strand correctly).
const RC_IUPAC = {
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
};

const reverseComplementSite = (site) =>
  site
    .toUpperCase()
    .split("")
    .reverse()
    .map((c) => RC_IUPAC[c] || "N")
    .join("");

// Does the (already normalized A/C/G/T/N) sequence base `seqBase` satisfy the
// site letter `siteLetter`? A site letter never includes N from the enzyme
// table in practice, but if it did, N matches anything. An N in the SEQUENCE
// matches nothing (we don't want to over-report cuts on ambiguous template).
const baseMatches = (siteLetter, seqBase) => {
  if (seqBase === "N") return false;
  const allowed = IUPAC[siteLetter];
  return allowed ? allowed.indexOf(seqBase) !== -1 : false;
};

// True if `pattern` matches `seq` starting at `start`. For circular sequences,
// indices wrap modulo seq.length so origin-spanning sites are found. For linear
// sequences a match that would run off the end fails.
const matchesAt = (seq, pattern, start, circular) => {
  const n = seq.length;
  for (let k = 0; k < pattern.length; k++) {
    let idx = start + k;
    if (idx >= n) {
      if (!circular) return false;
      idx -= n;
    }
    if (!baseMatches(pattern[k], seq[idx])) return false;
  }
  return true;
};

// Whether two recognition patterns are identical (palindromic site: forward and
// reverse-complement scans would double-count, so we scan only once).
const isPalindrome = (site) => site === reverseComplementSite(site);

// Enumerate every recognition-site occurrence in `seq` as { start, strand }.
// Covers the forward strand and — for non-palindromic sites — the reverse
// strand (skipped for palindromes, which the forward scan already covers and
// re-scanning would double-count). IUPAC codes and, for circular templates,
// origin-wrapping matches are handled by matchesAt. This is the shared scan
// behind both findCutSites (which maps each match to a cut position) and
// findRecognitionSites (which reports the sites themselves).
const recognitionSiteMatches = (seq, site, circular) => {
  const n = seq.length;
  const L = site.length;
  const matches = [];
  // Linear: a match must fit before the end. Circular: every base can start a
  // (possibly wrapping) match.
  const lastStart = circular ? n - 1 : n - L;

  for (let i = 0; i <= lastStart; i++) {
    if (matchesAt(seq, site, i, circular))
      matches.push({ start: i, strand: 1 });
  }
  if (!isPalindrome(site)) {
    const rc = reverseComplementSite(site);
    for (let i = 0; i <= lastStart; i++) {
      if (matchesAt(seq, rc, i, circular))
        matches.push({ start: i, strand: -1 });
    }
  }
  return matches;
};

// Find all top-strand cut positions for `enzyme` in `sequence`.
//
// Returns a sorted, de-duplicated array of integer positions. Each position is
// the index of the bond cut on the top strand (between base P-1 and base P).
//
//   findCutSites("GAATTC", EcoRI) -> [1]   (G^AATTC)
//
// For circular sequences positions are in [0, length) (taken modulo length); a
// site that wraps the origin still yields its cut at the correct wrapped index.
// On a LINEAR sequence a cut that falls off either end (common for Type IIS
// enzymes cutting a fixed distance from a site near a terminus) is dropped.
export const findCutSites = (sequence, enzyme, { circular = false } = {}) => {
  const seq = normalizeSeq(sequence);
  const n = seq.length;
  if (!n || !enzyme || !enzyme.site) return [];

  const site = enzyme.site.toUpperCase();
  const L = site.length;
  if (L > n && !circular) return [];

  const cuts = new Set();

  // Record a cut at top-strand bond index `raw`. `raw` may be negative or >= n
  // for Type IIS enzymes, which cut a fixed distance AWAY from their recognition
  // site. On a CIRCULAR template every index folds into [0, n). On a LINEAR
  // template an index outside [0, n) lies off the end of the molecule — that cut
  // does not physically exist, so it is dropped rather than wrapped modulo n to a
  // phantom interior position (wrapping would fabricate cut sites, e.g. for
  // Golden Gate / Type IIS design on linear PCR-product or synthesized fragments).
  const addCut = (raw) => {
    if (circular) {
      cuts.add(((raw % n) + n) % n);
    } else if (raw >= 0 && raw < n) {
      cuts.add(raw);
    }
  };

  // A forward match starting at i nicks the top strand at i + cutTop. A reverse
  // (bottom-strand) match spanning [i, i+L) nicks the top strand at
  // i + (L - cutBottom): cutBottom is the bottom-strand cut offset measured in
  // the top-strand frame, so L - cutBottom mirrors it onto the forward read.
  for (const { start, strand } of recognitionSiteMatches(seq, site, circular)) {
    addCut(
      strand === 1 ? start + enzyme.cutTop : start + (L - enzyme.cutBottom),
    );
  }

  return Array.from(cuts).sort((a, b) => a - b);
};

// Find the START indices of every recognition-site occurrence for `enzyme` in
// `sequence` (forward and reverse strand), sorted and de-duplicated.
//
// Unlike findCutSites this reports where the enzyme BINDS, independent of where
// it cuts. That distinction matters for Type IIS enzymes: a recognition site can
// sit near the end of a LINEAR fragment while its downstream cut falls off that
// end. Such a site is still physically present (and would be re-cut once the
// fragment is ligated into a larger or circular product), so presence checks —
// e.g. Golden Gate scarless verification — must look for the site itself, not
// for a cut landing inside the fragment.
export const findRecognitionSites = (
  sequence,
  enzyme,
  { circular = false } = {},
) => {
  const seq = normalizeSeq(sequence);
  const n = seq.length;
  if (!n || !enzyme || !enzyme.site) return [];

  const site = enzyme.site.toUpperCase();
  if (site.length > n && !circular) return [];

  const starts = recognitionSiteMatches(seq, site, circular).map(
    (match) => match.start,
  );
  return Array.from(new Set(starts)).sort((a, b) => a - b);
};

export default findCutSites;
