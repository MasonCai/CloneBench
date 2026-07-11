import React from "react";
import { Icon } from "@blueprintjs/core";
import Dropzone from "react-dropzone";
import ToolbarItem from "./ToolbarItem";
import { compose, withHandlers } from "recompose";
import { importSequenceFromFile, connectToEditor } from "../withEditorProps";
import { langFormat } from "@/lang";

export default compose(
  connectToEditor(),
  withHandlers({ importSequenceFromFile })
)(({ toolbarItemProps, importSequenceFromFile }) => {
  return (
    <ToolbarItem
      {...{
        Icon: <Icon data-test="veImportTool" icon="export" />,
        IconWrapper: Dropzone,
        IconWrapperProps: {
          multiple: false,
          style: {},
          onDrop: files => importSequenceFromFile(files[0])
        },
        tooltip: `${langFormat('10595')} (.fasta .gb .dna)`,
        ...toolbarItemProps
      }}
    />
  );
});
