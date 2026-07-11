// Sample collection shown in browser-preview mode (the native local library is
// unavailable without the Tauri desktop runtime). This populates the collection
// view so it is demoable and developable in a plain browser, and gives visitors
// a real "try it" first impression instead of an empty page. Clearly labelled as
// sample data in the UI; never persisted.
import exampleSequenceData from "@/exampleData/exampleSequenceData";
import { countMatches } from "@/features/analysis/sequenceSearch.js";
import type {
  FolderRecord,
  SequenceSummary,
} from "@/services/tauri/libraryClient";

type DemoSequenceData = {
  circular?: boolean;
  name?: string;
  sequence?: string;
  [key: string]: unknown;
};

export const DEMO_FOLDERS: FolderRecord[] = [
  {
    id: "demo-vectors",
    name: "Vectors",
    parentId: null,
    sortOrder: 0,
    createdAt: "2026-06-18T00:00:00Z",
    updatedAt: "2026-06-18T00:00:00Z",
  },
  {
    id: "demo-inserts",
    name: "Inserts",
    parentId: null,
    sortOrder: 1,
    createdAt: "2026-06-18T00:00:00Z",
    updatedAt: "2026-06-18T00:00:00Z",
  },
];

export const DEMO_SUMMARIES: SequenceSummary[] = [
  {
    id: "demo-puc19",
    name: "pUC19",
    circular: true,
    length: 2686,
    folderId: "demo-vectors",
    tags: ["cloning vector", "AmpR", "lacZα"],
    formatOrigin: "genbank",
    updatedAt: "2026-06-20T10:12:00Z",
    lastOpenedAt: "2026-06-25T09:00:00Z",
  },
  {
    id: "demo-pet28a",
    name: "Synthetic expression-vector layout",
    circular: true,
    length: 5369,
    folderId: "demo-vectors",
    tags: ["expression", "KanR", "His-tag"],
    formatOrigin: "synthetic",
    updatedAt: "2026-06-22T14:30:00Z",
    lastOpenedAt: null,
  },
  {
    id: "demo-pcdna31",
    name: "Synthetic mammalian-vector layout",
    circular: true,
    length: 5428,
    folderId: "demo-vectors",
    tags: ["mammalian", "CMV", "NeoR"],
    formatOrigin: "synthetic",
    updatedAt: "2026-06-19T16:05:00Z",
    lastOpenedAt: null,
  },
  {
    id: "demo-egfp",
    name: "Synthetic fluorescent insert layout",
    circular: false,
    length: 720,
    folderId: "demo-inserts",
    tags: ["fluorophore", "CDS"],
    formatOrigin: "synthetic",
    updatedAt: "2026-06-23T11:20:00Z",
    lastOpenedAt: null,
  },
  {
    id: "demo-grna",
    name: "Synthetic gRNA scaffold layout",
    circular: false,
    length: 96,
    folderId: "demo-inserts",
    tags: ["CRISPR", "oligo"],
    formatOrigin: "synthetic",
    updatedAt: "2026-06-21T09:10:00Z",
    lastOpenedAt: null,
  },
];

const cloneExampleSequence = (): DemoSequenceData =>
  JSON.parse(JSON.stringify(exampleSequenceData)) as DemoSequenceData;

const previewSequence = (length: number) => {
  const pattern = "ATGCGTAC";
  return Array.from({ length }, (_, i) => pattern[i % pattern.length]).join("");
};

export const demoSequenceDataForId = (id: string): DemoSequenceData | null => {
  const summary = DEMO_SUMMARIES.find((record) => record.id === id);
  if (!summary) return null;

  if (summary.id === "demo-puc19") {
    return {
      ...cloneExampleSequence(),
      circular: summary.circular,
      name: summary.name,
    };
  }

  // Browser-preview scaffold only: enough structure to test navigation and layout
  // without pretending to ship a verified public plasmid reference.
  return {
    circular: summary.circular,
    name: summary.name,
    parts: [],
    primers: [],
    sequence: previewSequence(summary.length),
    features: summary.tags.map((tag, index) => ({
      id: `${summary.id}-tag-${index}`,
      name: tag,
      start: Math.min(index * 90, Math.max(summary.length - 1, 0)),
      end: Math.min(index * 90 + 30, Math.max(summary.length - 1, 0)),
      strand: 1,
      type: "misc_feature",
    })),
  };
};

// Subsequence ("bases") match over the preview sequence, so the demo honors the
// search box's advertised "names, tags, or bases". Without this the browser
// preview silently ignored base queries: a visitor searching a real motif (e.g.
// GAATTC) got "No matching sequences" even though demo pUC19 ships the real
// reference. Only DNA-looking queries (>= 3 nt) take this branch, so a normal
// name/tag word is not also matched as bases. Matching reuses the verified,
// circular-aware sequenceSearch engine (both strands, origin-spanning) rather
// than a hand-rolled substring, so the demo mirrors the native library search.
const BASE_QUERY = /^[acgtn]+$/i;

const demoRecordMatchesBases = (
  record: SequenceSummary,
  loweredQuery: string,
): boolean => {
  if (loweredQuery.length < 3 || !BASE_QUERY.test(loweredQuery)) return false;
  const seq = demoSequenceDataForId(record.id)?.sequence ?? "";
  if (!seq) return false;
  return (
    countMatches(seq, loweredQuery, { circular: Boolean(record.circular) }) > 0
  );
};

// Apply the same folder/search filtering the native list does, client-side, so
// the preview demo behaves like the real collection. Defined last so it follows
// the demo-record and bases-match helpers it references (no forward reference,
// which tripped a dev-time temporal-dead-zone ReferenceError under Vite HMR).
export const filterDemoRecords = (
  selectedFolderId: string,
  query: string,
  rootFolder: string,
  allFolders: string,
  trashFolder: string,
): SequenceSummary[] => {
  if (selectedFolderId === trashFolder) return [];
  let recs = DEMO_SUMMARIES;
  if (selectedFolderId === rootFolder) {
    recs = recs.filter((r) => !r.folderId);
  } else if (selectedFolderId !== allFolders) {
    recs = recs.filter((r) => r.folderId === selectedFolderId);
  }
  const q = query.trim().toLowerCase();
  if (q) {
    recs = recs.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.tags.some((t) => t.toLowerCase().includes(q)) ||
        demoRecordMatchesBases(r, q),
    );
  }
  return recs;
};
