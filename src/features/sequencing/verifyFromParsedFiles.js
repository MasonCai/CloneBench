// Sequencing import wiring — parsed-file -> verification (v0.2 / T9).
//
// Bridges @teselagen/bio-parsers output to the T9 verdict engine. The bio
// parsers (genbankToJson / fastaToJson / anyToJson / ab1ToJson) all return an
// array of `{ messages: string[], success: boolean, parsedSequence: { name,
// sequence, circular, features, chromatogramData?: { qualNums?: number[] } } }`.
// This module is PURE: it consumes ALREADY-PARSED objects of that shape. Parser
// integration is covered separately with explicitly synthetic AB1 binaries;
// an authorized real-instrument fixture is still required for compatibility
// evidence.
//
// The real-parser ADAPTER — turning an on-disk `.ab1` / `.gbk` / `.fasta` file
// into the `parsedFile` objects this module expects (calling the async
// anyToJson / ab1ToJson, awaiting them, and unwrapping `parsedSequence`) — is a
// kept separate so this layer stays deterministic.
//
// Reuse, not re-implementation:
// - normalizeSeq + verifySequencing/VERDICT come from the T8/T9 engines.
// - classifyImportMessage + hasLossyImportMessages come from the shared format
//   warning layer, so a lossy SEQUENCING read surfaces exactly the same
//   severity ("Invalid character(s) detected and removed" -> warning/lossy) as a
//   lossy LIBRARY import. Message classification is NOT duplicated here.

import {
  classifyImportMessage,
  hasLossyImportMessages,
} from "../formats/formatWarnings.js";
import { chromatogramQc } from "./chromatogramQc.js";
import { normalizeSeq } from "./circularAlign.js";
import { VERDICT, verifySequencing } from "./verifySequencing.js";

// Severity ranking so we can take the worst classification across messages.
const SEVERITY_RANK = { info: 0, warning: 1, error: 2 };
const worse = (a, b) => (SEVERITY_RANK[b] > SEVERITY_RANK[a] ? b : a);

// Convert one parsed file (the parsedSequence-level object) into a read for the
// verdict engine. `id` precedence: explicit caller id > parsed name > fallback.
// The DNA is normalized up front so a lossy read still verifies on its clean
// bases. Quality (Phred-ish qualNums from a chromatogram) is passed through when
// present and left undefined otherwise — the engine ignores it today, but it is
// carried so a future consensus/quality model can use it without re-parsing.
export const parsedFileToRead = (parsedFile, { id, index = 0 } = {}) => {
  const resolvedId = id ?? parsedFile?.name ?? `read-${index + 1}`;
  const read = {
    id: resolvedId,
    sequence: normalizeSeq(parsedFile?.sequence || ""),
  };
  const quality = parsedFile?.chromatogramData?.qualNums;
  if (quality !== undefined) read.quality = quality;
  return read;
};

// Inspect one parsed file and report its import health, mirroring the library
// import gate. A file is BLOCKING when the parser failed (`success === false`)
// or it carries no usable sequence — empty is fatal for a reference and makes a
// read skippable. Format warnings + lossy flag + worst severity all come from
// the shared classifier so toasts/gates stay consistent across the app.
export const inspectParsedFile = (parsedFile, role = "read") => {
  const messages = Array.isArray(parsedFile?.messages)
    ? parsedFile.messages
    : [];
  const failed = parsedFile?.success === false;
  const sequence = normalizeSeq(parsedFile?.sequence || "");
  const empty = sequence.length === 0;

  const blockingErrors = [];
  if (failed) {
    blockingErrors.push(
      messages.find((m) => classifyImportMessage(m, true) === "error") ||
        `Failed to parse ${role}`,
    );
  }
  if (empty) {
    blockingErrors.push(`Empty ${role} sequence`);
  }

  const formatWarnings = messages.filter(
    (m) => classifyImportMessage(m, failed) !== "info",
  );
  const lossy = hasLossyImportMessages(messages);

  let severity = "info";
  for (const m of messages) {
    severity = worse(severity, classifyImportMessage(m, failed));
  }
  // A hard parse failure is an error even if it emitted no classifiable text.
  if (failed) severity = worse(severity, "error");

  return {
    ok: blockingErrors.length === 0,
    blockingErrors,
    formatWarnings,
    lossy,
    severity,
  };
};

// Verify already-parsed sequencing reads against an already-parsed reference.
//
// `referenceFile` / `readFiles` are parsedSequence-shaped objects (single read
// file or an array). Returns the full verifySequencing result plus an
// `importReport` aggregating parser health so a caller can surface the same
// severities the library import layer shows.
//
// If the REFERENCE is blocked (empty or failed to parse) we do NOT throw and we
// do NOT run alignment — there is nothing trustworthy to align against. Instead
// we return a documented blocked result: verdict = PASS_WITH_WARNINGS (the
// conservative non-FAIL state — no variant was actually observed) with
// `importReport.blocked = true` so the UI can show a clear "can't verify yet"
// state rather than a misleading PASS or a thrown error.
export const verifyFromParsedFiles = (
  referenceFile,
  readFiles,
  { circular, scoring, minAlignable } = {},
) => {
  const referenceInspect = inspectParsedFile(referenceFile, "reference");
  const fileList = Array.isArray(readFiles)
    ? readFiles
    : readFiles == null
      ? []
      : [readFiles];

  const reads = fileList.map((file, index) =>
    parsedFileToRead(file, { index }),
  );
  const readInspects = fileList.map((file, index) => ({
    id: reads[index].id,
    ...inspectParsedFile(file, "read"),
  }));

  const anyLossy = referenceInspect.lossy || readInspects.some((r) => r.lossy);

  const importReport = {
    reference: referenceInspect,
    reads: readInspects,
    anyLossy,
    blocked: !referenceInspect.ok,
  };

  if (importReport.blocked) {
    const refLen = normalizeSeq(referenceFile?.sequence || "").length;
    return {
      verdict: VERDICT.PASS_WITH_WARNINGS,
      reads: [],
      variants: [],
      evidence: {
        referenceLength: refLen,
        circular: circular ?? true,
        totalReads: reads.length,
        alignedReads: 0,
        unalignedReads: reads.map((r) => r.id),
        coverage: 0,
        variantCount: 0,
        variantsByType: { snv: 0, insertion: 0, deletion: 0 },
      },
      importReport,
    };
  }

  const reference = normalizeSeq(referenceFile?.sequence || "");
  // Pass through only the opts the engine understands, omitting undefined so
  // verifySequencing's own defaults (circular, minAlignable) apply.
  const opts = {};
  if (circular !== undefined) opts.circular = circular;
  if (scoring !== undefined) opts.scoring = scoring;
  if (minAlignable !== undefined) opts.minAlignable = minAlignable;

  const result = verifySequencing(reference, reads, opts);
  const readsWithChromatograms = result.reads.map((read, index) => {
    const chromatogramData = fileList[index]?.chromatogramData;
    if (!chromatogramData || typeof chromatogramData !== "object") return read;
    return {
      ...read,
      chromatogramData,
      chromatogramQc: chromatogramQc(fileList[index]),
    };
  });

  return { ...result, reads: readsWithChromatograms, importReport };
};
