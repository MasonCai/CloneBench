import { Icon } from "@blueprintjs/core";
// import { Checkbox, Button } from "@blueprintjs/core";
import React from "react";
// import { connect } from "react-redux";
// import { convertRangeTo1Based } from "@teselagen/range-utils";
//import { partIcon } from "@teselagen/ui";
import ToolbarItem from "./ToolbarItem";
import { connectToEditor } from "../withEditorProps";
import { PartTagSearch } from "../helperComponents/partTagSearch";
import { langFormat } from "@/lang";

export default connectToEditor(
  ({ annotationVisibility = {}, toolBar = {} }) => {
    return {
      toggled: annotationVisibility.parts,
      isOpen: toolBar.openItem === "partTool"
    };
  }
)(({
  allPartTags,
  editTagsLink,
  toolbarItemProps,
  toggled,
  annotationVisibilityToggle,
  isOpen
}) => {
  return (
    <ToolbarItem
      {...{
        Icon: <Icon icon="doughnut-chart" />,
        onIconClick: function () {
          annotationVisibilityToggle("parts");
        },
        toggled,
        editTagsLink,
        allPartTags,
        tooltip: langFormat('10592'),
        tooltipToggled: langFormat('10591'),
        noDropdownIcon: !allPartTags,
        Dropdown: PartTagSearch,
        dropdowntooltip: (!isOpen ? langFormat('10592') : langFormat('10591')),
        ...toolbarItemProps
      }}
    />
  );
});
