import { Icon, Button, KeyCombo } from "@blueprintjs/core";
import CutsiteFilter from "../CutsiteFilter";
import React from "react";
import ToolbarItem from "./ToolbarItem";
import { connectToEditor } from "../withEditorProps";
import { userDefinedHandlersAndOpts } from "../Editor/userDefinedHandlersAndOpts";
import { pick } from "lodash";
import { langFormat } from "../../lang";

export default connectToEditor(
  ({ readOnly, annotationVisibility = {}, toolBar = {} }) => {
    return {
      readOnly,
      toggled: annotationVisibility.cutsites,
      isOpen: toolBar.openItem === "cutsiteTool"
    };
  }
)(({ toolbarItemProps, toggled, isOpen, annotationVisibilityToggle }) => {
  return (
    <ToolbarItem
      {...{
        Icon: <Icon data-test="cutsiteHideShowTool" icon="cut" />,
        onIconClick: function () {
          annotationVisibilityToggle("cutsites");
        },
        toggled,
        tooltip: langFormat('10196'),
        tooltipToggled: langFormat('10575'),
        Dropdown: CutsiteToolDropDown,
        dropdowntooltip: (!isOpen ? langFormat('10568') : langFormat('10569')) + langFormat('10576'),
        ...toolbarItemProps
      }}
    />
  );
});
// import show_cut_sites_img from "./veToolbarIcons/show_cut_sites.png";

// function CutsiteToolIcon({ annotationVisibilityToggle }) {
//   return (
//     <div
//       onClick={function() {
//         annotationVisibilityToggle("cutsites");
//       }}
//     >
//       <img src={show_cut_sites_img} alt="Show cut sites" />
//     </div>
//   );
// }

function CutsiteToolDropDown({
  editorName,
  toggleDropdown,
  annotationVisibilityShow,
  withDigestTool,
  createNewDigest,

  ...rest
}) {
  return (
    <div className="veToolbarCutsiteFilterHolder">
      <h6>
        {langFormat('10124')}{" "}
        <span style={{ fontSize: 12, color: "grey" }}>
          ({langFormat('10223')})
        </span>
      </h6>
      <CutsiteFilter
        {...pick(rest, userDefinedHandlersAndOpts)}
        editorName={editorName}
        onChangeHook={function () {
          annotationVisibilityShow("cutsites");
        }}
        closeDropDown={toggleDropdown}
      />
      {withDigestTool && (
        <Button
          onClick={() => {
            createNewDigest();
            toggleDropdown();
          }}
        >
          <span style={{ display: "flex" }}>
            {langFormat('10180')} &nbsp; <KeyCombo minimal combo="mod+shift+d" />
          </span>
        </Button>
      )}
    </div>
  );
}
