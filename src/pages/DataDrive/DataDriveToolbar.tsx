import { Button, Icon } from "@blueprintjs/core";

import { langFormat } from "@/lang";
import type {
  BatchPackageProgress,
  DataTag,
  ListDataBatchesQuery,
  SequencingMethod,
} from "@/services/tauri/dataDriveClient";
import type { FolderRecord } from "@/services/tauri/libraryClient";

type DataDriveToolbarProps = {
  actionCount: number;
  folders: FolderRecord[];
  method: SequencingMethod | "all";
  packageBusy: boolean;
  packageLocked: boolean;
  packageProgress: BatchPackageProgress | null;
  query: string;
  recycleBin: boolean;
  sort: ListDataBatchesQuery["sort"];
  tag: string;
  tags: DataTag[];
  onDeleteOrRestore: () => void;
  onEditTags: () => void;
  onExport: () => void;
  onMethodChange: (value: SequencingMethod | "all") => void;
  onMove: (folderId: string | null) => void;
  onPurge: () => void;
  onQueryChange: (value: string) => void;
  onRecycleBinChange: (value: boolean) => void;
  onSortChange: (value: ListDataBatchesQuery["sort"]) => void;
  onTagChange: (value: string) => void;
};

const DataDriveToolbar = ({
  actionCount,
  folders,
  method,
  packageBusy,
  packageLocked,
  packageProgress,
  query,
  recycleBin,
  sort,
  tag,
  tags,
  onDeleteOrRestore,
  onEditTags,
  onExport,
  onMethodChange,
  onMove,
  onPurge,
  onQueryChange,
  onRecycleBinChange,
  onSortChange,
  onTagChange,
}: DataDriveToolbarProps) => (
  <section className="ibf-data-drive__toolbar">
    <label className="ibf-data-drive__search">
      <Icon icon="search" size={14} />
      <input
        value={query}
        placeholder={langFormat("dataDrive.search")}
        onChange={(event) => onQueryChange(event.currentTarget.value)}
      />
    </label>
    <select
      value={method}
      aria-label={langFormat("dataDrive.filter.method")}
      onChange={(event) =>
        onMethodChange(event.currentTarget.value as SequencingMethod | "all")
      }
    >
      <option value="all">{langFormat("dataDrive.filter.allMethods")}</option>
      {(["sanger", "short_read", "long_read", "unknown"] as const).map(
        (value) => (
          <option key={value} value={value}>
            {langFormat(
              value === "unknown"
                ? "dataDrive.method.unknown"
                : `sequencingResults.method.${value}`,
            )}
          </option>
        ),
      )}
    </select>
    <select
      value={tag}
      aria-label={langFormat("dataDrive.filter.tag")}
      onChange={(event) => onTagChange(event.currentTarget.value)}
    >
      <option value="">{langFormat("dataDrive.filter.allTags")}</option>
      {tags.map((item) => (
        <option key={item.id} value={item.name}>
          {item.name}
        </option>
      ))}
    </select>
    <select
      value={sort}
      aria-label={langFormat("dataDrive.filter.sort")}
      onChange={(event) =>
        onSortChange(event.currentTarget.value as ListDataBatchesQuery["sort"])
      }
    >
      {(["recent", "oldest", "name", "largest"] as const).map((value) => (
        <option key={value} value={value}>
          {langFormat(`dataDrive.sort.${value}`)}
        </option>
      ))}
    </select>
    <Button
      minimal
      active={recycleBin}
      icon="trash"
      onClick={() => onRecycleBinChange(!recycleBin)}
    >
      {langFormat("dataDrive.recycleBin")}
    </Button>
    <span className="ibf-data-drive__toolbar-spacer" />
    {actionCount ? (
      <>
        {!recycleBin ? (
          <>
            <select
              className="ibf-data-drive__move-select"
              defaultValue=""
              aria-label={langFormat("dataDrive.folder.move")}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (value) onMove(value === "__root__" ? null : value);
                event.currentTarget.value = "";
              }}
            >
              <option value="" disabled>
                {langFormat("dataDrive.folder.move")}
              </option>
              <option value="__root__">
                {langFormat("dataDrive.folder.root")}
              </option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
            <Button small icon="tag" onClick={onEditTags}>
              {langFormat("dataDrive.tags.action")}
            </Button>
            <Button
              small
              icon="export"
              loading={packageBusy}
              disabled={packageLocked && !packageBusy}
              onClick={onExport}
            >
              {packageBusy && packageProgress
                ? langFormat("dataDrive.package.progress", {
                    current: packageProgress.copiedObjects,
                    total: packageProgress.totalObjects,
                  })
                : langFormat("dataDrive.package.exportAction")}
            </Button>
          </>
        ) : null}
        <Button
          small
          intent={recycleBin ? "success" : "danger"}
          icon={recycleBin ? "undo" : "trash"}
          onClick={onDeleteOrRestore}
        >
          {langFormat(recycleBin ? "dataDrive.restore" : "dataDrive.delete")}
        </Button>
        {recycleBin ? (
          <Button small intent="danger" icon="remove" onClick={onPurge}>
            {langFormat("dataDrive.purge")}
          </Button>
        ) : null}
      </>
    ) : null}
  </section>
);

export default DataDriveToolbar;
