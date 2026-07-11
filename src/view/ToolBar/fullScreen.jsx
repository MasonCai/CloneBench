import { Icon } from "@blueprintjs/core";
// import { Checkbox, Button } from "@blueprintjs/core";
import React from "react";
// import { connect } from "react-redux";
// import { convertRangeTo1Based } from "@teselagen/range-utils";
import ToolbarItem from "./ToolbarItem";
import { connectToEditor } from "../withEditorProps";

export default connectToEditor(
  ({ closeFullscreen = false, toolBar = {} }) => {
    return {
      toggled: closeFullscreen,
    };
  }
)(({ toolbarItemProps, toggled, handleFullscreenClose, ...res }) => {
  return (
    <ToolbarItem
      {...{
        Icon: <Icon icon={!toggled ? 'fullscreen' : 'minimize'} />,
        onIconClick: function () {
          handleFullscreenClose?.(!toggled);
        },
        toggled,
        tooltip: "Full Screen",
        tooltipToggled: "Small Screen",
        // Dropdown: ConnectedFeatureToolDropdown,
        dropdowntooltip: (!toggled ? "Show Full Screen" : "Exit Full Screen"),
        ...toolbarItemProps
      }}
    />
  );
});
