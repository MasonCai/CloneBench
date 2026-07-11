import { getReverseComplementSequenceString } from "@teselagen/sequence-utils";

import ENZYMES from "./restrictionEnzymes.js";

export const toOveRestrictionEnzyme = (enzyme) => ({
  name: enzyme.name,
  site: enzyme.site,
  forwardRegex: enzyme.site,
  reverseRegex: getReverseComplementSequenceString(enzyme.site),
  topSnipOffset: enzyme.cutTop,
  bottomSnipOffset: enzyme.cutBottom,
  isType2S: enzyme.cutTop > enzyme.length || enzyme.cutBottom > enzyme.length,
});

export const CLONEBENCH_OVE_RESTRICTION_ENZYMES = Object.freeze(
  Object.fromEntries(
    ENZYMES.map((enzyme) => [
      enzyme.name.toLowerCase(),
      Object.freeze(toOveRestrictionEnzyme(enzyme)),
    ]),
  ),
);

export default CLONEBENCH_OVE_RESTRICTION_ENZYMES;
