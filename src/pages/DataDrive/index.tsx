import "./style.css";

import { Button, Icon } from "@blueprintjs/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import SideRail from "@/components/SideRail";
import { langFormat } from "@/lang";
import {
  type BatchPackageProgress,
  type DataAssetRecord,
  type DataBatchSummary,
  dataDriveClient,
  type DataHealthReport,
  type DataImportProgress,
  type DataSampleRecord,
  type DataTag,
  type FullBackupProgress,
  type ListDataBatchesQuery,
  type ObjectStoreStats,
  type SampleAssetBindingRecord,
  type SequencingMethod,
} from "@/services/tauri/dataDriveClient";
import {
  type FolderRecord,
  isTauri,
  libraryClient,
} from "@/services/tauri/libraryClient";

import BatchDetail from "./BatchDetail";
import type { SampleSuggestion } from "./BatchSamples";
import BatchTable from "./BatchTable";
import BatchTagDialog from "./BatchTagDialog";
import DataDriveHeader, { formatBytes } from "./DataDriveHeader";
import DataDriveNavigator, {
  type DataFolderScope,
  type DataSmartView,
} from "./DataDriveNavigator";
import DataDriveToolbar from "./DataDriveToolbar";
import {
  DEMO_DATA_FOLDERS,
  DEMO_DATA_STATS,
  DEMO_DATA_TAGS,
  filterDemoDataBatches,
  getDemoDataAssets,
  getDemoDataSamples,
} from "./demoDataDrive";
import ImportBatchDialog from "./ImportBatchDialog";

type DataDriveProps = {
  history: { push: (path: string) => void };
  location?: { search?: string };
};
const PAGE_SIZE = 100;
const DATA_SMART_VIEWS = new Set<DataSmartView>([
  "all",
  "recent",
  "needs_reference",
  "analyzable",
  "needs_review",
  "incomplete",
  "differences",
  "attachments",
]);

const smartViewFromSearch = (search = ""): DataSmartView => {
  const value = new URLSearchParams(search).get("view") as DataSmartView | null;
  return value && DATA_SMART_VIEWS.has(value) ? value : "all";
};

const batchIdFromSearch = (search = ""): string | null =>
  new URLSearchParams(search).get("batchId");

const errorMessage = (cause: unknown): string => {
  if (cause instanceof Error) return cause.message;
  if (
    typeof cause === "object" &&
    cause !== null &&
    "message" in cause &&
    typeof cause.message === "string"
  ) {
    return cause.message;
  }
  if (typeof cause === "string") return cause;
  try {
    return JSON.stringify(cause);
  } catch {
    return String(cause);
  }
};

const DataDrive = ({ history, location }: DataDriveProps) => {
  const desktop = isTauri();
  const [batches, setBatches] = useState<DataBatchSummary[]>([]);
  const [assets, setAssets] = useState<DataAssetRecord[]>([]);
  const [samples, setSamples] = useState<DataSampleRecord[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [tags, setTags] = useState<DataTag[]>([]);
  const [stats, setStats] = useState<ObjectStoreStats | null>(null);
  const [health, setHealth] = useState<DataHealthReport | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState<SequencingMethod | "all">("all");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState<ListDataBatchesQuery["sort"]>("recent");
  const [recycleBin, setRecycleBin] = useState(false);
  const [smartView, setSmartView] = useState<DataSmartView>(() =>
    smartViewFromSearch(location?.search),
  );
  const [folderScope, setFolderScope] = useState<DataFolderScope>("all");
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(desktop);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [activeImportSession, setActiveImportSession] = useState<string | null>(
    null,
  );
  const [importProgress, setImportProgress] =
    useState<DataImportProgress | null>(null);
  const [tagOpen, setTagOpen] = useState(false);
  const [savingTags, setSavingTags] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] =
    useState<FullBackupProgress | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] =
    useState<FullBackupProgress | null>(null);
  const [packageOperation, setPackageOperation] = useState<
    "export" | "import" | null
  >(null);
  const [packageProgress, setPackageProgress] =
    useState<BatchPackageProgress | null>(null);
  const openedBatchLink = useRef<string | null>(null);

  const filters = useMemo<ListDataBatchesQuery>(
    () => ({
      deleted: recycleBin,
      folderId:
        folderScope !== "all" && folderScope !== "root"
          ? folderScope
          : undefined,
      limit: PAGE_SIZE,
      method,
      query,
      rootOnly: folderScope === "root",
      smartView: recycleBin ? "all" : smartView,
      sort,
      tag,
    }),
    [folderScope, method, query, recycleBin, smartView, sort, tag],
  );

  useEffect(() => {
    const next = smartViewFromSearch(location?.search);
    setSmartView(next);
    setRecycleBin(false);
    if (batchIdFromSearch(location?.search)) {
      setFolderScope("all");
      setMethod("all");
      setQuery("");
      setTag("");
    }
  }, [location?.search]);

  // Monotonic token so a slow in-flight list (e.g. FTS over a large library)
  // that resolves after a newer filter/search change cannot overwrite the
  // current results. Mirrors the `cancelled` guard on the listAssets effect.
  const loadToken = useRef(0);
  const loadBatches = useCallback(
    async (append = false) => {
      if (!desktop) {
        // Browser preview: serve the sample deliveries so the drive is a real
        // file-management view instead of an empty shell.
        setBatches(filterDemoDataBatches(filters));
        setHasMore(false);
        setLoading(false);
        return;
      }
      const token = (loadToken.current += 1);
      setLoading(true);
      setError(null);
      try {
        const rows = await dataDriveClient.listBatches({
          ...filters,
          offset: append ? batches.length : 0,
        });
        if (loadToken.current !== token) return;
        setBatches((current) => (append ? [...current, ...rows] : rows));
        setHasMore(rows.length === PAGE_SIZE);
      } catch (cause) {
        if (loadToken.current !== token) return;
        setError(errorMessage(cause));
      } finally {
        if (loadToken.current === token) setLoading(false);
      }
    },
    [batches.length, desktop, filters],
  );

  const refreshReferenceData = useCallback(async () => {
    if (!desktop) {
      setTags(DEMO_DATA_TAGS);
      setFolders(DEMO_DATA_FOLDERS);
      setStats(DEMO_DATA_STATS);
      return;
    }
    const [nextTags, nextFolders, nextStats, nextHealth] = await Promise.all([
      dataDriveClient.listTags(),
      libraryClient.listFolders(),
      dataDriveClient.storageStats(),
      dataDriveClient.healthcheck(),
    ]);
    setTags(nextTags);
    setFolders(nextFolders);
    setStats(nextStats);
    setHealth(nextHealth);
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return undefined;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen<FullBackupProgress>("data-full-restore-progress", (event) => {
      if (!disposed) setRestoreProgress(event.payload);
    }).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });
    return () => {
      disposed = true;
      stop?.();
    };
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return undefined;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen<BatchPackageProgress>(
      "data-batch-package-progress",
      (event) => {
        if (!disposed) setPackageProgress(event.payload);
      },
    ).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });
    return () => {
      disposed = true;
      stop?.();
    };
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return undefined;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen<FullBackupProgress>("data-full-backup-progress", (event) => {
      if (!disposed) setBackupProgress(event.payload);
    }).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });
    return () => {
      disposed = true;
      stop?.();
    };
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return undefined;
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen<DataImportProgress>("data-import-progress", (event) => {
      if (!disposed && event.payload.sessionId === activeImportSession) {
        setImportProgress(event.payload);
      }
    }).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });
    return () => {
      disposed = true;
      stop?.();
    };
  }, [activeImportSession, desktop]);

  useEffect(() => {
    void loadBatches(false);
  }, [filters]);

  useEffect(() => {
    void refreshReferenceData().catch((cause) => setError(errorMessage(cause)));
  }, [refreshReferenceData]);

  useEffect(() => {
    const requestedId = batchIdFromSearch(location?.search);
    if (
      !desktop ||
      loading ||
      !requestedId ||
      openedBatchLink.current === requestedId
    ) {
      return undefined;
    }
    let cancelled = false;
    void dataDriveClient
      .listBatches({ limit: 1, query: requestedId })
      .then((rows) => {
        if (cancelled || !rows[0]) return;
        const requested = rows[0];
        openedBatchLink.current = requested.id;
        setBatches((current) =>
          current.some((batch) => batch.id === requested.id)
            ? current
            : [requested, ...current],
        );
        setSelectedId(requested.id);
      })
      .catch((cause) => {
        if (!cancelled) setError(errorMessage(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [desktop, loading, location?.search]);

  useEffect(() => {
    if (!batches.some((batch) => batch.id === selectedId)) {
      setSelectedId(batches[0]?.id ?? null);
    }
    setSelectedIds((current) =>
      current.filter((id) => batches.some((batch) => batch.id === id)),
    );
  }, [batches, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setAssets([]);
      setSamples([]);
      return;
    }
    if (!desktop) {
      setAssets(getDemoDataAssets(selectedId));
      setSamples(getDemoDataSamples(selectedId));
      return;
    }
    let cancelled = false;
    setLoadingAssets(true);
    void Promise.all([
      dataDriveClient.listAssets(selectedId),
      dataDriveClient.listSamples(selectedId),
    ])
      .then(([assetRows, sampleRows]) => {
        if (cancelled) return;
        setAssets(assetRows);
        setSamples(sampleRows);
      })
      .catch((cause) => {
        if (!cancelled) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setLoadingAssets(false);
      });
    return () => {
      cancelled = true;
    };
  }, [desktop, selectedId]);

  const refreshSamples = useCallback(async () => {
    if (!selectedId) {
      setSamples([]);
      return;
    }
    setSamples(await dataDriveClient.listSamples(selectedId));
  }, [selectedId]);

  const selectedBatch =
    batches.find((batch) => batch.id === selectedId) ?? null;
  const actionIds = selectedIds.length
    ? selectedIds
    : selectedId
      ? [selectedId]
      : [];
  // saveTags writes the chosen set to EVERY batch in actionIds (replace
  // semantics). Seed the dialog from the union of all target batches' tags so a
  // bulk edit preserves and surfaces every existing tag instead of silently
  // overwriting the non-active batches with only the active batch's tags.
  const actionTagNames = [
    ...new Set(
      batches
        .filter((batch) => actionIds.includes(batch.id))
        .flatMap((batch) => batch.tags),
    ),
  ];

  const choosePaths = async (): Promise<string[]> => {
    // No Tauri file dialog in the browser preview (demo data is read-only).
    if (!desktop) return [];
    const chosen = await open({
      directory: false,
      multiple: true,
      filters: [
        {
          name: langFormat("dataDrive.import.fileFilter"),
          extensions: [
            "ab1",
            "abif",
            "fastq",
            "fq",
            "gz",
            "fasta",
            "fa",
            "fna",
            "gb",
            "gbk",
            "txt",
            "pdf",
            "csv",
            "tsv",
          ],
        },
      ],
    });
    if (!chosen) return [];
    return Array.isArray(chosen) ? chosen : [chosen];
  };

  const reportImport = (
    imported: number,
    failed: number,
    reused: number,
    cancelled: boolean,
  ) => {
    if (cancelled) {
      window.toastr?.warning?.(
        langFormat("dataDrive.import.cancelled", { imported }),
      );
      return;
    }
    if (failed > 0) {
      window.toastr?.warning?.(
        langFormat("dataDrive.import.partial", { failed, imported }),
      );
    } else {
      window.toastr?.success?.(
        langFormat("dataDrive.import.success", { imported, reused }),
      );
    }
  };

  const importNewBatch = async (input: {
    folderId: string | null;
    method: SequencingMethod;
    name: string;
  }) => {
    setImporting(true);
    setError(null);
    try {
      const paths = await choosePaths();
      if (!paths.length) return;
      const batch = await dataDriveClient.createBatch(input);
      const sessionId = crypto.randomUUID();
      setActiveImportSession(sessionId);
      const report = await dataDriveClient.importFiles(
        batch.id,
        paths.map((sourcePath) => ({ sourcePath })),
        sessionId,
      );
      reportImport(
        report.imported,
        report.failed,
        report.reusedObjects,
        report.cancelled,
      );
      setImportOpen(false);
      await Promise.all([loadBatches(false), refreshReferenceData()]);
      setSelectedId(batch.id);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setImporting(false);
      setActiveImportSession(null);
      setImportProgress(null);
    }
  };

  const addFiles = async () => {
    if (!desktop || !selectedId) return;
    setImporting(true);
    setError(null);
    try {
      const paths = await choosePaths();
      if (!paths.length) return;
      const sessionId = crypto.randomUUID();
      setActiveImportSession(sessionId);
      const report = await dataDriveClient.importFiles(
        selectedId,
        paths.map((sourcePath) => ({ sourcePath })),
        sessionId,
      );
      reportImport(
        report.imported,
        report.failed,
        report.reusedObjects,
        report.cancelled,
      );
      setAssets(await dataDriveClient.listAssets(selectedId));
      await Promise.all([loadBatches(false), refreshReferenceData()]);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setImporting(false);
      setActiveImportSession(null);
      setImportProgress(null);
    }
  };

  const cancelImport = async () => {
    if (!activeImportSession) return;
    try {
      await dataDriveClient.cancelImport(activeImportSession);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const createFolder = async (name: string) => {
    try {
      const created = await libraryClient.createFolder(name);
      await refreshReferenceData();
      setFolderScope(created.id);
      window.toastr?.success?.(langFormat("library.folder.created"));
    } catch (cause) {
      setError(errorMessage(cause));
      throw cause;
    }
  };

  const renameFolder = async (folder: FolderRecord, name: string) => {
    try {
      await libraryClient.renameFolder(folder.id, name);
      await refreshReferenceData();
      window.toastr?.success?.(langFormat("library.folder.renamed"));
    } catch (cause) {
      setError(errorMessage(cause));
      throw cause;
    }
  };

  const deleteFolder = async (folder: FolderRecord) => {
    if (
      !window.confirm(
        langFormat("dataDrive.folder.delete.confirm", { name: folder.name }),
      )
    ) {
      return;
    }
    try {
      await libraryClient.deleteFolder(folder.id);
      if (folderScope === folder.id) setFolderScope("root");
      await Promise.all([refreshReferenceData(), loadBatches(false)]);
      window.toastr?.success?.(langFormat("library.folder.deleted"));
    } catch (cause) {
      setError(errorMessage(cause));
      throw cause;
    }
  };

  const moveBatches = async (folderId: string | null) => {
    if (!desktop || !actionIds.length) return;
    try {
      await dataDriveClient.moveBatches(actionIds, folderId);
      setSelectedIds([]);
      await loadBatches(false);
      window.toastr?.success?.(
        langFormat("dataDrive.folder.move.success", {
          count: actionIds.length,
        }),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const renameBatch = async (name: string) => {
    if (!desktop || !selectedBatch) return;
    try {
      const updated = await dataDriveClient.updateBatch(selectedBatch.id, {
        name,
      });
      setBatches((current) =>
        current.map((batch) => (batch.id === updated.id ? updated : batch)),
      );
    } catch (cause) {
      setError(errorMessage(cause));
      throw cause;
    }
  };

  const changeBatchMethod = async (methodValue: SequencingMethod) => {
    if (!desktop || !selectedBatch) return;
    try {
      const updated = await dataDriveClient.updateBatch(selectedBatch.id, {
        method: methodValue,
      });
      setBatches((current) =>
        current.map((batch) => (batch.id === updated.id ? updated : batch)),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const createSample = async (name: string) => {
    if (!desktop || !selectedId) return;
    setSampleBusy(true);
    try {
      await dataDriveClient.createSample(selectedId, name);
      await Promise.all([refreshSamples(), loadBatches(false)]);
    } catch (cause) {
      setError(errorMessage(cause));
      throw cause;
    } finally {
      setSampleBusy(false);
    }
  };

  const renameSample = async (sample: DataSampleRecord, name: string) => {
    if (!desktop) return;
    setSampleBusy(true);
    try {
      await dataDriveClient.renameSample(sample.id, name);
      await refreshSamples();
    } catch (cause) {
      setError(errorMessage(cause));
      throw cause;
    } finally {
      setSampleBusy(false);
    }
  };

  const deleteSample = async (sample: DataSampleRecord) => {
    if (!desktop) return;
    if (
      !window.confirm(
        langFormat("dataDrive.samples.deleteConfirm", { name: sample.name }),
      )
    ) {
      return;
    }
    setSampleBusy(true);
    try {
      await dataDriveClient.deleteSample(sample.id);
      await Promise.all([refreshSamples(), loadBatches(false)]);
    } catch (cause) {
      setError(errorMessage(cause));
      throw cause;
    } finally {
      setSampleBusy(false);
    }
  };

  const assignSampleAsset = async (
    sampleId: string,
    assetId: string,
    role: SampleAssetBindingRecord["role"],
  ) => {
    if (!desktop) return;
    setSampleBusy(true);
    try {
      await dataDriveClient.assignAsset(sampleId, assetId, role);
      await refreshSamples();
    } catch (cause) {
      setError(errorMessage(cause));
      throw cause;
    } finally {
      setSampleBusy(false);
    }
  };

  const unassignSampleAsset = async (
    sampleId: string,
    binding: SampleAssetBindingRecord,
  ) => {
    if (!desktop) return;
    setSampleBusy(true);
    try {
      await dataDriveClient.unassignAsset(
        sampleId,
        binding.assetId,
        binding.role,
      );
      await refreshSamples();
    } catch (cause) {
      setError(errorMessage(cause));
      throw cause;
    } finally {
      setSampleBusy(false);
    }
  };

  const applySampleSuggestions = async (suggestions: SampleSuggestion[]) => {
    if (!desktop || !selectedId || !suggestions.length) return;
    setSampleBusy(true);
    try {
      for (const suggestion of suggestions) {
        const existing = samples.find(
          (sample) =>
            sample.name.trim().toLocaleLowerCase() ===
            suggestion.name.trim().toLocaleLowerCase(),
        );
        const sample =
          existing ??
          (await dataDriveClient.createSample(selectedId, suggestion.name));
        for (const binding of suggestion.bindings) {
          await dataDriveClient.assignAsset(
            sample.id,
            binding.assetId,
            binding.role,
          );
        }
      }
      await Promise.all([refreshSamples(), loadBatches(false)]);
      window.toastr?.success?.(
        langFormat("dataDrive.samples.suggestionsApplied", {
          count: suggestions.length,
        }),
      );
    } catch (cause) {
      await refreshSamples().catch(() => undefined);
      setError(errorMessage(cause));
      throw cause;
    } finally {
      setSampleBusy(false);
    }
  };

  const changeRecycleState = async (restore: boolean) => {
    if (!desktop || !actionIds.length) return;
    setLoading(true);
    try {
      if (restore) await dataDriveClient.restoreBatches(actionIds);
      else await dataDriveClient.deleteBatches(actionIds);
      setSelectedIds([]);
      await loadBatches(false);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  };

  const purge = async () => {
    if (!desktop || !actionIds.length) return;
    if (!window.confirm(langFormat("dataDrive.purge.confirm"))) return;
    setLoading(true);
    try {
      await dataDriveClient.purgeBatches(actionIds);
      setSelectedIds([]);
      await Promise.all([loadBatches(false), refreshReferenceData()]);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  };

  const createTag = async (name: string): Promise<DataTag | null> => {
    try {
      const created = await dataDriveClient.createTag(name);
      setTags((current) => [...current, created]);
      return created;
    } catch (cause) {
      setError(errorMessage(cause));
      return null;
    }
  };

  const saveTags = async (tagIds: string[]) => {
    if (!desktop || !actionIds.length) return;
    setSavingTags(true);
    try {
      await dataDriveClient.setBatchTags(actionIds, tagIds);
      setTagOpen(false);
      await loadBatches(false);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSavingTags(false);
    }
  };

  const verifyAsset = async (id: string) => {
    if (!desktop) return;
    setVerifyingId(id);
    try {
      await dataDriveClient.verifyAsset(id);
      window.toastr?.success?.(langFormat("dataDrive.verifyObject.success"));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setVerifyingId(null);
    }
  };

  const exportFullBackup = async () => {
    if (restoring || packageOperation) return;
    const chosen = await open({ directory: true, multiple: false });
    if (!chosen || Array.isArray(chosen)) return;
    setBackingUp(true);
    setBackupProgress(null);
    setError(null);
    try {
      const estimate = await dataDriveClient.estimateFullBackup(chosen);
      const available = estimate.availableBytes;
      if (available !== null && available < estimate.estimatedBytes) {
        throw new Error(
          langFormat("dataDrive.backup.insufficient", {
            available: formatBytes(available),
            required: formatBytes(estimate.estimatedBytes),
          }),
        );
      }
      if (
        !window.confirm(
          langFormat("dataDrive.backup.confirm", {
            available:
              available === null
                ? langFormat("dataDrive.backup.unknownSpace")
                : formatBytes(available),
            files: estimate.objectCount,
            required: formatBytes(estimate.estimatedBytes),
          }),
        )
      ) {
        return;
      }
      const report = await dataDriveClient.exportFullBackup(chosen);
      window.toastr?.success?.(
        langFormat("dataDrive.backup.success", { path: report.path }),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBackingUp(false);
      setBackupProgress(null);
    }
  };

  const restoreFullBackup = async () => {
    if (backingUp || restoring || packageOperation || importing) return;
    const chosen = await open({ directory: true, multiple: false });
    if (!chosen || Array.isArray(chosen)) return;
    if (!window.confirm(langFormat("dataDrive.backup.restoreConfirm"))) return;
    setRestoring(true);
    setRestoreProgress(null);
    setError(null);
    try {
      const report = await dataDriveClient.restoreFullBackup(chosen);
      setRecycleBin(false);
      setSmartView("all");
      setFolderScope("all");
      setMethod("all");
      setQuery("");
      setTag("");
      setSort("recent");
      setSelectedIds([]);
      setSelectedId(null);
      history.push("/data/sequencing");
      await Promise.all([loadBatches(false), refreshReferenceData()]);
      window.toastr?.success?.(
        langFormat("dataDrive.backup.restoreSuccess", {
          path: report.recoveryPath,
        }),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setRestoring(false);
      setRestoreProgress(null);
    }
  };

  const exportBatchPackage = async () => {
    if (
      !desktop ||
      !actionIds.length ||
      recycleBin ||
      packageOperation ||
      backingUp ||
      restoring
    )
      return;
    const chosen = await open({ directory: true, multiple: false });
    if (!chosen || Array.isArray(chosen)) return;
    if (
      !window.confirm(
        langFormat("dataDrive.package.exportConfirm", {
          count: actionIds.length,
        }),
      )
    ) {
      return;
    }
    setPackageOperation("export");
    setPackageProgress(null);
    setError(null);
    try {
      const report = await dataDriveClient.exportBatchPackage(
        actionIds,
        chosen,
      );
      window.toastr?.success?.(
        langFormat("dataDrive.package.exportSuccess", {
          batches: report.batchCount,
          path: report.path,
          tasks: report.taskCount,
        }),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPackageOperation(null);
      setPackageProgress(null);
    }
  };

  const importBatchPackage = async () => {
    if (packageOperation || backingUp || restoring || importing) return;
    const chosen = await open({ directory: true, multiple: false });
    if (!chosen || Array.isArray(chosen)) return;
    setPackageOperation("import");
    setPackageProgress(null);
    setError(null);
    try {
      const report = await dataDriveClient.importBatchPackage(chosen);
      setRecycleBin(false);
      setSmartView("all");
      setFolderScope("all");
      setMethod("all");
      setQuery("");
      setTag("");
      setSort("recent");
      setSelectedIds([]);
      setSelectedId(report.batchIds[0] ?? null);
      history.push("/data/sequencing");
      await Promise.all([loadBatches(false), refreshReferenceData()]);
      window.toastr?.success?.(
        langFormat("dataDrive.package.importSuccess", {
          batches: report.batchCount,
          reused: report.reusedObjects,
          tasks: report.taskCount,
        }),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPackageOperation(null);
      setPackageProgress(null);
    }
  };

  return (
    <div className="ibf-shell">
      <SideRail
        active={
          !recycleBin && smartView === "attachments"
            ? "attachments"
            : "sequencing"
        }
        history={history}
      >
        <DataDriveNavigator
          desktop={desktop}
          folderScope={folderScope}
          folders={folders}
          recycleBin={recycleBin}
          smartView={smartView}
          onCreateFolder={createFolder}
          onDeleteFolder={deleteFolder}
          onFolderScopeChange={(scope) => {
            setFolderScope(scope);
            setRecycleBin(false);
          }}
          onRecycleBinChange={(value) => {
            setRecycleBin(value);
            setSelectedIds([]);
          }}
          onRenameFolder={renameFolder}
          onSmartViewChange={(view) => {
            setSmartView(view);
            setRecycleBin(false);
            setSelectedIds([]);
            history.push(
              view === "all"
                ? "/data/sequencing"
                : `/data/sequencing?view=${encodeURIComponent(view)}`,
            );
          }}
        />
      </SideRail>
      <main className="ibf-shell__main ibf-data-drive">
        <DataDriveHeader
          activeImportSession={activeImportSession}
          backingUp={backingUp}
          backupProgress={backupProgress}
          batchCount={batches.length}
          desktop={desktop}
          error={error}
          health={health}
          importing={importing}
          importProgress={importProgress}
          packageBusy={packageOperation === "import"}
          packageLocked={packageOperation !== null || backingUp || restoring}
          packageProgress={packageProgress}
          restoring={restoring}
          restoreProgress={restoreProgress}
          stats={stats}
          onBackup={() => void exportFullBackup()}
          onCancelImport={() => void cancelImport()}
          onImport={() => setImportOpen(true)}
          onImportPackage={() => void importBatchPackage()}
          onRestore={() => void restoreFullBackup()}
          onSessionImport={() => history.push("/data/sequencing/import")}
        />

        <DataDriveToolbar
          // Show the bulk-action bar only for real checkbox selection — not the
          // always-present detail row — so the toolbar isn't permanently loud.
          actionCount={selectedIds.length}
          method={method}
          packageBusy={packageOperation === "export"}
          packageLocked={packageOperation !== null || backingUp || restoring}
          packageProgress={packageProgress}
          query={query}
          recycleBin={recycleBin}
          sort={sort}
          tag={tag}
          tags={tags}
          folders={folders}
          onClearSelection={() => setSelectedIds([])}
          onDeleteOrRestore={() => void changeRecycleState(recycleBin)}
          onEditTags={() => setTagOpen(true)}
          onExport={() => void exportBatchPackage()}
          onMethodChange={setMethod}
          onMove={(folderId) => void moveBatches(folderId)}
          onPurge={() => void purge()}
          onQueryChange={setQuery}
          onSortChange={setSort}
          onTagChange={setTag}
        />

        <div className="ibf-data-drive__workspace">
          {loading && !batches.length ? (
            <div
              className="ibf-data-drive__skeleton"
              aria-busy="true"
              aria-live="polite"
            >
              {Array.from({ length: 7 }).map((_, index) => (
                <div className="ibf-data-drive__skeleton-row" key={`skel-${index}`}>
                  <span className="ibf-skel ibf-skel--icon" />
                  <span className="ibf-skel ibf-skel--name" />
                  <span className="ibf-skel ibf-skel--method" />
                  <span className="ibf-skel ibf-skel--contents" />
                  <span className="ibf-skel ibf-skel--size" />
                  <span className="ibf-skel ibf-skel--updated" />
                </div>
              ))}
            </div>
          ) : !batches.length ? (
            // One focused empty state instead of an empty table beside an empty
            // detail panel — the browser preview and a genuinely empty drive
            // both land here.
            <div className="ibf-data-drive__empty">
              <Icon icon="folder-open" size={30} />
              <h2>{langFormat("dataDrive.empty.title")}</h2>
              <p>{langFormat("dataDrive.empty.description")}</p>
              <Button
                icon="import"
                intent="primary"
                disabled={!desktop}
                onClick={() => setImportOpen(true)}
              >
                {langFormat("dataDrive.import.action")}
              </Button>
            </div>
          ) : (
            <>
              <BatchTable
                batches={batches}
                hasMore={hasMore}
                loading={loading}
                selectedId={selectedId}
                selectedIds={selectedIds}
                onLoadMore={() => void loadBatches(true)}
                onSelect={setSelectedId}
                onSelectionChange={setSelectedIds}
              />
              <BatchDetail
            assets={
              smartView === "attachments"
                ? assets.filter((asset) => asset.kind === "attachment")
                : assets
            }
            batch={selectedBatch}
            desktop={desktop}
            loading={loadingAssets}
            recycleBin={recycleBin}
            sampleBusy={sampleBusy}
            samples={samples}
            verifyingId={verifyingId}
            onAddFiles={() => void addFiles()}
            onAnalyze={() =>
              selectedId
                ? history.push(
                    `/tasks/new/sequencing?batchId=${encodeURIComponent(selectedId)}`,
                  )
                : undefined
            }
            onMethodChange={(value) => void changeBatchMethod(value)}
            onApplySampleSuggestions={applySampleSuggestions}
            onAssignSampleAsset={assignSampleAsset}
            onCreateSample={createSample}
            onDeleteSample={deleteSample}
            onOpenTask={() =>
              selectedBatch?.latestTaskId
                ? history.push(
                    `/tasks?taskId=${encodeURIComponent(selectedBatch.latestTaskId)}`,
                  )
                : undefined
            }
            onRename={renameBatch}
            onRenameSample={renameSample}
            onEditTags={() => setTagOpen(true)}
            onUnassignSampleAsset={unassignSampleAsset}
            onVerify={(id) => void verifyAsset(id)}
              />
            </>
          )}
        </div>
      </main>

      <ImportBatchDialog
        folders={folders}
        importing={importing}
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onCancelImport={() => void cancelImport()}
        onImport={(input) => void importNewBatch(input)}
      />
      <BatchTagDialog
        currentNames={actionTagNames}
        isOpen={tagOpen}
        saving={savingTags}
        tags={tags}
        onClose={() => setTagOpen(false)}
        onCreate={createTag}
        onSave={(ids) => void saveTags(ids)}
      />
    </div>
  );
};

export default DataDrive;
