import {
  Button,
  Dialog,
  type DialogProps,
  InputGroup,
} from "@blueprintjs/core";
import { type ReactNode, useEffect, useState } from "react";

import { langFormat } from "@/lang";
import type { SequencingMethod } from "@/services/tauri/dataDriveClient";
import type { FolderRecord } from "@/services/tauri/libraryClient";

type ImportBatchDialogProps = {
  folders: FolderRecord[];
  importing: boolean;
  isOpen: boolean;
  onClose: () => void;
  onCancelImport: () => void;
  onImport: (input: {
    folderId: string | null;
    method: SequencingMethod;
    name: string;
  }) => void;
};

const DialogWithChildren = Dialog as unknown as (
  props: DialogProps & { children?: ReactNode },
) => JSX.Element;

const ImportBatchDialog = ({
  folders,
  importing,
  isOpen,
  onClose,
  onCancelImport,
  onImport,
}: ImportBatchDialogProps) => {
  const [name, setName] = useState("");
  const [method, setMethod] = useState<SequencingMethod>("unknown");
  const [folderId, setFolderId] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setMethod("unknown");
    setFolderId("");
  }, [isOpen]);

  return (
    <DialogWithChildren
      className="ibf-data-drive__dialog"
      isOpen={isOpen}
      title={langFormat("dataDrive.import.title")}
      onClose={importing ? undefined : onClose}
    >
      <div className="bp3-dialog-body">
        <p className="ibf-data-drive__dialog-intro">
          {langFormat("dataDrive.import.description")}
        </p>
        <label className="ibf-data-drive__field">
          <span>{langFormat("dataDrive.import.name")}</span>
          <InputGroup
            autoFocus
            value={name}
            placeholder={langFormat("dataDrive.import.namePlaceholder")}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </label>
        <label className="ibf-data-drive__field">
          <span>{langFormat("dataDrive.import.method")}</span>
          <select
            className="bp3-input bp3-fill"
            value={method}
            onChange={(event) =>
              setMethod(event.currentTarget.value as SequencingMethod)
            }
          >
            {(["unknown", "sanger", "short_read", "long_read"] as const).map(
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
        </label>
        <label className="ibf-data-drive__field">
          <span>{langFormat("dataDrive.import.folder")}</span>
          <select
            className="bp3-input bp3-fill"
            value={folderId}
            onChange={(event) => setFolderId(event.currentTarget.value)}
          >
            <option value="">{langFormat("dataDrive.folder.root")}</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="bp3-dialog-footer">
        <div className="bp3-dialog-footer-actions">
          <Button onClick={importing ? onCancelImport : onClose}>
            {langFormat(
              importing ? "dataDrive.import.cancelRunning" : "common.cancel",
            )}
          </Button>
          <Button
            intent="primary"
            icon="folder-open"
            loading={importing}
            disabled={!name.trim()}
            onClick={() =>
              onImport({
                folderId: folderId || null,
                method,
                name: name.trim(),
              })
            }
          >
            {langFormat("dataDrive.import.chooseFiles")}
          </Button>
        </div>
      </div>
    </DialogWithChildren>
  );
};

export default ImportBatchDialog;
