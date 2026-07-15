import { Button, Callout, Tag } from "@blueprintjs/core";

import { langFormat } from "@/lang";
import type {
  BatchPackageProgress,
  DataHealthReport,
  DataImportProgress,
  FullBackupProgress,
  ObjectStoreStats,
} from "@/services/tauri/dataDriveClient";

type DataDriveHeaderProps = {
  activeImportSession: string | null;
  backingUp: boolean;
  backupProgress: FullBackupProgress | null;
  batchCount: number;
  desktop: boolean;
  error: string | null;
  health: DataHealthReport | null;
  importing: boolean;
  importProgress: DataImportProgress | null;
  packageBusy: boolean;
  packageLocked: boolean;
  packageProgress: BatchPackageProgress | null;
  stats: ObjectStoreStats | null;
  onBackup: () => void;
  onCancelImport: () => void;
  onImport: () => void;
  onImportPackage: () => void;
  onSessionImport: () => void;
};

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
};

const DataDriveHeader = ({
  activeImportSession,
  backingUp,
  backupProgress,
  batchCount,
  desktop,
  error,
  health,
  importing,
  importProgress,
  packageBusy,
  packageLocked,
  packageProgress,
  stats,
  onBackup,
  onCancelImport,
  onImport,
  onImportPackage,
  onSessionImport,
}: DataDriveHeaderProps) => (
  <>
    <header className="ibf-data-drive__header">
      <div>
        <h1>{langFormat("dataDrive.title")}</h1>
        <p>{langFormat("dataDrive.subtitle")}</p>
      </div>
      <div className="ibf-data-drive__header-actions">
        <Tag minimal icon="offline">
          {langFormat("sequencingResults.localOnly")}
        </Tag>
        <Button
          icon="archive"
          minimal
          loading={backingUp}
          disabled={!desktop || packageLocked}
          onClick={onBackup}
        >
          {backupProgress
            ? langFormat("dataDrive.backup.progress", {
                current: backupProgress.copiedObjects,
                total: backupProgress.totalObjects,
              })
            : langFormat("dataDrive.backup.action")}
        </Button>
        <Button
          icon="exchange"
          minimal
          disabled={packageLocked}
          onClick={onSessionImport}
        >
          {langFormat("dataDrive.sessionImport")}
        </Button>
        <Button
          icon="folder-open"
          minimal
          loading={packageBusy}
          disabled={
            !desktop ||
            backingUp ||
            importing ||
            (packageLocked && !packageBusy)
          }
          onClick={onImportPackage}
        >
          {packageBusy && packageProgress
            ? langFormat("dataDrive.package.progress", {
                current: packageProgress.copiedObjects,
                total: packageProgress.totalObjects,
              })
            : langFormat("dataDrive.package.importAction")}
        </Button>
        {importing && activeImportSession ? (
          <Button icon="stop" intent="warning" onClick={onCancelImport}>
            {importProgress
              ? langFormat("dataDrive.import.progress", {
                  current: importProgress.processedFiles,
                  total: importProgress.totalFiles,
                })
              : langFormat("dataDrive.import.cancelRunning")}
          </Button>
        ) : null}
        <Button
          icon="import"
          intent="primary"
          disabled={!desktop || packageLocked}
          onClick={onImport}
        >
          {langFormat("dataDrive.import.action")}
        </Button>
      </div>
    </header>

    {!desktop ? (
      <Callout
        className="ibf-data-drive__desktop-note"
        icon="desktop"
        title={langFormat("dataDrive.desktop.title")}
      >
        {langFormat("dataDrive.desktop.description")}
      </Callout>
    ) : null}
    {error ? (
      <Callout
        intent="danger"
        icon="error"
        title={langFormat("dataDrive.error.title")}
      >
        {error}
      </Callout>
    ) : null}
    {health && (health.missingObjects > 0 || health.orphanObjects > 0) ? (
      <Callout
        intent={health.missingObjects > 0 ? "danger" : "warning"}
        icon="diagnosis"
        title={langFormat("dataDrive.health.title")}
      >
        {langFormat("dataDrive.health.description", {
          missing: health.missingObjects,
          orphaned: health.orphanObjects,
        })}
      </Callout>
    ) : null}

    <section className="ibf-data-drive__overview">
      <div>
        <span>{langFormat("dataDrive.overview.batches")}</span>
        <strong>{batchCount}</strong>
      </div>
      <div>
        <span>{langFormat("dataDrive.overview.objects")}</span>
        <strong>{stats?.objectCount ?? 0}</strong>
      </div>
      <div>
        <span>{langFormat("dataDrive.overview.storage")}</span>
        <strong>{formatBytes(stats?.objectBytes ?? 0)}</strong>
      </div>
      <div>
        <span>{langFormat("dataDrive.overview.staging")}</span>
        <strong>{stats?.stagingCount ?? 0}</strong>
      </div>
    </section>
  </>
);

export { formatBytes };
export default DataDriveHeader;
