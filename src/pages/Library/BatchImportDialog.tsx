import "./BatchImportDialog.css";

import {
  Button,
  Callout,
  Dialog,
  type DialogProps,
  HTMLSelect,
  Icon,
  InputGroup,
  ProgressBar,
  RadioGroup,
  Spinner,
  Tag,
} from "@blueprintjs/core";
import {
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  DUPLICATE_NAME_STRATEGIES,
  planBatchImportNames,
  preflightSequenceFiles,
} from "@/features/library/batchSequenceImport.js";
import { langFormat } from "@/lang";
import {
  type FolderRecord,
  libraryClient,
  type SequenceRecord,
} from "@/services/tauri/libraryClient";

import BatchImportReviewTable from "./BatchImportReviewTable";
import type {
  DuplicateStrategy,
  ImportErrorMap,
  ImportPlanEntry,
  PreflightRecord,
  PreflightResult,
} from "./batchImportTypes";

export type BatchImportSource = {
  name?: string;
  content?: string | Blob;
  text?: () => Promise<string>;
};

export type BatchImportDialogProps = {
  isOpen: boolean;
  files: BatchImportSource[];
  existingNames: string[];
  folders: FolderRecord[];
  defaultFolderId?: string | null;
  onClose: () => void;
  onImported: (records: SequenceRecord[]) => void | Promise<void>;
};

type ImportProgress = { completed: number; total: number };

const runPreflight = preflightSequenceFiles as unknown as (
  sources: BatchImportSource[],
) => Promise<PreflightResult>;

const buildImportPlan = planBatchImportNames as unknown as (
  records: PreflightRecord[],
  options: { existingNames: string[]; strategy: DuplicateStrategy },
) => { entries: ImportPlanEntry[] };

const DialogWithChildren = Dialog as unknown as (
  props: DialogProps & { children?: ReactNode },
) => JSX.Element;

const ROOT_FOLDER = "__root__";

const errorText = (error: unknown): string =>
  typeof error === "object" && error !== null && "message" in error
    ? String((error as { message: unknown }).message)
    : String(error);

const parseTags = (value: string): string[] => {
  const seen = new Set<string>();
  return value
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter((tag) => {
      const key = tag.toLowerCase();
      if (!tag || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

const folderValue = (
  folderId: string | null | undefined,
  folders: FolderRecord[],
) =>
  folderId && folders.some((folder) => folder.id === folderId)
    ? folderId
    : ROOT_FOLDER;

const formatCount = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);

const BatchImportDialog = ({
  isOpen,
  files,
  existingNames,
  folders,
  defaultFolderId,
  onClose,
  onImported,
}: BatchImportDialogProps) => {
  const [preflight, setPreflight] = useState<PreflightResult | null>(null);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [preflighting, setPreflighting] = useState(false);
  const [strategy, setStrategy] = useState<DuplicateStrategy>("keep-both");
  const [targetFolderId, setTargetFolderId] = useState(
    folderValue(defaultFolderId, folders),
  );
  const [tagDraft, setTagDraft] = useState("");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<ImportProgress>({
    completed: 0,
    total: 0,
  });
  const [successfulIds, setSuccessfulIds] = useState<string[]>([]);
  const [importErrors, setImportErrors] = useState<ImportErrorMap>({});
  const importingRef = useRef(false);
  const createdRecordsRef = useRef(new Map<string, SequenceRecord>());

  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    setPreflight(null);
    setPreflightError(null);
    setPreflighting(true);
    setStrategy("keep-both");
    setTargetFolderId(folderValue(defaultFolderId, folders));
    setTagDraft("");
    setProgress({ completed: 0, total: 0 });
    setSuccessfulIds([]);
    setImportErrors({});
    importingRef.current = false;
    createdRecordsRef.current.clear();

    void runPreflight(files)
      .then((result) => {
        if (!cancelled) setPreflight(result);
      })
      .catch((error: unknown) => {
        if (!cancelled) setPreflightError(errorText(error));
      })
      .finally(() => {
        if (!cancelled) setPreflighting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [defaultFolderId, files, folders, isOpen]);

  const plan = useMemo(
    () =>
      preflight
        ? buildImportPlan(preflight.records, {
            existingNames,
            strategy,
          })
        : null,
    [existingNames, preflight, strategy],
  );
  const successfulSet = useMemo(() => new Set(successfulIds), [successfulIds]);
  const includedEntries = plan?.entries.filter((entry) => entry.include) ?? [];
  const pendingEntries = includedEntries.filter(
    (entry) => !successfulSet.has(entry.id),
  );
  const hasAttempted = successfulIds.length > 0 || progress.total > 0;
  const tags = useMemo(() => parseTags(tagDraft), [tagDraft]);
  const busy = preflighting || importing;

  const close = () => {
    if (!busy) onClose();
  };

  const importRecords = async () => {
    if (
      importingRef.current ||
      importing ||
      !plan ||
      pendingEntries.length === 0
    ) {
      return;
    }

    importingRef.current = true;
    setImporting(true);
    setProgress({ completed: 0, total: pendingEntries.length });
    const nextErrors: ImportErrorMap = {};
    const newlySuccessful: string[] = [];
    const folderId = targetFolderId === ROOT_FOLDER ? null : targetFolderId;

    try {
      for (const [index, entry] of pendingEntries.entries()) {
        try {
          const parsedSequence = {
            ...entry.parsedSequence,
            name: entry.resolvedName,
          };
          const created = await libraryClient.create({
            name: entry.resolvedName,
            circular: entry.circular,
            sequence: String(entry.parsedSequence.sequence || ""),
            sequenceDataJson: JSON.stringify(parsedSequence),
            formatOrigin: entry.format,
            sourcePath: entry.fileName,
            folderId,
            tags,
          });
          createdRecordsRef.current.set(entry.id, created);
          newlySuccessful.push(entry.id);
        } catch (error) {
          nextErrors[entry.id] = errorText(error);
        } finally {
          setProgress({
            completed: index + 1,
            total: pendingEntries.length,
          });
        }
      }

      const nextSuccessful = new Set([...successfulIds, ...newlySuccessful]);
      setSuccessfulIds([...nextSuccessful]);
      setImportErrors(nextErrors);
      const allIncludedSucceeded = includedEntries.every((entry) =>
        nextSuccessful.has(entry.id),
      );
      if (allIncludedSucceeded && Object.keys(nextErrors).length === 0) {
        const createdInSourceOrder = includedEntries
          .map((entry) => createdRecordsRef.current.get(entry.id))
          .filter((record): record is SequenceRecord => Boolean(record));
        await onImported(createdInSourceOrder);
      }
    } finally {
      importingRef.current = false;
      setImporting(false);
    }
  };

  const progressValue = progress.total
    ? progress.completed / progress.total
    : 0;
  const importedCount = successfulIds.length;

  return (
    <DialogWithChildren
      className="ibf-batch-import"
      canEscapeKeyClose={!busy}
      canOutsideClickClose={!busy}
      isCloseButtonShown={!busy}
      isOpen={isOpen}
      onClose={close}
      title={langFormat("library.batchImport.title")}
    >
      <div className="bp3-dialog-body ibf-batch-import__body">
        {preflighting ? (
          <div className="ibf-batch-import__loading" aria-live="polite">
            <Spinner size={24} />
            <span>{langFormat("library.batchImport.preflighting")}</span>
          </div>
        ) : null}

        {preflightError ? (
          <Callout intent="danger" icon="error">
            <strong>{langFormat("library.batchImport.preflightFailed")}</strong>
            <p>{preflightError}</p>
          </Callout>
        ) : null}

        {preflight ? (
          <>
            <div className="ibf-batch-import__summary" aria-live="polite">
              <div>
                <strong>{formatCount(preflight.summary.fileCount)}</strong>
                <span>{langFormat("library.batchImport.summary.files")}</span>
              </div>
              <div>
                <strong>{formatCount(preflight.summary.recordCount)}</strong>
                <span>{langFormat("library.batchImport.summary.records")}</span>
              </div>
              <div className="is-warning">
                <strong>
                  {formatCount(preflight.summary.warningFileCount)}
                </strong>
                <span>
                  {langFormat("library.batchImport.summary.warnings")}
                </span>
              </div>
              <div className="is-blocked">
                <strong>
                  {formatCount(preflight.summary.blockedFileCount)}
                </strong>
                <span>{langFormat("library.batchImport.summary.blocked")}</span>
              </div>
            </div>

            {preflight.summary.blockedFileCount > 0 ? (
              <Callout
                className="ibf-batch-import__callout"
                intent="danger"
                icon="disable"
              >
                {langFormat("library.batchImport.blockedHelp")}
              </Callout>
            ) : null}

            {preflight.summary.warningFileCount > 0 ? (
              <Callout
                className="ibf-batch-import__callout"
                intent="warning"
                icon="warning-sign"
              >
                {langFormat("library.batchImport.warningHelp")}
              </Callout>
            ) : null}

            <BatchImportReviewTable
              importErrors={importErrors}
              planEntries={plan?.entries}
              preflight={preflight}
              successfulIds={successfulSet}
            />

            <section className="ibf-batch-import__options">
              <div>
                <h3>{langFormat("library.batchImport.conflicts.title")}</h3>
                <RadioGroup
                  disabled={busy || hasAttempted}
                  inline
                  options={[
                    {
                      label: langFormat(
                        "library.batchImport.conflicts.keepBoth",
                      ),
                      value: DUPLICATE_NAME_STRATEGIES.KEEP_BOTH,
                    },
                    {
                      label: langFormat("library.batchImport.conflicts.skip"),
                      value: DUPLICATE_NAME_STRATEGIES.SKIP,
                    },
                  ]}
                  selectedValue={strategy}
                  onChange={(event: FormEvent<HTMLInputElement>) =>
                    setStrategy(event.currentTarget.value as DuplicateStrategy)
                  }
                />
              </div>

              <label>
                <span>{langFormat("library.batchImport.folder")}</span>
                <HTMLSelect
                  disabled={busy || hasAttempted}
                  fill
                  value={targetFolderId}
                  onChange={(event) => setTargetFolderId(event.target.value)}
                >
                  <option value={ROOT_FOLDER}>
                    {langFormat("library.folder.root")}
                  </option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </HTMLSelect>
              </label>

              <label>
                <span>{langFormat("library.batchImport.tags")}</span>
                <InputGroup
                  disabled={busy || hasAttempted}
                  value={tagDraft}
                  placeholder={langFormat(
                    "library.batchImport.tags.placeholder",
                  )}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setTagDraft(event.currentTarget.value)
                  }
                />
                {tags.length > 0 ? (
                  <span className="ibf-batch-import__tag-preview">
                    {tags.map((tag) => (
                      <Tag key={tag} minimal>
                        {tag}
                      </Tag>
                    ))}
                  </span>
                ) : null}
              </label>
            </section>

            {progress.total > 0 ? (
              <div className="ibf-batch-import__progress" aria-live="polite">
                <div>
                  <span>
                    {langFormat("library.batchImport.progress", {
                      completed: progress.completed,
                      total: progress.total,
                    })}
                  </span>
                  {importedCount > 0 ? (
                    <span>
                      {langFormat("library.batchImport.importedCount", {
                        count: importedCount,
                      })}
                    </span>
                  ) : null}
                </div>
                <ProgressBar
                  animate={importing}
                  intent={
                    Object.keys(importErrors).length ? "warning" : "primary"
                  }
                  stripes={importing}
                  value={progressValue}
                />
              </div>
            ) : null}

            {Object.keys(importErrors).length > 0 ? (
              <Callout intent="danger" icon="error">
                <strong>
                  {langFormat("library.batchImport.partialFailure")}
                </strong>
                <p>{langFormat("library.batchImport.partialFailure.help")}</p>
              </Callout>
            ) : null}

            {!preflight.summary.canImport ||
            (!hasAttempted && pendingEntries.length === 0) ? (
              <div className="ibf-batch-import__nothing">
                <Icon icon="disable" size={18} aria-hidden="true" />
                <span>{langFormat("library.batchImport.nothingToImport")}</span>
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="bp3-dialog-footer">
        <div className="bp3-dialog-footer-actions">
          <Button disabled={busy} type="button" onClick={close}>
            {langFormat("library.cancel")}
          </Button>
          <Button
            intent="primary"
            icon="import"
            loading={importing}
            disabled={busy || pendingEntries.length === 0}
            type="button"
            onClick={() => void importRecords()}
          >
            {Object.keys(importErrors).length > 0
              ? langFormat("library.batchImport.retryFailed")
              : langFormat("library.batchImport.action", {
                  count: pendingEntries.length,
                })}
          </Button>
        </div>
      </div>
    </DialogWithChildren>
  );
};

export default BatchImportDialog;
