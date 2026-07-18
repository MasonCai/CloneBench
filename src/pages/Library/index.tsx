import "./style.css";

import {
  Button,
  Dialog,
  type DialogProps,
  type IconName,
  InputGroup,
  Menu,
  MenuItem,
  Popover,
  Position,
  Spinner,
} from "@blueprintjs/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import SideRail from "@/components/SideRail";
import { toolsRouteForEditor } from "@/features/tools/editorToolIntegration.js";
import { langFormat } from "@/lang";
import {
  type BackupSummary,
  type FolderRecord,
  isTauri,
  type LatestVerificationStatus,
  libraryClient,
  type SearchScope,
  type SequenceSummary,
} from "@/services/tauri/libraryClient";

import BatchImportDialog from "./BatchImportDialog";
import { DEMO_FOLDERS, filterDemoRecords } from "./demoLibrary";
import { PlasmidGlyph } from "./PlasmidGlyph";

type LibraryProps = { history: { push: (path: string) => void } };
type FolderDialogState =
  | { mode: "create" }
  | { mode: "rename"; folder: FolderRecord }
  | null;
type LibraryAction = "backup" | "export" | null;
type WorkbenchTask = {
  id: string;
  icon: IconName;
  titleKey: string;
  detailKey: string;
  primary?: boolean;
  disabled?: boolean;
  loading?: boolean;
  onClick: () => void;
};

const ALL_FOLDERS = "__all__";
const ROOT_FOLDER = "__root__";
const TRASH_FOLDER = "__trash__";
const DialogWithChildren = Dialog as unknown as (
  props: DialogProps & { children?: ReactNode },
) => JSX.Element;

const errText = (e: unknown): string =>
  typeof e === "object" && e !== null && "message" in e
    ? String((e as { message: unknown }).message)
    : String(e);

const formatDate = (value: string) =>
  Number.isNaN(Date.parse(value)) ? value : new Date(value).toLocaleString();

const formatCompactNumber = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);

const VerificationStatusLine = ({
  status,
}: {
  status?: LatestVerificationStatus;
}) => {
  if (!status?.recordId || !status.verdict) return null;
  const verdict = status.verdict.toLowerCase();
  const verdictKey =
    verdict === "pass"
      ? "library.verification.pass"
      : verdict === "fail"
        ? "library.verification.fail"
        : verdict === "blocked"
          ? "library.verification.blocked"
          : "library.verification.warn";
  return (
    <span
      className={`ibf-library__verification is-${verdict}${status.stale ? " is-stale" : ""}`}
    >
      <strong>
        {status.stale
          ? langFormat("library.verification.stale")
          : langFormat(verdictKey)}
      </strong>
      <span>
        {langFormat("library.verification.summary", {
          coverage: Math.round((status.coverage ?? 0) * 100),
          variants: status.variantCount ?? 0,
          warnings: status.warningCount ?? 0,
        })}
      </span>
    </span>
  );
};

type SortMode = "recent" | "name" | "length";

const editorPath = (id: string, query?: string) =>
  `/editor/${encodeURIComponent(id)}${query ? `?${query}` : ""}`;

const sortRecords = (
  recs: SequenceSummary[],
  mode: SortMode,
): SequenceSummary[] => {
  const sorted = [...recs];
  if (mode === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
  else if (mode === "length") sorted.sort((a, b) => b.length - a.length);
  // "recent": newest first (updatedAt is an ISO string, so lexical == chrono).
  else sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return sorted;
};

const Library = (props: LibraryProps) => {
  const desktopRuntime = isTauri();
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("recent");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [selectedFolderId, setSelectedFolderId] = useState(ALL_FOLDERS);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [records, setRecords] = useState<SequenceSummary[]>([]);
  const [backups, setBackups] = useState<BackupSummary[]>([]);
  const [verificationStatuses, setVerificationStatuses] = useState<
    Map<string, LatestVerificationStatus>
  >(new Map());
  const [loading, setLoading] = useState(desktopRuntime);
  const [error, setError] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState<FolderDialogState>(null);
  const [folderDraft, setFolderDraft] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);
  const [libraryActionBusy, setLibraryActionBusy] =
    useState<LibraryAction>(null);
  const [backupDialogOpen, setBackupDialogOpen] = useState(false);
  const [restoringName, setRestoringName] = useState<string | null>(null);
  const [batchImportOpen, setBatchImportOpen] = useState(false);
  const [batchImportFiles, setBatchImportFiles] = useState<File[]>([]);
  const [batchExistingNames, setBatchExistingNames] = useState<string[]>([]);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const batchImportGenerationRef = useRef(0);
  const inTrash = selectedFolderId === TRASH_FOLDER;
  const open = (id: string) => props.history.push(editorPath(id));
  const openTool = (id: string, tool: string) =>
    props.history.push(editorPath(id, `tool=${encodeURIComponent(tool)}`));

  const load = useCallback(async () => {
    if (!desktopRuntime) {
      // Browser preview: no native library, so show a labelled sample collection
      // (DEMO_*) — lets the collection view be demoed without the desktop runtime.
      setLoading(false);
      setBackups([]);
      setVerificationStatuses(new Map());
      setFolders(DEMO_FOLDERS);
      setRecords(
        sortRecords(
          filterDemoRecords(
            selectedFolderId,
            query,
            ROOT_FOLDER,
            ALL_FOLDERS,
            TRASH_FOLDER,
          ),
          sortMode,
        ),
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [nextFolders, nextBackups] = await Promise.all([
        libraryClient.listFolders(),
        libraryClient.listBackups(),
      ]);
      setFolders(nextFolders);
      setBackups(nextBackups);

      if (selectedFolderId === TRASH_FOLDER) {
        setRecords(await libraryClient.listDeleted(500));
        setVerificationStatuses(new Map());
        return;
      }

      const trimmed = query.trim();
      const folderExists = nextFolders.some(
        (folder) => folder.id === selectedFolderId,
      );
      const effectiveFolderId =
        selectedFolderId === ALL_FOLDERS ||
        selectedFolderId === ROOT_FOLDER ||
        folderExists
          ? selectedFolderId
          : ALL_FOLDERS;
      const scope: SearchScope =
        effectiveFolderId === ROOT_FOLDER
          ? { rootOnly: true }
          : effectiveFolderId === ALL_FOLDERS
            ? {}
            : { folderId: effectiveFolderId };
      const nextRecords = trimmed
        ? await libraryClient.search(trimmed, 500, scope)
        : await libraryClient.list({
            limit: 500,
            sort: "recent",
            ...scope,
          });

      if (effectiveFolderId !== selectedFolderId) {
        setSelectedFolderId(effectiveFolderId);
      }
      const sortedRecords = sortRecords(nextRecords, sortMode);
      setRecords(sortedRecords);
      try {
        const statuses = await libraryClient.listLatestVerificationStatuses(
          sortedRecords.map((record) => record.id),
        );
        setVerificationStatuses(
          new Map(statuses.map((status) => [status.sequenceId, status])),
        );
      } catch {
        // Status projection is additive: an older native shell must not prevent
        // the local library itself from loading.
        setVerificationStatuses(new Map());
      }
    } catch (e) {
      setError(`${langFormat("library.error.load")}: ${errText(e)}`);
    } finally {
      setLoading(false);
    }
  }, [desktopRuntime, query, selectedFolderId, sortMode]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadAllSequenceNames = async () => {
    const names: string[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const page = await libraryClient.list({
        limit: pageSize,
        offset,
        sort: "name",
      });
      names.push(...page.map((record) => record.name));
      if (page.length < pageSize) break;
    }
    return names;
  };

  const beginBatchImport = async (files: File[]) => {
    if (!desktopRuntime || files.length === 0) return;
    const generation = ++batchImportGenerationRef.current;
    let existingNames = records.map((record) => record.name);
    try {
      existingNames = await loadAllSequenceNames();
    } catch {
      // The preflight can still proceed with the visible collection as a
      // duplicate-name fallback if an older native shell cannot page the list.
    }
    if (generation !== batchImportGenerationRef.current) return;
    setBatchImportFiles(files);
    setBatchExistingNames(existingNames);
    setBatchImportOpen(true);
  };

  const chooseImportFiles = () => {
    if (desktopRuntime) importInputRef.current?.click();
    else open("import");
  };

  const acceptsFileDrop = (event: DragEvent<HTMLElement>) =>
    desktopRuntime && Array.from(event.dataTransfer.types).includes("Files");

  const enterFileDrop = (event: DragEvent<HTMLElement>) => {
    if (!acceptsFileDrop(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDraggingFiles(true);
  };

  const overFileDrop = (event: DragEvent<HTMLElement>) => {
    if (!acceptsFileDrop(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const leaveFileDrop = (event: DragEvent<HTMLElement>) => {
    if (!desktopRuntime || dragDepthRef.current === 0) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDraggingFiles(false);
  };

  const dropImportFiles = (event: DragEvent<HTMLElement>) => {
    if (!acceptsFileDrop(event)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setDraggingFiles(false);
    void beginBatchImport(Array.from(event.dataTransfer.files));
  };

  const duplicatingRef = useRef(false);
  const duplicate = async (record: SequenceSummary) => {
    // Re-entry guard: a fast double-click would otherwise create two copies
    // before the first navigates away.
    if (duplicatingRef.current) return;
    duplicatingRef.current = true;
    try {
      const created = await libraryClient.duplicate(record.id);
      open(created.id);
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("library.error.duplicate")}: ${errText(e)}`,
      );
    } finally {
      duplicatingRef.current = false;
    }
  };

  const remove = async (record: SequenceSummary) => {
    if (!window.confirm(langFormat("library.delete.confirm"))) return;
    try {
      await libraryClient.remove(record.id, false);
      await load();
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("library.error.delete")}: ${errText(e)}`,
      );
    }
  };

  const openCreateFolderDialog = () => {
    setFolderDraft("");
    setFolderDialog({ mode: "create" });
  };

  const openRenameFolderDialog = (folder: FolderRecord) => {
    setFolderDraft(folder.name);
    setFolderDialog({ mode: "rename", folder });
  };

  const closeFolderDialog = () => {
    if (!folderBusy) {
      setFolderDialog(null);
      setFolderDraft("");
    }
  };

  const submitFolderDialog = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!folderDialog) return;
    const trimmed = folderDraft.trim();
    if (!trimmed) {
      window.toastr?.warning?.(langFormat("library.folder.nameRequired"));
      return;
    }

    setFolderBusy(true);
    try {
      if (folderDialog.mode === "create") {
        const created = await libraryClient.createFolder(trimmed);
        setSelectedFolderId(created.id);
        window.toastr?.success?.(langFormat("library.folder.created"));
      } else if (trimmed !== folderDialog.folder.name) {
        await libraryClient.renameFolder(folderDialog.folder.id, trimmed);
        window.toastr?.success?.(langFormat("library.folder.renamed"));
        await load();
      }
      setFolderDialog(null);
      setFolderDraft("");
    } catch (e) {
      const key =
        folderDialog.mode === "create"
          ? "library.error.folderCreate"
          : "library.error.folderRename";
      window.toastr?.error?.(`${langFormat(key)}: ${errText(e)}`);
    } finally {
      setFolderBusy(false);
    }
  };

  const deleteFolder = async (folder: FolderRecord) => {
    if (
      !window.confirm(
        langFormat("library.folder.delete.confirm", { name: folder.name }),
      )
    ) {
      return;
    }

    try {
      await libraryClient.deleteFolder(folder.id);
      if (selectedFolderId === folder.id) {
        setSelectedFolderId(ROOT_FOLDER);
      } else {
        await load();
      }
      window.toastr?.success?.(langFormat("library.folder.deleted"));
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("library.error.folderDelete")}: ${errText(e)}`,
      );
    }
  };

  const moveRecord = async (
    record: SequenceSummary,
    targetFolderId: string,
  ) => {
    const folderId = targetFolderId === ROOT_FOLDER ? null : targetFolderId;
    if (folderId === record.folderId) return;

    try {
      await libraryClient.move(record.id, folderId);
      await load();
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("library.error.move")}: ${errText(e)}`,
      );
    }
  };

  const restoreRecord = async (record: SequenceSummary) => {
    try {
      await libraryClient.restore(record.id);
      await load();
      window.toastr?.success?.(langFormat("library.restore.done"));
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("library.error.restore")}: ${errText(e)}`,
      );
    }
  };

  const purgeRecord = async (record: SequenceSummary) => {
    if (!window.confirm(langFormat("library.deleteForever.confirm"))) return;
    try {
      await libraryClient.remove(record.id, true);
      await load();
      window.toastr?.success?.(langFormat("library.deleteForever.done"));
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("library.error.delete")}: ${errText(e)}`,
      );
    }
  };

  const createBackup = async () => {
    if (!desktopRuntime) return;
    setLibraryActionBusy("backup");
    try {
      const path = await libraryClient.createBackup();
      setBackups(await libraryClient.listBackups());
      window.toastr?.success?.(langFormat("library.backup.created", { path }));
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("library.error.backup")}: ${errText(e)}`,
      );
    } finally {
      setLibraryActionBusy(null);
    }
  };

  const restoreBackup = async (backup: BackupSummary) => {
    if (!desktopRuntime || backup.integrity !== "ok") return;
    if (!window.confirm(langFormat("library.backup.restore.confirm"))) return;

    setRestoringName(backup.fileName);
    try {
      const snapshot = await libraryClient.restoreBackup(backup.fileName);
      setBackupDialogOpen(false);
      setSelectedFolderId(ALL_FOLDERS);
      setQuery("");
      await load();
      window.toastr?.success?.(
        langFormat("library.backup.restore.done", { path: snapshot }),
      );
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("library.error.restoreBackup")}: ${errText(e)}`,
      );
    } finally {
      setRestoringName(null);
    }
  };

  const exportLibrary = async () => {
    // Guard up front (not after the dialog) so the button is disabled the
    // instant the picker opens and a second click is a no-op.
    if (!desktopRuntime || libraryActionBusy !== null) return;
    setLibraryActionBusy("export");
    try {
      const targetPath = await openDialog({
        directory: true,
        multiple: false,
        title: langFormat("library.export.dialogTitle"),
      });
      if (!targetPath) return;
      const exportedPath = await libraryClient.exportAll(targetPath);
      window.toastr?.success?.(
        langFormat("library.export.created", { path: exportedPath }),
      );
    } catch (e) {
      window.toastr?.error?.(
        `${langFormat("library.error.export")}: ${errText(e)}`,
      );
    } finally {
      setLibraryActionBusy(null);
    }
  };

  const hasSearchQuery = Boolean(query.trim());
  const emptyTitle = inTrash
    ? langFormat("library.trash.empty.title")
    : hasSearchQuery
      ? langFormat("library.emptySearch.title")
      : langFormat("library.empty.title");
  const selectedFolderLabel = useMemo(() => {
    if (selectedFolderId === ALL_FOLDERS) {
      return langFormat("library.folder.all");
    }
    if (selectedFolderId === ROOT_FOLDER) {
      return langFormat("library.folder.root");
    }
    if (selectedFolderId === TRASH_FOLDER) {
      return langFormat("library.folder.trash");
    }
    return (
      folders.find((folder) => folder.id === selectedFolderId)?.name ??
      langFormat("library.folder.unknown")
    );
  }, [folders, selectedFolderId]);
  const libraryStats = useMemo(() => {
    const circular = records.filter((record) => record.circular).length;
    return {
      total: records.length,
      circular,
      linear: records.length - circular,
    };
  }, [records]);
  const folderNames = useMemo(
    () => new Map(folders.map((folder) => [folder.id, folder.name])),
    [folders],
  );
  const recentRecord = useMemo(() => {
    if (records.length === 0) return null;
    return [...records].sort((a, b) =>
      (b.lastOpenedAt ?? b.updatedAt).localeCompare(
        a.lastOpenedAt ?? a.updatedAt,
      ),
    )[0];
  }, [records]);
  const recentRecords = useMemo(
    () =>
      [...records]
        .sort((a, b) =>
          (b.lastOpenedAt ?? b.updatedAt).localeCompare(
            a.lastOpenedAt ?? a.updatedAt,
          ),
        )
        .slice(0, 4),
    [records],
  );
  const focusRecordId = recentRecord?.id ?? "example";

  const maintenanceItems = (
    <>
      <MenuItem
        icon="archive"
        text={langFormat("library.action.backup")}
        disabled={!desktopRuntime || libraryActionBusy !== null}
        onClick={() => void createBackup()}
      />
      <MenuItem
        icon="export"
        text={langFormat("library.action.export")}
        disabled={!desktopRuntime || libraryActionBusy !== null}
        onClick={() => void exportLibrary()}
      />
      <MenuItem
        icon="history"
        text={langFormat("library.action.restore")}
        disabled={
          !desktopRuntime || libraryActionBusy !== null || backups.length === 0
        }
        onClick={() => setBackupDialogOpen(true)}
      />
    </>
  );
  // "New construct" lives once, in the persistent rail Quick Actions (visible on
  // every page and while scrolling the grid). The library hero keeps only the
  // actions the rail does not cover: batch import into the library, and running
  // tools scoped to the focused map. Keeping them non-primary leaves a single
  // primary per view (the rail's New construct).
  const workbenchTasks: WorkbenchTask[] = [
    {
      id: "import",
      icon: "import",
      titleKey: "library.workbench.import",
      detailKey: "library.workbench.importDetail",
      onClick: chooseImportFiles,
    },
    {
      id: "tools",
      icon: "applications",
      titleKey: "library.workbench.tools",
      detailKey: "library.workbench.toolsDetail",
      onClick: () => props.history.push(toolsRouteForEditor(focusRecordId)),
    },
  ];

  return (
    <div className="ibf-shell">
      <SideRail
        active="library"
        history={props.history}
        menuItems={maintenanceItems}
      >
        <div className="ibf-library__section-title">
          <span>{langFormat("library.folders")}</span>
          <Button
            minimal
            small
            icon="plus"
            disabled={!desktopRuntime}
            onClick={openCreateFolderDialog}
            title={langFormat("library.folder.create")}
          />
        </div>
        <button
          type="button"
          className={`ibf-library__folder-button ${
            selectedFolderId === ALL_FOLDERS ? "is-active" : ""
          }`}
          onClick={() => setSelectedFolderId(ALL_FOLDERS)}
        >
          {langFormat("library.folder.all")}
        </button>
        <button
          type="button"
          className={`ibf-library__folder-button ${
            selectedFolderId === ROOT_FOLDER ? "is-active" : ""
          }`}
          onClick={() => setSelectedFolderId(ROOT_FOLDER)}
        >
          {langFormat("library.folder.root")}
        </button>
        <button
          type="button"
          className={`ibf-library__folder-button ${
            selectedFolderId === TRASH_FOLDER ? "is-active" : ""
          }`}
          onClick={() => setSelectedFolderId(TRASH_FOLDER)}
        >
          {langFormat("library.folder.trash")}
        </button>
        <div className="ibf-library__folder-list">
          {folders.map((folder) => (
            <div className="ibf-library__folder-row" key={folder.id}>
              <button
                type="button"
                className={`ibf-library__folder-button ${
                  selectedFolderId === folder.id ? "is-active" : ""
                }`}
                onClick={() => setSelectedFolderId(folder.id)}
              >
                {folder.name}
              </button>
              <Button
                minimal
                small
                icon="edit"
                disabled={!desktopRuntime}
                onClick={() => openRenameFolderDialog(folder)}
                title={langFormat("library.folder.rename")}
              />
              <Button
                minimal
                small
                intent="danger"
                icon="trash"
                disabled={!desktopRuntime}
                onClick={() => void deleteFolder(folder)}
                title={langFormat("library.folder.delete")}
              />
            </div>
          ))}
        </div>
      </SideRail>

      <main
        className="ibf-shell__main ibf-library"
        onDragEnter={enterFileDrop}
        onDragOver={overFileDrop}
        onDragLeave={leaveFileDrop}
        onDrop={dropImportFiles}
      >
        <input
          ref={importInputRef}
          className="ibf-library__file-input"
          type="file"
          multiple
          accept=".gb,.gbk,.gbff,.gp,.ape,.fa,.fasta,.fna,.faa,.txt,.json,.embl,.dna"
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            void beginBatchImport(files);
          }}
        />
        {draggingFiles ? (
          <div className="ibf-library__drop-overlay" aria-live="polite">
            <span>{langFormat("library.batchImport.dropTitle")}</span>
            <small>{langFormat("library.batchImport.dropHint")}</small>
          </div>
        ) : null}
        <section
          className="ibf-library__workbench"
          aria-label={langFormat("library.workbench.title")}
        >
          <div className="ibf-library__workbench-copy">
            <h1>{langFormat("library.workbench.title")}</h1>
            <p>
              {desktopRuntime
                ? langFormat("library.workbench.subtitle.local")
                : langFormat("library.workbench.subtitle.preview")}
            </p>
          </div>
          <div className="ibf-library__tasks" role="list">
            {workbenchTasks.map((task) => (
              <Button
                className="ibf-library__task"
                key={task.id}
                alignText="left"
                icon={task.icon}
                intent={task.primary ? "primary" : "none"}
                loading={task.loading}
                disabled={task.disabled}
                onClick={task.onClick}
              >
                <span className="ibf-library__task-copy">
                  <strong>{langFormat(task.titleKey)}</strong>
                  <span>{langFormat(task.detailKey)}</span>
                </span>
              </Button>
            ))}
          </div>
        </section>
        {recentRecords.length > 0 && !inTrash ? (
          <section
            className="ibf-library__recent"
            aria-label={langFormat("library.recent.title")}
          >
            <div className="ibf-library__recent-head">
              <div>
                <h2>{langFormat("library.recent.title")}</h2>
                <p>{langFormat("library.recent.subtitle")}</p>
              </div>
              <Button
                small
                minimal
                icon="wrench"
                onClick={() => props.history.push("/tools?workflow=analyze")}
              >
                {langFormat("library.recent.tools")}
              </Button>
            </div>
            <div className="ibf-library__recent-list">
              {recentRecords.map((record) => (
                <button
                  type="button"
                  className="ibf-library__recent-card"
                  key={record.id}
                  onClick={() => open(record.id)}
                >
                  <span className="ibf-library__recent-name">
                    {record.name}
                  </span>
                  <span className="ibf-library__recent-meta">
                    {record.circular
                      ? langFormat("library.topo.circular")
                      : langFormat("library.topo.linear")}
                    {" · "}
                    {langFormat("library.lengthBp", {
                      count: formatCompactNumber(record.length),
                    })}
                  </span>
                  <span className="ibf-library__recent-context">
                    {record.folderId
                      ? (folderNames.get(record.folderId) ??
                        langFormat("library.folder.unknown"))
                      : langFormat("library.folder.root")}
                    {" · "}
                    {record.lastOpenedAt
                      ? langFormat("library.lastOpenedAt", {
                          date: formatDate(record.lastOpenedAt),
                        })
                      : langFormat("library.updatedAt", {
                          date: formatDate(record.updatedAt),
                        })}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}
        <div className="ibf-library__toolbar">
          <div className="ibf-library__toolbar-title">
            <strong>{selectedFolderLabel}</strong>
            <span>
              {langFormat("home.library.counts", {
                total: formatCompactNumber(libraryStats.total),
                circular: formatCompactNumber(libraryStats.circular),
                linear: formatCompactNumber(libraryStats.linear),
              })}
              {!desktopRuntime
                ? ` · ${langFormat("library.preview.sample")}`
                : ""}
            </span>
          </div>
          <InputGroup
            fill
            leftIcon="search"
            disabled={inTrash}
            value={query}
            placeholder={
              inTrash
                ? langFormat("library.trash.searchDisabled")
                : langFormat(
                    desktopRuntime
                      ? "library.search.placeholder"
                      : "library.search.previewPlaceholder",
                  )
            }
            rightElement={
              hasSearchQuery && !inTrash ? (
                <Button
                  minimal
                  icon="cross"
                  aria-label={langFormat("library.search.clear")}
                  title={langFormat("library.search.clear")}
                  onClick={() => setQuery("")}
                />
              ) : undefined
            }
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setQuery(event.target.value)
            }
          />
          <select
            className="ibf-library__sort-select"
            value={sortMode}
            disabled={inTrash}
            onChange={(event) => setSortMode(event.target.value as SortMode)}
            aria-label={langFormat("library.sort.label")}
            title={langFormat("library.sort.label")}
          >
            <option value="recent">{langFormat("library.sort.recent")}</option>
            <option value="name">{langFormat("library.sort.name")}</option>
            <option value="length">{langFormat("library.sort.length")}</option>
          </select>
          <Button
            icon="refresh"
            disabled={loading}
            onClick={() => void load()}
            title={langFormat("library.refresh")}
          />
          <div className="ibf-library__viewtoggle">
            <Button
              minimal
              icon="grid-view"
              active={viewMode === "grid"}
              onClick={() => setViewMode("grid")}
              title={langFormat("library.view.grid")}
              aria-label={langFormat("library.view.grid")}
            />
            <Button
              minimal
              icon="list"
              active={viewMode === "list"}
              onClick={() => setViewMode("list")}
              title={langFormat("library.view.list")}
              aria-label={langFormat("library.view.list")}
            />
          </div>
        </div>

        {error && <div className="ibf-library__error">{error}</div>}

        {loading ? (
          <div className="ibf-library__loading">
            <Spinner size={24} />
          </div>
        ) : records.length > 0 ? (
          <div
            className={`ibf-library__grid ibf-library__grid--${viewMode}`}
            role="list"
          >
            {records.map((record) => (
              <div
                className="ibf-library__card"
                role="listitem"
                key={record.id}
              >
                <button
                  type="button"
                  className="ibf-library__card-body"
                  disabled={inTrash}
                  onClick={() => {
                    if (!inTrash) open(record.id);
                  }}
                >
                  <span className="ibf-library__thumb">
                    <PlasmidGlyph
                      circular={record.circular}
                      length={record.length}
                    />
                  </span>
                  <span className="ibf-library__card-top">
                    <span
                      className={`ibf-library__topo ibf-library__topo--${record.circular ? "circular" : "linear"}`}
                    >
                      {record.circular
                        ? langFormat("library.topo.circular")
                        : langFormat("library.topo.linear")}
                    </span>
                    {record.formatOrigin ? (
                      <span className="ibf-library__fmt">
                        {record.formatOrigin.toUpperCase()}
                      </span>
                    ) : null}
                  </span>
                  <span className="ibf-library__card-name">{record.name}</span>
                  <span className="ibf-library__card-len">
                    {langFormat("library.lengthBp", {
                      count: formatCompactNumber(record.length),
                    })}
                  </span>
                  <span className="ibf-library__card-context">
                    <span>
                      {record.folderId
                        ? (folderNames.get(record.folderId) ??
                          langFormat("library.folder.unknown"))
                        : langFormat("library.folder.root")}
                    </span>
                    <span>
                      {record.lastOpenedAt
                        ? langFormat("library.lastOpenedAt", {
                            date: formatDate(record.lastOpenedAt),
                          })
                        : langFormat("library.notOpened")}
                    </span>
                  </span>
                  <VerificationStatusLine
                    status={verificationStatuses.get(record.id)}
                  />
                  {record.tags.length > 0 ? (
                    <span className="ibf-library__card-tags">
                      {record.tags.slice(0, 3).map((tag) => (
                        <span className="ibf-library__tag" key={tag}>
                          {tag}
                        </span>
                      ))}
                      {record.tags.length > 3 ? (
                        <span className="ibf-library__tag ibf-library__tag--more">
                          +{record.tags.length - 3}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                  <span className="ibf-library__card-date">
                    {langFormat("library.updatedAt", {
                      date: formatDate(record.updatedAt),
                    })}
                  </span>
                </button>
                <div className="ibf-library__card-actions">
                  {inTrash ? (
                    <>
                      <Button
                        minimal
                        small
                        icon="undo"
                        disabled={!desktopRuntime}
                        onClick={() => void restoreRecord(record)}
                        title={langFormat("library.restore")}
                      />
                      <Button
                        minimal
                        small
                        intent="danger"
                        icon="delete"
                        disabled={!desktopRuntime}
                        onClick={() => void purgeRecord(record)}
                        title={langFormat("library.deleteForever")}
                      />
                    </>
                  ) : (
                    <>
                      <select
                        className="ibf-library__move-select"
                        disabled={!desktopRuntime}
                        value={record.folderId ?? ROOT_FOLDER}
                        onChange={(event) =>
                          void moveRecord(record, event.target.value)
                        }
                        title={langFormat("library.move")}
                        aria-label={langFormat("library.move")}
                      >
                        <option value={ROOT_FOLDER}>
                          {langFormat("library.folder.root")}
                        </option>
                        {folders.map((folder) => (
                          <option value={folder.id} key={folder.id}>
                            {folder.name}
                          </option>
                        ))}
                      </select>
                      <Button
                        minimal
                        small
                        icon="git-branch"
                        onClick={() => openTool(record.id, "clone.plan")}
                        title={langFormat("library.quick.clone")}
                        aria-label={langFormat("library.quick.clone")}
                      />
                      <Button
                        minimal
                        small
                        icon="lab-test"
                        onClick={() =>
                          openTool(record.id, "primers.design-pcr")
                        }
                        title={langFormat("library.quick.primers")}
                        aria-label={langFormat("library.quick.primers")}
                      />
                      <Popover
                        minimal
                        position={Position.BOTTOM_RIGHT}
                        content={
                          <Menu>
                            <MenuItem
                              icon="duplicate"
                              text={langFormat("library.duplicate")}
                              disabled={!desktopRuntime}
                              onClick={() => void duplicate(record)}
                            />
                            <MenuItem
                              icon="trash"
                              intent="danger"
                              text={langFormat("library.delete")}
                              disabled={!desktopRuntime}
                              onClick={() => void remove(record)}
                            />
                          </Menu>
                        }
                        target={
                          <Button
                            minimal
                            small
                            icon="more"
                            title={langFormat("library.card.more")}
                            aria-label={langFormat("library.card.more")}
                          />
                        }
                      />
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="ibf-library__empty">
            <h2>{emptyTitle}</h2>
            <p className="ibf-library__empty-subtitle">
              {inTrash
                ? langFormat("library.trash.empty.subtitle")
                : hasSearchQuery
                  ? langFormat("library.emptySearch.subtitle")
                  : langFormat("library.empty.subtitle")}
            </p>
            {hasSearchQuery && !inTrash ? (
              <div className="ibf-library__empty-actions">
                <Button
                  large
                  intent="primary"
                  icon="cross"
                  onClick={() => setQuery("")}
                >
                  {langFormat("library.search.clear")}
                </Button>
              </div>
            ) : !inTrash ? (
              <div className="ibf-library__empty-actions">
                <Button
                  large
                  intent="primary"
                  icon="plus"
                  onClick={() => open("new")}
                >
                  {langFormat("library.action.new")}
                </Button>
                <Button large icon="import" onClick={chooseImportFiles}>
                  {langFormat("library.action.import")}
                </Button>
                <Button
                  large
                  icon="document-open"
                  onClick={() => open("example")}
                >
                  {langFormat("library.action.example")}
                </Button>
              </div>
            ) : null}
            <p className="ibf-library__note">
              {desktopRuntime ? "" : langFormat("library.comingSoon")}
            </p>
          </div>
        )}
      </main>
      <BatchImportDialog
        isOpen={batchImportOpen}
        files={batchImportFiles}
        existingNames={batchExistingNames}
        folders={folders}
        defaultFolderId={
          selectedFolderId === ALL_FOLDERS ||
          selectedFolderId === ROOT_FOLDER ||
          selectedFolderId === TRASH_FOLDER
            ? null
            : selectedFolderId
        }
        onClose={() => {
          setBatchImportOpen(false);
          setBatchImportFiles([]);
        }}
        onImported={async () => {
          setBatchImportOpen(false);
          setBatchImportFiles([]);
          await load();
        }}
      />
      <DialogWithChildren
        isOpen={folderDialog !== null}
        onClose={closeFolderDialog}
        title={
          folderDialog?.mode === "rename"
            ? langFormat("library.folder.rename")
            : langFormat("library.folder.create")
        }
      >
        <form onSubmit={(event) => void submitFolderDialog(event)}>
          <div className="bp3-dialog-body">
            <InputGroup
              autoFocus
              disabled={folderBusy}
              value={folderDraft}
              placeholder={
                folderDialog?.mode === "rename"
                  ? langFormat("library.folder.renamePrompt")
                  : langFormat("library.folder.createPrompt")
              }
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setFolderDraft(event.target.value)
              }
            />
          </div>
          <div className="bp3-dialog-footer">
            <div className="bp3-dialog-footer-actions">
              <Button
                disabled={folderBusy}
                onClick={closeFolderDialog}
                type="button"
              >
                {langFormat("library.cancel")}
              </Button>
              <Button
                intent="primary"
                loading={folderBusy}
                type="submit"
                disabled={!folderDraft.trim()}
              >
                {folderDialog?.mode === "rename"
                  ? langFormat("library.folder.rename")
                  : langFormat("library.folder.create")}
              </Button>
            </div>
          </div>
        </form>
      </DialogWithChildren>
      <DialogWithChildren
        isOpen={backupDialogOpen}
        onClose={() => {
          if (!restoringName) setBackupDialogOpen(false);
        }}
        title={langFormat("library.backup.restore.title")}
      >
        <div className="bp3-dialog-body">
          <p className="ibf-library__backup-note">
            {langFormat("library.backup.restore.note")}
          </p>
          <div className="ibf-library__backup-list">
            {backups.map((backup) => (
              <div className="ibf-library__backup-row" key={backup.path}>
                <div className="ibf-library__backup-info">
                  <span className="ibf-library__backup-name">
                    {backup.fileName}
                  </span>
                  <span className="ibf-library__backup-meta">
                    {backup.modifiedAt
                      ? formatDate(backup.modifiedAt)
                      : langFormat("library.backup.unknownDate")}
                    {" · "}
                    {langFormat("library.backup.integrity", {
                      integrity: backup.integrity,
                    })}
                  </span>
                </div>
                <Button
                  small
                  intent="primary"
                  loading={restoringName === backup.fileName}
                  disabled={restoringName !== null || backup.integrity !== "ok"}
                  title={
                    backup.integrity === "ok"
                      ? langFormat("library.backup.restore.action")
                      : langFormat("library.backup.restore.unavailable")
                  }
                  onClick={() => void restoreBackup(backup)}
                >
                  {langFormat("library.backup.restore.action")}
                </Button>
              </div>
            ))}
          </div>
        </div>
        <div className="bp3-dialog-footer">
          <div className="bp3-dialog-footer-actions">
            <Button
              disabled={restoringName !== null}
              onClick={() => setBackupDialogOpen(false)}
            >
              {langFormat("library.cancel")}
            </Button>
          </div>
        </div>
      </DialogWithChildren>
    </div>
  );
};

export default Library;
