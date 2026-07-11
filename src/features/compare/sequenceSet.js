// Deterministic sequence-set comparison helpers for Tools > Compare.
//
// Interface contract for UI consumers:
//   compareSequenceSet(records, opts?) -> {
//     ok:boolean,
//     groups:{
//       key:string, length:number, representative:{id:any,index:number},
//       records:{id:any,index:number,length:number,orientation:string,rotation:number}[]
//     }[],
//     uniques:Group[],
//     duplicateGroups:Group[],
//     duplicates:RecordSummary[],
//     summary:{
//       totalRecords:number, validRecords:number, uniqueGroups:number,
//       duplicateGroups:number, duplicateRecords:number
//     },
//     warnings:string[],
//     reason?:string
//   }
//
// Options:
//   circular = false
//   considerReverseComplement = true
//
// Geometry convention:
// - DNA is normalized to A/C/G/T/N; RNA U is converted to T; other characters
//   are removed with per-record warnings.
// - Linear records group by exact normalized sequence. When
//   considerReverseComplement is true, the reverse complement is treated as the
//   same molecule and the lexicographically smaller orientation is used as key.
// - Circular records additionally group by rotation-equivalent sequence using
//   Booth's least-rotation algorithm. The returned rotation is the 0-based
//   offset that rotates the normalized sequence (or its reverse complement) to
//   the group key.

import { reverseComplement } from "../analysis/codonTable.js";

const fail = (reason, warnings = []) => ({
  ok: false,
  groups: [],
  uniques: [],
  duplicateGroups: [],
  duplicates: [],
  summary: {
    totalRecords: 0,
    validRecords: 0,
    uniqueGroups: 0,
    duplicateGroups: 0,
    duplicateRecords: 0,
  },
  warnings,
  reason,
});

const normalizeDna = (sequence, warnings, label) => {
  const raw = String(sequence ?? "")
    .toUpperCase()
    .replace(/U/g, "T");
  const normalized = raw.replace(/[^ACGTN]/g, "");
  if (normalized.length !== raw.length) {
    warnings.push(`${label}: removed non-DNA characters before grouping`);
  }
  return normalized;
};

const asRecord = (record, index) => {
  if (typeof record === "string") {
    return { id: `record-${index + 1}`, sequence: record };
  }
  if (record && typeof record === "object") {
    return {
      id: record.id ?? record.name ?? `record-${index + 1}`,
      sequence: record.sequence,
    };
  }
  return { id: `record-${index + 1}`, sequence: "" };
};

// Booth's algorithm: least lexicographic rotation in O(n).
const leastRotationIndex = (sequence) => {
  const doubled = sequence + sequence;
  const n = sequence.length;
  let i = 0;
  let j = 1;
  let k = 0;
  while (i < n && j < n && k < n) {
    const a = doubled[i + k];
    const b = doubled[j + k];
    if (a === b) {
      k += 1;
      continue;
    }
    if (a > b) {
      i += k + 1;
      if (i <= j) i = j + 1;
    } else {
      j += k + 1;
      if (j <= i) j = i + 1;
    }
    k = 0;
  }
  return Math.min(i, j);
};

const rotate = (sequence, offset) =>
  sequence.slice(offset) + sequence.slice(0, offset);

const circularKey = (sequence) => {
  const rotation = leastRotationIndex(sequence);
  return { key: rotate(sequence, rotation), rotation };
};

const linearKey = (sequence) => ({ key: sequence, rotation: 0 });

const canonicalize = (sequence, { circular, considerReverseComplement }) => {
  const forward = circular ? circularKey(sequence) : linearKey(sequence);
  if (!considerReverseComplement) {
    return { ...forward, orientation: "forward" };
  }

  const rcSequence = reverseComplement(sequence);
  const rc = circular ? circularKey(rcSequence) : linearKey(rcSequence);
  if (rc.key < forward.key) {
    return { ...rc, orientation: "reverse-complement" };
  }
  return { ...forward, orientation: "forward" };
};

const summarizeDuplicateRecords = (groups) =>
  groups.flatMap((group) =>
    group.records.slice(1).map((record) => ({
      ...record,
      representative: group.representative,
      key: group.key,
    })),
  );

export const compareSequenceSet = (
  records,
  { circular = false, considerReverseComplement = true } = {},
) => {
  if (!Array.isArray(records) || records.length === 0) {
    return fail("compareSequenceSet requires at least one record");
  }

  const warnings = [];
  const grouped = new Map();
  let validRecords = 0;

  for (const [index, input] of records.entries()) {
    const record = asRecord(input, index);
    const label = String(record.id);
    const sequence = normalizeDna(record.sequence, warnings, label);
    if (!sequence.length) {
      warnings.push(`${label}: empty sequence skipped`);
      continue;
    }
    validRecords += 1;
    const canonical = canonicalize(sequence, {
      circular,
      considerReverseComplement,
    });
    const group = grouped.get(canonical.key) ?? {
      key: canonical.key,
      length: sequence.length,
      representative: { id: record.id, index },
      records: [],
    };
    group.records.push({
      id: record.id,
      index,
      length: sequence.length,
      orientation: canonical.orientation,
      rotation: canonical.rotation,
    });
    grouped.set(canonical.key, group);
  }

  if (!validRecords) return fail("no non-empty sequence records", warnings);

  const groups = [...grouped.values()].sort((a, b) => {
    if (b.records.length !== a.records.length)
      return b.records.length - a.records.length;
    return String(a.representative.id).localeCompare(
      String(b.representative.id),
    );
  });
  const uniques = groups.filter((group) => group.records.length === 1);
  const duplicateGroups = groups.filter((group) => group.records.length > 1);
  const duplicates = summarizeDuplicateRecords(duplicateGroups);

  return {
    ok: true,
    groups,
    uniques,
    duplicateGroups,
    duplicates,
    summary: {
      totalRecords: records.length,
      validRecords,
      uniqueGroups: groups.length,
      duplicateGroups: duplicateGroups.length,
      duplicateRecords: duplicates.length,
    },
    warnings,
  };
};
