import classNames from "classnames";
import React from "react";
import { reduxForm } from "redux-form";
import { tgFormValues, wrapDialog } from "@teselagen/ui";
import { compose } from "redux";
import { Button, Intent, Classes } from "@blueprintjs/core";

import { InputField, TextareaField, CheckboxField } from "@teselagen/ui";
import { tryToRefocusEditor } from "../utils/editorUtils";
import { langFormat } from "../../lang";
import analyzeBioSequence from "../../utils/analyzeBioSequence";

const validate = (val, vals, props) => {
  if (!val) return "Required";
  const result = analyzeBioSequence(val);
  if (result.message) {
    return result.message;
  }
};
function required(val) {
  if (!val) return "Required";
}
const NewSequenceDialog = (props) => {
  const { hideModal, onSubmit, invalid, handleSubmit } = props;
  return (
    <form
      onSubmit={handleSubmit((data) => {
        const result = analyzeBioSequence(data.sequence, true);
        if (onSubmit)
          onSubmit({
            ...data,
            isProtein: result === "Protein",
            isRna: result === "RNA",
            isOligo: result === "Oligo",
            isMixedRnaAndDna: result === "DNA/RNA",
          });
        hideModal();
        tryToRefocusEditor();
      })}
      className={classNames(
        Classes.DIALOG_BODY,
        "tg-min-width-dialog simple-dialog"
      )}
    >
      <div
        style={{
          minHeight: "300px",
          maxHeight: "400px",
          overflow: "auto",
          padding: "10px",
        }}
      >
        <InputField
          autoFocus
          label={langFormat("10169") + ":"}
          clampValueOnBlur
          validate={required}
          name="name"
        />
        <TextareaField
          label={langFormat("10096")}
          validate={validate}
          name="sequence"
        />
      </div>
      <div className="dialog-buttons" style={{ padding: "6px" }}>
        <Button
          onClick={() => {
            hideModal();
            tryToRefocusEditor();
          }}
          text={langFormat("10271")}
        />
        <Button
          type="submit"
          intent={Intent.PRIMARY}
          text={langFormat("10034")}
          disabled={invalid}
        />
      </div>
    </form>
  );
};
// const selector = formValueSelector("selectDialog");
export default compose(
  wrapDialog({
    isDraggable: true,
    width: 600,
    title: langFormat("10515"),
    onCloseHook: tryToRefocusEditor,
  }),
  reduxForm({
    form: "newSequenceDialog",
  }),
  tgFormValues("name", "sequence", "isProtein")
)(NewSequenceDialog);
