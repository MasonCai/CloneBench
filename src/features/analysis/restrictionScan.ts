// Shared restriction-site scan: run the curated ENZYMES dataset over a sequence
// (findCutSites) and aggregate (restrictionSummary) into the cutters table that
// powers both the Analysis dialog and the editor side-panel's Enzymes tab.
import { findCutSites } from "../enzymes/findCutSites.js";
import ENZYMES from "../enzymes/restrictionEnzymes.js";
import { restrictionSummary } from "./restrictionMap.js";
import {
  enrichRestrictionRows,
  splitRestrictionRows,
} from "./restrictionScanRows.js";

type Enzyme = {
  name: string;
  site: string;
  cutTop: number;
  cutBottom: number;
  overhang: string;
  length: number;
};

export type EnzymeRow = {
  name: string;
  cutCount: number;
  cutStyle: "inside" | "outside";
  cutTop: number;
  cutBottom: number;
  length: number;
  overhang: string;
  positions: number[];
  site: string;
};

export type Restriction = {
  circular: boolean;
  sequenceLength: number;
  cutters: EnzymeRow[]; // enzymes that cut >=1x, fewest cuts first
  nonCutters: EnzymeRow[]; // enzymes that do not cut this sequence
  cutterCount: number;
  uniqueCount: number; // enzymes cutting exactly once
  nonCutterCount: number;
};

// A scan is the heaviest analysis (one pass per enzyme); skip it above this size
// so the dialog/panel stay snappy on very large sequences.
export const RESTRICTION_MAX_BP = 60000;

// 1-based, comma-separated cut positions, capped so a frequent cutter stays
// readable.
export const formatPositions = (positions: number[]): string => {
  const ps = positions.map((p) => p + 1);
  return ps.length <= 6 ? ps.join(", ") : `${ps.slice(0, 6).join(", ")}, …`;
};

export const restrictionScan = (
  seq: string,
  circular: boolean,
): Restriction | null => {
  if (!seq || seq.length > RESTRICTION_MAX_BP) return null;
  const enzymeCuts = (ENZYMES as Enzyme[]).map((e) => ({
    name: e.name,
    positions: findCutSites(seq, e, { circular }) as number[],
  }));
  const summary = restrictionSummary(seq.length, enzymeCuts) as {
    enzymes: Array<Pick<EnzymeRow, "cutCount" | "name" | "positions">>;
    uniqueCutters: string[];
    nonCutters: string[];
  };
  const enzymeRows = enrichRestrictionRows(
    summary.enzymes,
    ENZYMES as Enzyme[],
  ) as EnzymeRow[];
  const { cutters, nonCutters } = splitRestrictionRows(enzymeRows) as {
    cutters: EnzymeRow[];
    nonCutters: EnzymeRow[];
  };
  return {
    circular,
    sequenceLength: seq.length,
    cutters,
    nonCutters,
    cutterCount: cutters.length,
    uniqueCount: summary.uniqueCutters.length,
    nonCutterCount: nonCutters.length,
  };
};
