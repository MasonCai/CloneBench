// Metadata-only helpers for the session Data workspace.
// They never open file contents or infer biological conclusions. The purpose
// is to keep large sequencing deliveries searchable, sortable, and honest
// about file class before persistent Data Drive storage is authorized.

export const WORKSPACE_FILE_FILTER = Object.freeze({
  ALL: "all",
  ATTENTION: "attention",
  CONSENSUS: "consensus",
  RAW: "raw",
  REFERENCE: "reference",
  SANGER: "sanger",
});

export const WORKSPACE_FILE_SORT = Object.freeze({
  IMPORTED: "imported",
  NAME: "name",
  SIZE: "size",
  STATE: "state",
  TYPE: "type",
});

export const WORKSPACE_FILE_TYPE = Object.freeze({
  FASTA: "sequencingResults.fileType.fasta",
  FASTQ: "sequencingResults.fileType.fastq",
  GENBANK: "sequencingResults.fileType.genbank",
  LIBRARY: "sequencingResults.fileType.library",
  SANGER: "sequencingResults.fileType.sanger",
  SEQUENCE: "sequencingResults.fileType.sequence",
  TEXT: "sequencingResults.fileType.text",
});

const extensionOf = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/\.(?:bgz|gz)$/i, "")
    .split(".")
    .pop();

export const workspaceFileTypeKey = (name, libraryReference = false) => {
  if (libraryReference) return WORKSPACE_FILE_TYPE.LIBRARY;
  const extension = extensionOf(name);
  if (["ab", "ab1", "abif"].includes(extension)) {
    return WORKSPACE_FILE_TYPE.SANGER;
  }
  if (["gb", "gbk", "genbank"].includes(extension)) {
    return WORKSPACE_FILE_TYPE.GENBANK;
  }
  if (["fa", "fas", "fasta", "fna"].includes(extension)) {
    return WORKSPACE_FILE_TYPE.FASTA;
  }
  if (["fastq", "fq"].includes(extension)) {
    return WORKSPACE_FILE_TYPE.FASTQ;
  }
  if (extension === "txt") return WORKSPACE_FILE_TYPE.TEXT;
  return WORKSPACE_FILE_TYPE.SEQUENCE;
};

export const matchesWorkspaceFileFilter = (row, filter) => {
  if (filter === WORKSPACE_FILE_FILTER.ALL) return true;
  if (filter === WORKSPACE_FILE_FILTER.REFERENCE)
    return row?.reference === true;
  if (filter === WORKSPACE_FILE_FILTER.SANGER) {
    return row?.fileType === WORKSPACE_FILE_TYPE.SANGER;
  }
  if (filter === WORKSPACE_FILE_FILTER.RAW) {
    return row?.fileType === WORKSPACE_FILE_TYPE.FASTQ;
  }
  if (filter === WORKSPACE_FILE_FILTER.CONSENSUS) {
    return [
      WORKSPACE_FILE_TYPE.FASTA,
      WORKSPACE_FILE_TYPE.GENBANK,
      WORKSPACE_FILE_TYPE.SEQUENCE,
      WORKSPACE_FILE_TYPE.TEXT,
    ].includes(row?.fileType);
  }
  if (filter === WORKSPACE_FILE_FILTER.ATTENTION) {
    return row?.state === "review" || row?.state === "difference";
  }
  return true;
};

const compareText = (left, right) =>
  String(left || "").localeCompare(String(right || ""), undefined, {
    numeric: true,
    sensitivity: "base",
  });

export const sortWorkspaceRows = (rows, sort) => {
  const list = Array.isArray(rows) ? rows : [];
  if (sort === WORKSPACE_FILE_SORT.IMPORTED) return [...list];
  return list
    .map((row, index) => ({ index, row }))
    .sort((left, right) => {
      // A bound reference remains the anchor at the top of the batch even when
      // users sort thousands of observations beneath it.
      if (left.row?.reference !== right.row?.reference) {
        return left.row?.reference ? -1 : 1;
      }
      let compared = 0;
      if (sort === WORKSPACE_FILE_SORT.NAME) {
        compared = compareText(left.row?.name, right.row?.name);
      } else if (sort === WORKSPACE_FILE_SORT.TYPE) {
        compared = compareText(left.row?.fileType, right.row?.fileType);
      } else if (sort === WORKSPACE_FILE_SORT.STATE) {
        compared = compareText(left.row?.state, right.row?.state);
      } else if (sort === WORKSPACE_FILE_SORT.SIZE) {
        const leftBytes = Number.isFinite(left.row?.bytes)
          ? left.row.bytes
          : -1;
        const rightBytes = Number.isFinite(right.row?.bytes)
          ? right.row.bytes
          : -1;
        compared = rightBytes - leftBytes;
      }
      return compared || left.index - right.index;
    })
    .map(({ row }) => row);
};
