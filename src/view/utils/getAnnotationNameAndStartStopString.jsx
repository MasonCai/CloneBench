import { upperFirst } from "lodash";
import { getSingular } from "./annotationTypes";
import { langFormat } from "../../lang";

export default function getAnnotationNameAndStartStopString(
  {
    name,
    start,
    end,
    type,
    message,
    annotationTypePlural,
    overlapsSelf,
    isWrappedAddon
  },
  { startText, isProtein, readOnly } = {}
) {
  const typeToUse = (() => {
    if (annotationTypePlural) {
      const singularKey = getSingular(annotationTypePlural);
      if (singularKey === "cutsite") {
        return (
          langFormat("editor.annotation.cutSite") +
          (annotationTypePlural === "features" ? ` (${type})` : "")
        );
      }
      if (singularKey === "orf") {
        return (
          "ORF" + (annotationTypePlural === "features" ? ` (${type})` : "")
        );
      }
      const annotationLabels = {
        feature: langFormat("editor.annotation.feature"),
        part: langFormat("editor.annotation.part"),
        primer: langFormat("editor.annotation.primer"),
        translation: langFormat("editor.annotation.translation")
      };
      return (
        (annotationLabels[singularKey] || upperFirst(singularKey)) +
        (annotationTypePlural === "features" ? ` (${type})` : "")
      );
    }
    return "";
  })();

  if (isWrappedAddon) {
    const oldEnd = end;
    end = start - 1;
    start = oldEnd + 1;
  }
  return `${startText ? startText : ""} ${typeToUse ? typeToUse + " -" : ""} ${
    name ? name : ""
  } - ${langFormat('10201')}: ${isProtein ? (start + 3) / 3 : start + 1} ${langFormat('10202')}: ${
    isProtein ? (end + 1) / 3 : end + 1
  } ${overlapsSelf ? langFormat("editor.annotation.overlapsSelf") + " " : ""}${message ? "\n" + message : ""} ${
    readOnly
      ? ""
      : annotationTypePlural === "cutsites"
      ? `

 ${langFormat("editor.annotation.cutsiteClickTop")}
 ${langFormat("editor.annotation.cutsiteClickBottom")}
 ${langFormat("editor.annotation.cutsiteClickRange")}`
      : `

${langFormat("editor.annotation.jumpInstruction")}
${langFormat("editor.annotation.editInstruction")}`
  }`;
}
