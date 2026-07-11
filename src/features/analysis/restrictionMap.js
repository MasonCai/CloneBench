// Restriction-map / digest data layer (Roadmap B — map-priority; the data
// behind a "show enzymes" table and a multi-enzyme Simulate Digestion).
//
// DECOUPLED from the cut scanner: callers pass per-enzyme cut POSITIONS
// (produced elsewhere by the enzyme module), so this stays pure aggregation +
// geometry and depends only on ./digestFragments.js — not the concurrently
// edited enzyme/sequencing files. Positions follow findCutSites' convention
// (a cut between base P-1 and P).
import { digestFragments, fragmentSizes } from "./digestFragments.js";

const cleanPositions = (positions) =>
  [...new Set((positions || []).filter(Number.isFinite).map(Math.trunc))].sort(
    (a, b) => a - b,
  );

// restrictionSummary(seqLength, enzymeCuts) -> per-enzyme cut counts + the
// unique-cutter / non-cutter sets (the core of a restriction-map table).
// enzymeCuts: [{ name, positions: number[] }].
export const restrictionSummary = (seqLength, enzymeCuts) => {
  const enzymes = (enzymeCuts || []).map(({ name, positions }) => {
    const cuts = cleanPositions(positions);
    return { name, cutCount: cuts.length, positions: cuts };
  });
  // Fewest cuts first (unique cutters surface to the top), then by name.
  enzymes.sort(
    (a, b) => a.cutCount - b.cutCount || String(a.name).localeCompare(b.name),
  );
  return {
    enzymes,
    uniqueCutters: enzymes.filter((e) => e.cutCount === 1).map((e) => e.name),
    nonCutters: enzymes.filter((e) => e.cutCount === 0).map((e) => e.name),
  };
};

// digest(seqLength, enzymeCuts, selectedNames, { circular }) -> the fragments
// produced by cutting with the selected enzymes together (a virtual digest).
// selectedNames omitted = use every enzyme provided.
export const digest = (
  seqLength,
  enzymeCuts,
  selectedNames,
  { circular = false } = {},
) => {
  const selected = selectedNames
    ? new Set(selectedNames)
    : new Set((enzymeCuts || []).map((e) => e.name));
  const positions = [];
  for (const { name, positions: p } of enzymeCuts || []) {
    if (selected.has(name)) positions.push(...(p || []));
  }
  const fragments = digestFragments(seqLength, positions, { circular });
  // Derive cutCount from the fragments themselves so the reported count can
  // never contradict the geometry. digestFragments wraps positions mod len and,
  // when linear, ignores cuts at the very ends; cleanPositions did neither, so
  // counting it separately produced edge-case disagreements (e.g. a position of
  // 105 on a 100 bp sequence is one cut, not two). Linear: N cuts -> N+1
  // fragments; circular: N>=1 cuts -> N fragments, 0 cuts -> 1 uncut fragment.
  const isUncutCircle =
    fragments.length === 1 && fragments[0] && fragments[0].circular;
  const cutCount = circular
    ? isUncutCircle
      ? 0
      : fragments.length
    : Math.max(0, fragments.length - 1);
  return {
    fragments,
    sizes: fragmentSizes(seqLength, positions, { circular }),
    cutCount,
  };
};
