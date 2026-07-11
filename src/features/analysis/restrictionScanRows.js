// Restriction scan row enrichment.
//
// restrictionSummary only knows `{ name, positions, cutCount }`. The editor and
// tools also need enzyme metadata (site, cut geometry, overhang) without
// re-scanning or reaching into the enzyme table from UI code.

const FALLBACK_ENZYME_META = Object.freeze({
  cutBottom: 0,
  cutStyle: "inside",
  cutTop: 0,
  length: 0,
  overhang: "",
  site: "",
});

export const restrictionCutStyle = (enzyme = {}) =>
  enzyme.cutTop > enzyme.length || enzyme.cutBottom > enzyme.length
    ? "outside"
    : "inside";

export const enzymeMetadataByName = (enzymes = []) =>
  new Map(
    enzymes.map((enzyme) => [
      enzyme.name,
      {
        cutBottom: enzyme.cutBottom,
        cutStyle: restrictionCutStyle(enzyme),
        cutTop: enzyme.cutTop,
        length: enzyme.length,
        overhang: enzyme.overhang,
        site: enzyme.site,
      },
    ]),
  );

export const enrichRestrictionRows = (summaryRows = [], enzymes = []) => {
  const metaByName = enzymeMetadataByName(enzymes);
  return summaryRows.map((row) => ({
    ...row,
    ...(metaByName.get(row.name) ?? FALLBACK_ENZYME_META),
  }));
};

export const splitRestrictionRows = (rows = []) => ({
  cutters: rows.filter((row) => row.cutCount > 0),
  nonCutters: rows.filter((row) => row.cutCount === 0),
});
