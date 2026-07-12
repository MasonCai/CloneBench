// Deterministic local sequence-library similarity search for Tools > Analyze.
//
// Interface contract for UI/command callers:
//   localSimilaritySearch(query, records, {
//     minIdentity?: number,          // 0..1
//     maxResults?: number,
//     includeReverseComplement?: boolean,
//     defaultCircular?: boolean,
//     minAlignedLength?: number
//   }) -> {
//     ok:boolean,
//     toolId:"local-similarity-search",
//     matches: [{
//       recordId, name, strand:1|-1, circular:boolean,
//       identity:number, matches:number, mismatches:number,
//       alignedLength:number, queryCoverage:number,
//       queryStart:number, queryEnd:number,
//       subjectStart:number, subjectEnd:number,
//       subjectWindow:string
//     }],
//     summary:{ queryLength, recordCount, searchedCount, reportedCount },
//     warnings:string[],
//     reason?:string
//   }
//
// Model and boundaries:
// - This is an ungapped local scan over user-provided records. It is local-only
//   and does not query BLAST, public databases, or remote services.
// - When query length <= subject length, the full query is compared against
//   every subject window of query length. For circular records, windows may wrap
//   the origin and are reported with subjectStart > subjectEnd.
// - When query length > subject length, the whole subject is compared against
//   every query window of subject length; queryCoverage then reflects the
//   fraction of the query represented by the subject.
// - Reverse-complement search is implemented by scanning reverseComplement(query)
//   against the stored subject so subject coordinates remain in the record's
//   original forward coordinate system.
// - Gapped alignments and database-scale indexing are intentionally out of
//   scope here; the same contract can be backed by a Rust/k-mer engine later.

import { normalizeSeq, reverseComplement } from "./codonTable.js";

const TOOL_ID = "local-similarity-search";

const DEFAULTS = Object.freeze({
  minIdentity: 0.7,
  maxResults: 20,
  includeReverseComplement: true,
  defaultCircular: false,
  minAlignedLength: 6,
});

// Fall back to the default when a numeric option arrives as NaN/undefined/
// non-number (e.g. an empty UI field parsed to NaN). Without this an invalid
// option silently drops every result: `x >= NaN` is false, and
// `Math.max(1, Math.trunc(NaN))` is NaN so `.slice(0, NaN)` returns nothing.
const numberOr = (value, fallback) =>
  Number.isFinite(value) ? value : fallback;

const round4 = (value) => Math.round(value * 10_000) / 10_000;

const mod = (value, length) => ((value % length) + length) % length;

const normalizeRecord = (record, index, defaultCircular) => {
  if (typeof record === "string") {
    return {
      id: String(index),
      name: `record-${index + 1}`,
      sequence: normalizeSeq(record),
      circular: defaultCircular,
    };
  }
  if (!record || typeof record !== "object") {
    return { warning: `record[${index}] is not a sequence record` };
  }
  const sequence = normalizeSeq(record.sequence || record.seq || "");
  return {
    id: record.id == null ? String(index) : String(record.id),
    name:
      record.name == null || record.name === ""
        ? `record-${index + 1}`
        : String(record.name),
    sequence,
    circular: record.circular == null ? defaultCircular : !!record.circular,
  };
};

const circularSlice = (seq, start, len) => {
  let out = "";
  for (let i = 0; i < len; i++) out += seq[mod(start + i, seq.length)];
  return out;
};

const windowSeq = (seq, start, len, circular) =>
  circular ? circularSlice(seq, start, len) : seq.slice(start, start + len);

const countMatches = (a, b) => {
  let matches = 0;
  for (let i = 0; i < a.length; i++) if (a[i] === b[i]) matches += 1;
  return matches;
};

const betterScore = (candidate, best) => {
  if (!best) return true;
  const a = [
    candidate.identity,
    candidate.queryCoverage,
    candidate.matches,
    -candidate.mismatches,
    -candidate.subjectStart,
    -candidate.queryStart,
  ];
  const b = [
    best.identity,
    best.queryCoverage,
    best.matches,
    -best.mismatches,
    -best.subjectStart,
    -best.queryStart,
  ];
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
};

const scoreSubjectWindows = (query, subject, circular) => {
  const alignedLength = query.length;
  const lastStart = circular
    ? subject.length - 1
    : subject.length - alignedLength;
  let best = null;
  for (let start = 0; start <= lastStart; start++) {
    const subjectWindow = windowSeq(subject, start, alignedLength, circular);
    const matches = countMatches(query, subjectWindow);
    const mismatches = alignedLength - matches;
    const candidate = {
      identity: round4(matches / alignedLength),
      matches,
      mismatches,
      alignedLength,
      queryCoverage: 1,
      queryStart: 0,
      queryEnd: alignedLength,
      subjectStart: start,
      subjectEnd: circular
        ? mod(start + alignedLength, subject.length)
        : start + alignedLength,
      subjectWindow,
    };
    if (betterScore(candidate, best)) best = candidate;
  }
  return best;
};

const scoreQueryWindows = (query, subject) => {
  const alignedLength = subject.length;
  let best = null;
  for (let start = 0; start <= query.length - alignedLength; start++) {
    const queryWindow = query.slice(start, start + alignedLength);
    const matches = countMatches(queryWindow, subject);
    const mismatches = alignedLength - matches;
    const candidate = {
      identity: round4(matches / alignedLength),
      matches,
      mismatches,
      alignedLength,
      queryCoverage: round4(alignedLength / query.length),
      queryStart: start,
      queryEnd: start + alignedLength,
      subjectStart: 0,
      subjectEnd: subject.length,
      subjectWindow: subject,
    };
    if (betterScore(candidate, best)) best = candidate;
  }
  return best;
};

const bestUngapped = (query, subject, circular) => {
  if (query.length <= subject.length) {
    return scoreSubjectWindows(query, subject, circular);
  }
  return scoreQueryWindows(query, subject);
};

const scoreRecord = (query, record, opts) => {
  const orientations = [{ strand: 1, query }];
  if (opts.includeReverseComplement) {
    orientations.push({ strand: -1, query: reverseComplement(query) });
  }

  let best = null;
  for (const orientation of orientations) {
    const candidate = bestUngapped(
      orientation.query,
      record.sequence,
      record.circular,
    );
    if (!candidate) continue;
    const scored = { ...candidate, strand: orientation.strand };
    if (betterScore(scored, best)) best = scored;
  }
  if (!best) return null;

  return Object.freeze({
    recordId: record.id,
    name: record.name,
    strand: best.strand,
    circular: record.circular,
    identity: best.identity,
    matches: best.matches,
    mismatches: best.mismatches,
    alignedLength: best.alignedLength,
    queryCoverage: best.queryCoverage,
    queryStart: best.queryStart,
    queryEnd: best.queryEnd,
    subjectStart: best.subjectStart,
    subjectEnd: best.subjectEnd,
    subjectWindow: best.subjectWindow,
  });
};

export const localSimilaritySearch = (query, records, options = {}) => {
  const merged = { ...DEFAULTS, ...options };
  const opts = Object.freeze({
    ...merged,
    minIdentity: numberOr(merged.minIdentity, DEFAULTS.minIdentity),
    minAlignedLength: numberOr(
      merged.minAlignedLength,
      DEFAULTS.minAlignedLength,
    ),
    maxResults:
      Number.isFinite(merged.maxResults) && merged.maxResults >= 1
        ? Math.trunc(merged.maxResults)
        : DEFAULTS.maxResults,
  });
  const querySeq = normalizeSeq(query);
  if (!querySeq.length) {
    return {
      ok: false,
      toolId: TOOL_ID,
      matches: [],
      summary: {
        queryLength: 0,
        recordCount: Array.isArray(records) ? records.length : 0,
        searchedCount: 0,
        reportedCount: 0,
      },
      warnings: [],
      reason: "localSimilaritySearch: query must contain DNA bases",
    };
  }
  if (!Array.isArray(records)) {
    return {
      ok: false,
      toolId: TOOL_ID,
      matches: [],
      summary: {
        queryLength: querySeq.length,
        recordCount: 0,
        searchedCount: 0,
        reportedCount: 0,
      },
      warnings: [],
      reason: "localSimilaritySearch: records must be an array",
    };
  }
  if (querySeq.length < opts.minAlignedLength) {
    return {
      ok: false,
      toolId: TOOL_ID,
      matches: [],
      summary: {
        queryLength: querySeq.length,
        recordCount: records.length,
        searchedCount: 0,
        reportedCount: 0,
      },
      warnings: [],
      reason: "localSimilaritySearch: query is shorter than minAlignedLength",
    };
  }

  const warnings = [];
  const normalizedRecords = [];
  for (const [index, record] of records.entries()) {
    const normalized = normalizeRecord(record, index, opts.defaultCircular);
    if (normalized.warning) {
      warnings.push(normalized.warning);
      continue;
    }
    if (!normalized.sequence.length) {
      warnings.push(`record[${index}] has no DNA bases`);
      continue;
    }
    if (normalized.sequence.length < opts.minAlignedLength) {
      warnings.push(`record[${index}] is shorter than minAlignedLength`);
      continue;
    }
    normalizedRecords.push(normalized);
  }

  const matches = normalizedRecords
    .map((record) => scoreRecord(querySeq, record, opts))
    .filter(
      (match) =>
        match &&
        match.identity >= opts.minIdentity &&
        match.alignedLength >= opts.minAlignedLength,
    )
    .sort(
      (a, b) =>
        b.identity - a.identity ||
        b.queryCoverage - a.queryCoverage ||
        b.matches - a.matches ||
        a.name.localeCompare(b.name),
    )
    .slice(0, opts.maxResults);

  return {
    ok: true,
    toolId: TOOL_ID,
    matches: Object.freeze(matches),
    summary: {
      queryLength: querySeq.length,
      recordCount: records.length,
      searchedCount: normalizedRecords.length,
      reportedCount: matches.length,
    },
    warnings,
  };
};

export default localSimilaritySearch;
