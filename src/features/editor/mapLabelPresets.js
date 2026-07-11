import {
  enzymeMapFilterOptions,
  NO_VISIBLE_ENZYME_VALUE,
} from "../analysis/enzymeMapVisibility.js";

export const MAP_LABEL_PRESETS = Object.freeze([
  "key_features",
  "unique_cuts",
  "all_enzymes",
  "selected_only",
]);

const noEnzymes = (emptyLabel) =>
  Object.freeze([
    Object.freeze({
      label: emptyLabel || "No selected enzymes",
      value: NO_VISIBLE_ENZYME_VALUE,
    }),
  ]);

export const buildMapLabelPreset = ({
  currentEnzymeOptions = [],
  emptyLabel,
  preset = "unique_cuts",
  restriction,
  selectedNames = [],
} = {}) => {
  const normalizedPreset = MAP_LABEL_PRESETS.includes(preset)
    ? preset
    : "unique_cuts";
  let enzymeOptions;
  if (normalizedPreset === "key_features") {
    enzymeOptions = currentEnzymeOptions;
  } else if (normalizedPreset === "unique_cuts") {
    enzymeOptions = enzymeMapFilterOptions(restriction, {
      emptyLabel,
      enzymeSet: "all",
      resultMode: "cutters",
      scope: "unique",
    });
  } else if (normalizedPreset === "all_enzymes") {
    enzymeOptions = enzymeMapFilterOptions(restriction, {
      emptyLabel,
      enzymeSet: "all",
      resultMode: "cutters",
      scope: "all",
    });
  } else {
    const available = new Set(
      (restriction?.cutters ?? [])
        .filter((enzyme) => enzyme.cutCount > 0)
        .map((enzyme) => enzyme.name),
    );
    enzymeOptions = Array.from(new Set(selectedNames))
      .filter((name) => available.has(name))
      .map((name) => Object.freeze({ label: name, value: name.toLowerCase() }));
    if (!enzymeOptions.length) enzymeOptions = noEnzymes(emptyLabel);
  }

  const featureLabels = normalizedPreset === "key_features";
  return Object.freeze({
    enzymeOptions: Object.freeze([...enzymeOptions]),
    labelVisibility: Object.freeze({
      cutsites: !featureLabels,
      features: featureLabels,
      parts: featureLabels,
      primers: featureLabels,
    }),
    preset: normalizedPreset,
  });
};
