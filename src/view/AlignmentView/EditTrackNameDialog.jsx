import React from "react";
import { DialogFooter, InputField, wrapDialog } from "@teselagen/ui";
import { compose } from "recompose";
import { reduxForm } from "redux-form";
import { langFormat } from "../../lang";

export const EditTrackNameDialog = compose(
  wrapDialog({
    title: "Edit Track Name"
  }),
  reduxForm({ form: "EditTrackNameDialog" })
)(function ({ handleSubmit, updateName, hideModal }) {
  return (
    <div>
      <div className="bp3-dialog-body">
        <InputField
          autoFocus
          label={langFormat('10269')}
          isRequired
          name="name"
        ></InputField>
      </div>
      <DialogFooter
        onClick={handleSubmit(async ({ name }) => {
          await updateName({ newName: name });
          hideModal();
        })}
      ></DialogFooter>
    </div>
  );
});
