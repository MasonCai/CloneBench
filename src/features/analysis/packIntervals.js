// Track row layout (Roadmap B / map-priority — lays out overlapping intervals,
// e.g. ORFs, search hits, features, into non-overlapping rows for a LINEAR
// track, the same packing a sequence map needs). Pure, self-contained, no deps.
//
// Greedy first-fit by start position: each interval goes in the lowest-numbered
// row whose previous interval has already ended. Intervals are half-open
// [start, end), so an interval starting exactly where another ends does NOT
// overlap and can share the row. Deterministic (stable) ordering.
//
// Circular tracks are typically rendered as single rings (no row packing), so
// this intentionally handles the linear case; circular arc-packing is a
// documented follow-up.

// packIntervals(intervals) -> { rows, items } where each item is the original
// interval with a 0-based `row` added, and `rows` is the number of rows used.
export const packIntervals = (intervals) => {
  const list = (intervals || [])
    .map((it, index) => ({ it, index }))
    .filter(
      ({ it }) => it && Number.isFinite(it.start) && Number.isFinite(it.end),
    );
  // Sort by start, then by end, then original index for a stable result.
  list.sort(
    (a, b) =>
      a.it.start - b.it.start || a.it.end - b.it.end || a.index - b.index,
  );

  const rowEnds = []; // rowEnds[r] = end coordinate of the last interval in row r
  const items = [];
  for (const { it } of list) {
    let row = rowEnds.findIndex((end) => end <= it.start);
    if (row === -1) {
      row = rowEnds.length;
      rowEnds.push(it.end);
    } else {
      rowEnds[row] = it.end;
    }
    items.push({ ...it, row });
  }
  return { rows: rowEnds.length, items };
};
