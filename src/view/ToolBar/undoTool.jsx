import React from "react";
import { Icon } from "@blueprintjs/core";
import ToolbarItem from "./ToolbarItem";
import { connectToEditor } from "../withEditorProps";
import { langFormat } from "../../lang";

export default connectToEditor(editorState => {
  return {
    disabled: !(
      editorState.sequenceDataHistory &&
      editorState.sequenceDataHistory.past &&
      editorState.sequenceDataHistory.past.length
    )
  };
})(({ toolbarItemProps, undo, disabled }) => {
  return (
    <ToolbarItem
      {...{
        Icon: <Icon data-test="veUndoTool" icon="undo" />,
        disabled,
        onIconClick: undo,
        tooltip: (
          <span>
            {langFormat('10054')} <span style={{ fontSize: 10 }}>(Cmd/Ctrl+Z)</span>
          </span>
        ),
        ...toolbarItemProps
      }}
    />
  );
});
