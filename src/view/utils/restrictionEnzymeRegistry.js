// ibioflow does not bundle a default restriction enzyme catalog until the data
// source and redistribution rights are verified.
export const defaultEnzymesByName = {};
export const aliasedEnzymesByName = {};
export const bundledRestrictionEnzymeDataStatus = "disabled-unknown-source";

export function getKnownRestrictionEnzymes(additionalEnzymes = {}) {
  return {
    ...additionalEnzymes
  };
}

export function getRestrictionEnzymeByName(name, additionalEnzymes = {}) {
  if (!name) return undefined;
  return getKnownRestrictionEnzymes(additionalEnzymes)[name.toLowerCase()];
}
