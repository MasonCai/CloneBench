// Deterministic FASTA conversion helpers for Tools > Convert.
//
// Interface contract for UI consumers:
//   parseFasta(text, opts?) -> { ok, records, warnings, reason? }
//   writeFasta(records, opts?) -> { ok, text, warnings, reason? }
//   splitFastaByRecord(text, opts?) -> { ok, files, records, warnings, reason? }
//   combineFasta(inputs, opts?) -> { ok, text, records, warnings, reason? }
//   reverseComplementFasta(text, opts?) -> { ok, text, records, warnings, reason? }
//
// Options:
//   alphabet: "dna" | "protein" | "raw" (default "dna")
//   allowSingleSequence: boolean (parse only; default false)
//   lineWidth: positive integer (write only; default 80)
//   suffix: string (reverseComplementFasta only; default "_rc")
//
// Coordinate/format convention:
// - Records are returned as { id, name, description, sequence, length, index }.
// - DNA parsing uppercases, converts U->T, keeps only A/C/G/T/N, and reports
//   lossy cleanup in warnings instead of hiding it.
// - FASTA writing wraps deterministically and never writes empty records as
//   successful output.

import { reverseComplement } from "../analysis/codonTable.js";

const DNA_ALPHABET = /[^ACGTN]/g;
const PROTEIN_ALPHABET = /[^ACDEFGHIKLMNPQRSTVWYBXZJUO*.-]/g;

const fail = (reason, warnings = []) => ({
  ok: false,
  records: [],
  warnings,
  reason,
});

const normalizeAlphabet = (alphabet) => {
  const value = String(alphabet ?? "dna").toLowerCase();
  if (value === "dna" || value === "protein" || value === "raw") return value;
  return null;
};

const normalizeSequence = (sequence, alphabet, warnings, context) => {
  const raw = String(sequence ?? "").replace(/\s+/g, "");
  if (alphabet === "raw") return raw;

  const upper = raw.toUpperCase();
  if (alphabet === "dna") {
    const dnaLike = upper.replace(/U/g, "T");
    const cleaned = dnaLike.replace(DNA_ALPHABET, "");
    if (cleaned.length !== dnaLike.length) {
      warnings.push(
        `${context}: removed non-DNA characters during FASTA cleanup`,
      );
    }
    return cleaned;
  }

  const cleaned = upper.replace(PROTEIN_ALPHABET, "");
  if (cleaned.length !== upper.length) {
    warnings.push(
      `${context}: removed non-protein characters during FASTA cleanup`,
    );
  }
  return cleaned;
};

const parseHeader = (line, index, warnings) => {
  const header = line.slice(1).trim();
  if (!header) {
    const id = `record_${index + 1}`;
    warnings.push(
      `record ${index + 1}: blank FASTA header replaced with ${id}`,
    );
    return { id, description: "" };
  }
  const parts = header.split(/\s+/);
  const id = parts[0] || `record_${index + 1}`;
  return { id, description: header.slice(id.length).trim() };
};

const finalizeRecord = (state, records, alphabet, warnings) => {
  if (!state) return;
  const sequence = normalizeSequence(
    state.lines.join(""),
    alphabet,
    warnings,
    state.id,
  );
  if (!sequence.length) {
    warnings.push(`${state.id}: empty sequence skipped`);
    return;
  }
  records.push({
    id: state.id,
    name: state.id,
    description: state.description,
    sequence,
    length: sequence.length,
    index: records.length,
  });
};

const addDuplicateWarnings = (records, warnings) => {
  const counts = new Map();
  for (const record of records) {
    const count = counts.get(record.id) ?? 0;
    counts.set(record.id, count + 1);
  }
  for (const [id, count] of counts.entries()) {
    if (count > 1)
      warnings.push(`duplicate FASTA id: ${id} (${count} records)`);
  }
};

export const parseFasta = (
  text,
  { alphabet = "dna", allowSingleSequence = false } = {},
) => {
  const parsedAlphabet = normalizeAlphabet(alphabet);
  if (!parsedAlphabet) return fail(`unsupported FASTA alphabet: ${alphabet}`);

  const input = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!input.trim()) return fail("empty FASTA input");

  const warnings = [];
  const records = [];
  let current = null;
  let sawHeader = false;
  let leadingSequence = [];

  const lines = input.split("\n");
  for (const [lineIndex, rawLine] of lines.entries()) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith(";")) {
      warnings.push(`line ${lineIndex + 1}: FASTA comment ignored`);
      continue;
    }
    if (line.startsWith(">")) {
      sawHeader = true;
      finalizeRecord(current, records, parsedAlphabet, warnings);
      current = { ...parseHeader(line, records.length, warnings), lines: [] };
      continue;
    }
    if (!sawHeader) {
      leadingSequence.push(line);
      continue;
    }
    current.lines.push(line);
  }

  if (!sawHeader && allowSingleSequence) {
    current = { id: "sequence_1", description: "", lines: leadingSequence };
  } else if (!sawHeader) {
    return fail("FASTA input has no header line", warnings);
  } else if (leadingSequence.length) {
    warnings.push("sequence text before the first FASTA header was ignored");
  }

  finalizeRecord(current, records, parsedAlphabet, warnings);
  if (!records.length)
    return fail("FASTA input contained no non-empty records", warnings);
  addDuplicateWarnings(records, warnings);

  return { ok: true, records, warnings };
};

const headerFor = (record) => {
  const rawId = String(record.id ?? record.name ?? "").trim();
  const id = rawId || "record";
  const description = String(record.description ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return description ? `>${id} ${description}` : `>${id}`;
};

const wrapSequence = (sequence, lineWidth) => {
  const lines = [];
  for (let i = 0; i < sequence.length; i += lineWidth) {
    lines.push(sequence.slice(i, i + lineWidth));
  }
  return lines.join("\n");
};

export const writeFasta = (
  records,
  { alphabet = "dna", lineWidth = 80 } = {},
) => {
  const parsedAlphabet = normalizeAlphabet(alphabet);
  if (!parsedAlphabet) return fail(`unsupported FASTA alphabet: ${alphabet}`);
  if (!Array.isArray(records) || records.length === 0) {
    return fail("writeFasta requires at least one record");
  }
  if (!Number.isInteger(lineWidth) || lineWidth < 1 || lineWidth > 1000) {
    return fail("lineWidth must be an integer between 1 and 1000");
  }

  const warnings = [];
  const chunks = [];
  for (const [index, record] of records.entries()) {
    const id = record?.id ?? record?.name ?? `record_${index + 1}`;
    const sequence = normalizeSequence(
      record?.sequence ?? "",
      parsedAlphabet,
      warnings,
      String(id),
    );
    if (!sequence.length) {
      warnings.push(`${id}: empty sequence skipped`);
      continue;
    }
    chunks.push(
      `${headerFor({ ...record, id })}\n${wrapSequence(sequence, lineWidth)}`,
    );
  }

  if (!chunks.length)
    return fail("writeFasta contained no non-empty records", warnings);
  return { ok: true, text: `${chunks.join("\n")}\n`, warnings };
};

const safeFileStem = (id, fallback) => {
  const stem = String(id || fallback)
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return stem || fallback;
};

const uniqueFileName = (stem, seen) => {
  const base = safeFileStem(stem, "record");
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count === 0 ? `${base}.fasta` : `${base}_${count + 1}.fasta`;
};

export const splitFastaByRecord = (text, opts = {}) => {
  const parsed = parseFasta(text, opts);
  if (!parsed.ok) return { ...parsed, files: [] };

  const warnings = [...parsed.warnings];
  const seen = new Map();
  const files = [];
  for (const record of parsed.records) {
    const written = writeFasta([record], opts);
    if (!written.ok) return { ...fail(written.reason, warnings), files: [] };
    warnings.push(...written.warnings);
    files.push({
      fileName: uniqueFileName(record.id, seen),
      record,
      text: written.text,
    });
  }
  return { ok: true, files, records: parsed.records, warnings };
};

export const combineFasta = (inputs, opts = {}) => {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return fail("combineFasta requires at least one input");
  }
  const warnings = [];
  const records = [];

  for (const [index, input] of inputs.entries()) {
    if (typeof input === "string") {
      const parsed = parseFasta(input, opts);
      if (!parsed.ok)
        return fail(`input ${index + 1}: ${parsed.reason}`, warnings);
      records.push(...parsed.records);
      warnings.push(...parsed.warnings);
    } else if (input && typeof input === "object") {
      records.push(input);
    } else {
      return fail(`input ${index + 1}: unsupported FASTA input`, warnings);
    }
  }

  const written = writeFasta(records, opts);
  if (!written.ok)
    return fail(written.reason, [...warnings, ...written.warnings]);
  // Re-parse the canonical combined output to normalize records AND to surface
  // warnings that only emerge once inputs are merged — chiefly duplicate ids
  // across separate inputs (parseFasta detects them, but taking only `.records`
  // here previously discarded them, so combining files that share an id gave no
  // warning). Canonical FASTA can't re-trigger comment/leading-sequence/
  // normalization warnings, so the reparse's only new strings are duplicate-id
  // warnings; filter out any string an input already emitted to avoid
  // double-reporting a dup that lived inside a single input.
  const reparsed = parseFasta(written.text, opts);
  const priorWarnings = [...warnings, ...written.warnings];
  return {
    ok: true,
    text: written.text,
    records: reparsed.records,
    warnings: [
      ...priorWarnings,
      ...reparsed.warnings.filter((w) => !priorWarnings.includes(w)),
    ],
  };
};

export const reverseComplementFasta = (
  text,
  { suffix = "_rc", lineWidth = 80, ...opts } = {},
) => {
  const parsed = parseFasta(text, { ...opts, alphabet: "dna" });
  if (!parsed.ok) return { ...parsed, text: "" };

  const records = parsed.records.map((record) => ({
    ...record,
    id: `${record.id}${suffix}`,
    name: `${record.id}${suffix}`,
    description: `reverse complement of ${record.id}`,
    sequence: reverseComplement(record.sequence),
  }));
  const written = writeFasta(records, { alphabet: "dna", lineWidth });
  if (!written.ok)
    return { ...fail(written.reason, parsed.warnings), text: "" };
  return {
    ok: true,
    text: written.text,
    records,
    warnings: [...parsed.warnings, ...written.warnings],
  };
};
