const IMPORT_WARNING_PATTERNS = [/invalid character/i, /warning/i];

export const isUnsupportedEmblFileName = (fileName = "") =>
  /\.embl$/i.test(String(fileName));

export const classifyImportMessage = (message = "", failed = false) => {
  const text = String(message).toLowerCase();
  // Parser errors prefix the message ("Error: ..."), so check the head to avoid
  // a stray "error" deeper in the text. Lossy warnings ("Invalid character...")
  // can appear AFTER a sequence name ("Sequence <name>: Invalid character..."),
  // so scan the FULL message — matching hasLossyImportMessages so the toast
  // severity and the lossy-import confirm gate stay consistent.
  if (text.slice(0, 40).includes("error")) {
    return failed ? "error" : "warning";
  }
  if (IMPORT_WARNING_PATTERNS.some((pattern) => pattern.test(text))) {
    return "warning";
  }
  return "info";
};

export const hasLossyImportMessages = (messages = []) =>
  Array.isArray(messages) &&
  messages.some((message) =>
    IMPORT_WARNING_PATTERNS.some((pattern) => pattern.test(String(message))),
  );

export const shouldWarnBeforeFastaExport = (
  sequenceData = {},
  options = {},
) => {
  if (options.sequenceKind === "protein") return false;
  return Boolean(
    sequenceData.circular ||
      (sequenceData.features || []).length > 0 ||
      (sequenceData.primers || []).length > 0,
  );
};

export const omitFormatControlOptions = (options = {}) => {
  const converterOptions = { ...options };
  delete converterOptions.sequenceKind;
  return converterOptions;
};
