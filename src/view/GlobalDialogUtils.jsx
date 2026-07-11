import shortid from "shortid";

import { cloneDeep, startCase } from "lodash";
import { convertRangeTo1Based } from "@teselagen/range-utils";
import { langFormat } from "../lang";

export const dialogHolder = {};
//if an overrideName is passed, then that dialog can be overridden if an overriding dialog is passed as a prop to the <Editor/>
export function showDialog({
  ModalComponent,
  dialogType,
  props,
  overrideName
}) {
  dialogHolder.dialogType = dialogType;
  if (!dialogHolder.dialogType && ModalComponent) {
    dialogHolder.dialogType = "TGCustomModal";
  }
  dialogHolder.CustomModalComponent = ModalComponent;
  dialogHolder.props = props;
  dialogHolder.overrideName = overrideName;
  dialogHolder.setUniqKey(shortid());
}
export function hideDialog() {
  delete dialogHolder.dialogType;
  delete dialogHolder.CustomModalComponent;
  delete dialogHolder.props;
  delete dialogHolder.overrideName;
  dialogHolder.setUniqKey();
}

const typeToDialogType = {
  part: "AddOrEditPartDialog",
  feature: "AddOrEditFeatureDialog",
  primer: "AddOrEditPrimerDialog"
};

const typeLang = {
  part: langFormat('10263'),
  feature: langFormat('10262'),
  primer: langFormat('10298'),
};

const typeLang2 = {
  part: langFormat('10190'),
  feature: langFormat('10189'),
  primer: langFormat('10191'),
};

export function showAddOrEditAnnotationDialog({
  type,
  annotation: _annotation
}) {
  // AddOrEditPartDialog
  // AddOrEditFeatureDialog
  // AddOrEditPrimerDialog
  const dialogType = typeToDialogType[type];
  if (Object.values(typeToDialogType).includes(dialogHolder.dialogType)) {
    return;
  }
  const nameUpper = startCase(type);
  const annotation = cloneDeep(_annotation);
  if (_annotation.isWrappedAddon) {
    delete annotation.isWrappedAddon;
    delete annotation.rangeTypeOverride;
    annotation.start = _annotation.end + 1;
    annotation.end = _annotation.start - 1;
  }
  const forward =
    annotation.strand === -1
      ? false
      : annotation.forward !== undefined
      ? !!annotation.forward
      : true;
  showDialog({
    overrideName: `AddOrEdit${nameUpper}DialogOverride`,
    dialogType,
    props: {
      ...(annotation.isEditLocked && {
        readOnly:
          typeof annotation.isEditLocked === "string"
            ? annotation.isEditLocked
            : "This annotation is locked"
      }),
      dialogProps: {
        title:
          annotation && annotation.id ? `${langFormat("10003")} ${typeLang2[type]}` : typeLang[type]
      },
      initialValues: {
        ...(annotation
          ? {
              ...convertRangeTo1Based(annotation),
              forward,
              arrowheadType:
                annotation.arrowheadType || (!forward ? "BOTTOM" : "TOP"),
              ...(annotation.locations && {
                locations: annotation.locations.map(convertRangeTo1Based)
              })
            }
          : {})
      }
    }
  });
}
