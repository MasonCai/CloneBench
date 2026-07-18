import { Button, Icon, InputGroup } from "@blueprintjs/core";
import { useState } from "react";

import { langFormat } from "@/lang";
import type { ListDataBatchesQuery } from "@/services/tauri/dataDriveClient";
import type { FolderRecord } from "@/services/tauri/libraryClient";

export type DataSmartView = NonNullable<ListDataBatchesQuery["smartView"]>;
export type DataFolderScope = "all" | "root" | string;

type DataDriveNavigatorProps = {
  desktop: boolean;
  folderScope: DataFolderScope;
  folders: FolderRecord[];
  recycleBin: boolean;
  smartView: DataSmartView;
  onCreateFolder: (name: string) => Promise<void>;
  onDeleteFolder: (folder: FolderRecord) => Promise<void>;
  onFolderScopeChange: (scope: DataFolderScope) => void;
  onRecycleBinChange: (value: boolean) => void;
  onRenameFolder: (folder: FolderRecord, name: string) => Promise<void>;
  onSmartViewChange: (view: DataSmartView) => void;
};

const SMART_VIEWS: Array<{
  id: DataSmartView;
  icon:
    | "inbox"
    | "history"
    | "link"
    | "play"
    | "issue"
    | "warning-sign"
    | "changes"
    | "paperclip";
}> = [
  { id: "all", icon: "inbox" },
  { id: "recent", icon: "history" },
  { id: "needs_reference", icon: "link" },
  { id: "analyzable", icon: "play" },
  { id: "needs_review", icon: "issue" },
  { id: "incomplete", icon: "warning-sign" },
  { id: "differences", icon: "changes" },
  { id: "attachments", icon: "paperclip" },
];
// The first few are the everyday views; the rest are triage filters folded
// behind a disclosure so the rail curates instead of enumerating.
const PRIMARY_VIEW_COUNT = 4;

const DataDriveNavigator = ({
  desktop,
  folderScope,
  folders,
  recycleBin,
  smartView,
  onCreateFolder,
  onDeleteFolder,
  onFolderScopeChange,
  onRecycleBinChange,
  onRenameFolder,
  onSmartViewChange,
}: DataDriveNavigatorProps) => {
  const [editing, setEditing] = useState<
    { mode: "create" } | { mode: "rename"; folder: FolderRecord } | null
  >(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const secondaryViews = SMART_VIEWS.slice(PRIMARY_VIEW_COUNT);
  const secondaryActive = secondaryViews.some((view) => view.id === smartView);
  const [showMore, setShowMore] = useState(secondaryActive);
  const viewsExpanded = showMore || secondaryActive;

  const renderView = (view: (typeof SMART_VIEWS)[number]) => (
    <button
      key={view.id}
      type="button"
      className={!recycleBin && smartView === view.id ? "is-active" : ""}
      onClick={() => onSmartViewChange(view.id)}
    >
      <Icon icon={view.icon} size={13} />
      <span>{langFormat(`dataDrive.smart.${view.id}`)}</span>
    </button>
  );

  const beginCreate = () => {
    setDraft("");
    setEditing({ mode: "create" });
  };
  const beginRename = (folder: FolderRecord) => {
    setDraft(folder.name);
    setEditing({ mode: "rename", folder });
  };
  const save = async () => {
    const name = draft.trim();
    if (!editing || !name) return;
    setBusy(true);
    try {
      if (editing.mode === "create") await onCreateFolder(name);
      else await onRenameFolder(editing.folder, name);
      setEditing(null);
      setDraft("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ibf-data-drive__navigator">
      <div className="ibf-data-drive__nav-section-title">
        {langFormat("dataDrive.navigator.views")}
      </div>
      <div className="ibf-data-drive__nav-list">
        {SMART_VIEWS.slice(0, PRIMARY_VIEW_COUNT).map(renderView)}
        {viewsExpanded ? secondaryViews.map(renderView) : null}
        <button
          type="button"
          className="ibf-data-drive__nav-more"
          aria-expanded={viewsExpanded}
          onClick={() => setShowMore((value) => !value)}
        >
          <Icon
            icon={viewsExpanded ? "chevron-up" : "chevron-down"}
            size={13}
          />
          <span>
            {langFormat(
              viewsExpanded
                ? "dataDrive.navigator.lessViews"
                : "dataDrive.navigator.moreViews",
            )}
          </span>
        </button>
        <button
          type="button"
          className={recycleBin ? "is-active" : ""}
          onClick={() => onRecycleBinChange(true)}
        >
          <Icon icon="trash" size={13} />
          <span>{langFormat("dataDrive.recycleBin")}</span>
        </button>
      </div>

      <div className="ibf-data-drive__nav-section-title">
        <span>{langFormat("dataDrive.navigator.folders")}</span>
        <Button
          minimal
          small
          icon="plus"
          disabled={!desktop}
          title={langFormat("library.folder.create")}
          onClick={beginCreate}
        />
      </div>
      <div className="ibf-data-drive__nav-list">
        <button
          type="button"
          className={!recycleBin && folderScope === "all" ? "is-active" : ""}
          onClick={() => onFolderScopeChange("all")}
        >
          <Icon icon="folder-shared-open" size={13} />
          <span>{langFormat("dataDrive.folder.all")}</span>
        </button>
        <button
          type="button"
          className={!recycleBin && folderScope === "root" ? "is-active" : ""}
          onClick={() => onFolderScopeChange("root")}
        >
          <Icon icon="folder-open" size={13} />
          <span>{langFormat("dataDrive.folder.root")}</span>
        </button>
        {folders.map((folder) => (
          <div className="ibf-data-drive__folder-row" key={folder.id}>
            <button
              type="button"
              className={
                !recycleBin && folderScope === folder.id ? "is-active" : ""
              }
              onClick={() => onFolderScopeChange(folder.id)}
            >
              <Icon icon="folder-close" size={13} />
              <span title={folder.name}>{folder.name}</span>
            </button>
            <Button
              minimal
              small
              icon="edit"
              title={langFormat("library.folder.rename")}
              onClick={() => beginRename(folder)}
            />
            <Button
              minimal
              small
              icon="trash"
              intent="danger"
              title={langFormat("library.folder.delete")}
              onClick={() => void onDeleteFolder(folder)}
            />
          </div>
        ))}
      </div>

      {editing ? (
        <div className="ibf-data-drive__folder-editor">
          <InputGroup
            autoFocus
            small
            value={draft}
            placeholder={langFormat(
              editing.mode === "create"
                ? "library.folder.createPrompt"
                : "library.folder.renamePrompt",
            )}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void save();
              if (event.key === "Escape") setEditing(null);
            }}
          />
          <Button
            small
            intent="primary"
            icon="tick"
            loading={busy}
            disabled={!draft.trim()}
            onClick={() => void save()}
          />
          <Button
            small
            icon="cross"
            disabled={busy}
            onClick={() => setEditing(null)}
          />
        </div>
      ) : null}
    </div>
  );
};

export default DataDriveNavigator;
