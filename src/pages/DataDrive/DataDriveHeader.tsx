import {
  Button,
  Callout,
  Menu,
  MenuDivider,
  MenuItem,
  Popover,
  Position,
  Tag,
} from "@blueprintjs/core";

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
  restoring: boolean;
  restoreProgress: FullBackupProgress | null;
  stats: ObjectStoreStats | null;
  onBackup: () => void;
  onCancelImport: () => void;
  onImport: () => void;
  onImportPackage: () => void;
  onRestore: () => void;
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
  restoring,
  restoreProgress,
  stats,
  onBackup,
  onCancelImport,
  onImport,
  onImportPackage,
  onRestore,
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
        {/* Backup / session / package are secondary to "Import batch" — folded
            into one overflow so the header leads with a single primary. */}
        <Popover
          boundary="viewport"
          minimal
          position={Position.BOTTOM_RIGHT}
          content={
            <Menu>
              <MenuItem
                icon="archive"
                text={
                  backingUp && backupProgress
                    ? langFormat("dataDrive.backup.progress", {
                        current: backupProgress.copiedObjects,
                        total: backupProgress.totalObjects,
                      })
                    : langFormat("dataDrive.backup.createAction")
                }
                disabled={
                  !desktop || packageLocked || importing || backingUp || restoring
                }
                onClick={onBackup}
              />
              <MenuItem
                icon="history"
                text={
                  restoring && restoreProgress
                    ? langFormat("dataDrive.backup.restoreProgress", {
                        current: restoreProgress.copiedObjects,
                        total: restoreProgress.totalObjects,
                      })
                    : langFormat("dataDrive.backup.restoreAction")
                }
                disabled={
                  !desktop || packageLocked || importing || backingUp || restoring
                }
                onClick={onRestore}
              />
              <MenuDivider />
              <MenuItem
                icon="exchange"
                text={langFormat("dataDrive.sessionImport")}
                disabled={packageLocked || backingUp || restoring}
                onClick={onSessionImport}
              />
              <MenuItem
                icon="folder-open"
                text={
                  packageBusy && packageProgress
                    ? langFormat("dataDrive.package.progress", {
                        current: packageProgress.copiedObjects,
                        total: packageProgress.totalObjects,
                      })
                    : langFormat("dataDrive.package.importAction")
                }
                disabled={
                  !desktop ||
                  backingUp ||
                  restoring ||
                  importing ||
                  (packageLocked && !packageBusy)
                }
                onClick={onImportPackage}
              />
            </Menu>
          }
          target={
            <Button
              icon="more"
              minimal
              loading={backingUp || restoring || packageBusy}
            >
              {langFormat("dataDrive.header.more")}
            </Button>
          }
        />
        <Button
          icon="import"
          intent="primary"
          disabled={!desktop || packageLocked || backingUp || restoring}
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

    {/* Only surface the metrics strip once there is something to summarize —
       a row of "0 / 0 / 0 B / 0" tiles in the empty/preview state is scaffolding
       shown as data, and reads as a mechanical dashboard. */}
    {batchCount > 0 ||
    (stats?.objectCount ?? 0) > 0 ||
    (stats?.stagingCount ?? 0) > 0 ? (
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
    ) : null}
  </>
);

export { formatBytes };
export default DataDriveHeader;
