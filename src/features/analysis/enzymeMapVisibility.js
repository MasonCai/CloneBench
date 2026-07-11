export const NO_VISIBLE_ENZYME_VALUE = "__clonebench_no_visible_enzymes__";

const toHiddenSet = (hiddenNames) =>
  hiddenNames instanceof Set ? hiddenNames : new Set(hiddenNames || []);

const enzymeMatchesQuery = (enzyme, query = "") => {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return true;
  return (
    enzyme.name.toLowerCase().includes(q) ||
    enzyme.site.toLowerCase().includes(q) ||
    enzyme.overhang.toLowerCase().includes(q) ||
    String(enzyme.cutCount).includes(q) ||
    enzyme.positions.some((position) => String(position + 1).includes(q))
  );
};

const enzymeMatchesScope = (enzyme, scope = "all", resultMode = "cutters") => {
  if (resultMode !== "cutters") return true;
  if (scope === "unique") return enzyme.cutCount === 1;
  if (scope === "multi") return enzyme.cutCount > 1;
  return true;
};

const enzymeCutsOutsideSite = (enzyme) => {
  if (enzyme.cutStyle === "outside") return true;
  const length = Number(enzyme.length);
  const cutTop = Number(enzyme.cutTop);
  const cutBottom = Number(enzyme.cutBottom);
  if (!Number.isFinite(length)) return false;
  return (
    (Number.isFinite(cutTop) && (cutTop < 0 || cutTop > length)) ||
    (Number.isFinite(cutBottom) && (cutBottom < 0 || cutBottom > length))
  );
};

export const enzymeMatchesPanelSet = (
  enzyme,
  { enzymeSet = "snapgene", resultMode = "cutters" } = {},
) => {
  if (!enzyme) return false;
  if (enzymeSet === "snapgene") {
    return (
      enzyme.length >= 6 &&
      (resultMode === "noncutters" || enzyme.cutCount === 1)
    );
  }
  if (enzymeSet === "uniqueDual") {
    return (
      resultMode === "cutters" &&
      (enzyme.cutCount === 1 || enzyme.cutCount === 2)
    );
  }
  if (enzymeSet === "typeIis") return enzymeCutsOutsideSite(enzyme);
  if (enzymeSet === "blunt") return enzyme.overhang === "blunt";
  return true;
};

export const visibleEnzymesForMap = (
  restriction,
  {
    enzymeSet = "snapgene",
    hiddenNames = new Set(),
    query = "",
    resultMode = "cutters",
    scope = "all",
  } = {},
) => {
  if (!restriction || resultMode !== "cutters") return [];
  const hidden = toHiddenSet(hiddenNames);

  return (restriction.cutters || []).filter((enzyme) => {
    if (!enzymeMatchesPanelSet(enzyme, { enzymeSet, resultMode })) return false;
    if (!enzymeMatchesScope(enzyme, scope, resultMode)) return false;
    if (hidden.has(enzyme.name)) return false;
    return enzymeMatchesQuery(enzyme, query);
  });
};

export const enzymeMapVisibilitySummary = (
  restriction,
  {
    enzymeSet = "snapgene",
    hiddenNames = new Set(),
    mapLayerVisible = true,
    query = "",
    resultMode = "cutters",
    scope = "all",
    visibility = "shown",
  } = {},
) => {
  if (!restriction) {
    return {
      displayedCount: 0,
      displayedNames: [],
      hiddenCount: 0,
      mapCandidateCount: 0,
      mapCandidateNames: [],
      mapStatus: "empty",
      mapVisibleCount: 0,
      mapVisibleNames: [],
    };
  }

  const hidden = toHiddenSet(hiddenNames);
  const activeRows =
    resultMode === "noncutters"
      ? restriction.nonCutters || []
      : restriction.cutters || [];
  const displayedRows = activeRows.filter((enzyme) => {
    const isHidden = hidden.has(enzyme.name);
    if (!enzymeMatchesPanelSet(enzyme, { enzymeSet, resultMode })) return false;
    if (!enzymeMatchesScope(enzyme, scope, resultMode)) return false;
    if (visibility === "shown" && isHidden) return false;
    if (visibility === "hidden" && !isHidden) return false;
    return enzymeMatchesQuery(enzyme, query);
  });
  const mapCandidateRows = visibleEnzymesForMap(restriction, {
    enzymeSet,
    hiddenNames: hidden,
    query,
    resultMode,
    scope,
  }).filter((enzyme) => enzyme.cutCount > 0);
  const mapVisibleRows = mapLayerVisible ? mapCandidateRows : [];
  const mapStatus =
    resultMode !== "cutters"
      ? "notApplicable"
      : !mapLayerVisible
        ? "layerOff"
        : mapCandidateRows.length > 0
          ? "visible"
          : "empty";

  return {
    displayedCount: displayedRows.length,
    displayedNames: displayedRows.map((enzyme) => enzyme.name),
    hiddenCount: activeRows.filter((enzyme) => hidden.has(enzyme.name)).length,
    mapCandidateCount: mapCandidateRows.length,
    mapCandidateNames: mapCandidateRows.map((enzyme) => enzyme.name),
    mapStatus,
    mapVisibleCount: mapVisibleRows.length,
    mapVisibleNames: mapVisibleRows.map((enzyme) => enzyme.name),
  };
};

export const enzymeMapFilterOptions = (restriction, options = {}) => {
  const visibleNames = Array.from(
    new Set(
      visibleEnzymesForMap(restriction, options)
        .filter((enzyme) => enzyme.cutCount > 0)
        .map((enzyme) => enzyme.name),
    ),
  );

  if (visibleNames.length === 0) {
    return [
      {
        label: options.emptyLabel || "No matching enzymes",
        value: NO_VISIBLE_ENZYME_VALUE,
      },
    ];
  }

  return visibleNames.map((name) => ({
    label: name,
    value: name.toLowerCase(),
  }));
};
