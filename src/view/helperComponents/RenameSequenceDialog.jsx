import { langFormat } from "../../lang";
import createSimpleDialog from "./createSimpleDialog";

export default createSimpleDialog({
  formName: "renameSequenceDialog",
  fields: [{ name: "newName",label:langFormat('10269'), isRequired: true }],
  withDialogProps: { title: langFormat('10033'), height: 190 }
});
