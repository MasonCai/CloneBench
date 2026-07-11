import { forEach } from "lodash";
import { createSelector } from "reselect";

import { CLONEBENCH_OVE_RESTRICTION_ENZYMES } from "../../features/enzymes/oveRestrictionEnzymes.js";
import {
  aliasedEnzymesByName,
  defaultEnzymesByName,
} from "../utils/restrictionEnzymeRegistry";

export default createSelector(
  () => defaultEnzymesByName,
  (state, additionalEnzymes) => {
    return additionalEnzymes;
  },
  () => localStorage.getItem("enzymeGroups"), //it should recompute if the enzyme groups change in localstorage
  (defaultEnzymesByName, additionalEnzymes) => {
    const enzymesFromGroups = {};
    forEach(window.getExistingEnzymeGroups(), (group) => {
      forEach(group, (enzymeName) => {
        const enzyme = {
          ...aliasedEnzymesByName,
          ...CLONEBENCH_OVE_RESTRICTION_ENZYMES,
          ...additionalEnzymes,
        }[enzymeName.toLowerCase()];
        if (!enzyme) {
          console.warn("ruh roh, no enzyme found for: ", enzymeName);
        } else {
          enzymesFromGroups[enzymeName.toLowerCase()] = enzyme;
        }
      });
    });
    return {
      ...defaultEnzymesByName,
      ...CLONEBENCH_OVE_RESTRICTION_ENZYMES,
      ...additionalEnzymes,
      ...enzymesFromGroups,
    };
  },
);
