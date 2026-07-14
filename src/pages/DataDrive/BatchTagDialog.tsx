import {
  Button,
  Checkbox,
  Dialog,
  type DialogProps,
  InputGroup,
} from "@blueprintjs/core";
import { type ReactNode, useEffect, useState } from "react";

import { langFormat } from "@/lang";
import type { DataTag } from "@/services/tauri/dataDriveClient";

type BatchTagDialogProps = {
  currentNames: string[];
  isOpen: boolean;
  saving: boolean;
  tags: DataTag[];
  onClose: () => void;
  onCreate: (name: string) => Promise<DataTag | null>;
  onSave: (tagIds: string[]) => void;
};

const DialogWithChildren = Dialog as unknown as (
  props: DialogProps & { children?: ReactNode },
) => JSX.Element;

const BatchTagDialog = ({
  currentNames,
  isOpen,
  saving,
  tags,
  onClose,
  onCreate,
  onSave,
}: BatchTagDialogProps) => {
  const [selected, setSelected] = useState<string[]>([]);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelected(
      tags
        .filter((tag) => currentNames.includes(tag.name))
        .map((tag) => tag.id),
    );
    setNewName("");
  }, [currentNames, isOpen, tags]);

  const create = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const tag = await onCreate(newName.trim());
      if (tag) {
        setSelected((current) => [...new Set([...current, tag.id])]);
        setNewName("");
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <DialogWithChildren
      className="ibf-data-drive__dialog"
      isOpen={isOpen}
      title={langFormat("dataDrive.tags.title")}
      onClose={saving ? undefined : onClose}
    >
      <div className="bp3-dialog-body">
        <div className="ibf-data-drive__new-tag">
          <InputGroup
            value={newName}
            placeholder={langFormat("dataDrive.tags.newPlaceholder")}
            onChange={(event) => setNewName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void create();
            }}
          />
          <Button
            icon="plus"
            loading={creating}
            disabled={!newName.trim()}
            onClick={() => void create()}
          >
            {langFormat("dataDrive.tags.create")}
          </Button>
        </div>
        <div className="ibf-data-drive__tag-options">
          {tags.length ? (
            tags.map((tag) => (
              <Checkbox
                key={tag.id}
                checked={selected.includes(tag.id)}
                onChange={(event) =>
                  setSelected((current) =>
                    event.currentTarget.checked
                      ? [...current, tag.id]
                      : current.filter((id) => id !== tag.id),
                  )
                }
              >
                {tag.name}
              </Checkbox>
            ))
          ) : (
            <p>{langFormat("dataDrive.tags.empty")}</p>
          )}
        </div>
      </div>
      <div className="bp3-dialog-footer">
        <div className="bp3-dialog-footer-actions">
          <Button disabled={saving} onClick={onClose}>
            {langFormat("common.cancel")}
          </Button>
          <Button
            intent="primary"
            loading={saving}
            onClick={() => onSave(selected)}
          >
            {langFormat("common.save")}
          </Button>
        </div>
      </div>
    </DialogWithChildren>
  );
};

export default BatchTagDialog;
