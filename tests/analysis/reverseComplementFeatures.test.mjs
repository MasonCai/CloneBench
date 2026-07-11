// Golden tests for reverse-complement with feature/strand flip (node --test).
import assert from "node:assert/strict";
import { test } from "node:test";

import { reverseComplementWithFeatures } from "../../src/features/analysis/reverseComplementFeatures.js";

test("sequence is reverse-complemented; features mirror + strand flips", () => {
  // rc("ATGCAAATTT") = "AAATTTGCAT"; feature [2,5) "GCA" -> [5,8) "TGC" on rc
  const r = reverseComplementWithFeatures("ATGCAAATTT", [
    { start: 2, end: 5, strand: 1, name: "f" },
  ]);
  assert.equal(r.sequence, "AAATTTGCAT");
  assert.deepEqual(
    r.features.map((f) => [f.name, f.start, f.end, f.strand]),
    [["f", 5, 8, -1]],
  );
});

test("a minus-strand feature flips to plus; coordinates mirror on length n", () => {
  // n = 10; [0,3) strand -1 -> [7,10) strand 1
  const r = reverseComplementWithFeatures("AAAAAAAAAA", [
    { start: 0, end: 3, strand: -1 },
  ]);
  assert.deepEqual(
    r.features.map((f) => [f.start, f.end, f.strand]),
    [[7, 10, 1]],
  );
});

test("an origin-crossing (start > end) feature is remapped, not dropped", () => {
  // Regression: reverse-complementing a circular plasmid must preserve features
  // that wrap the origin (start > end), not silently lose them.
  // seq "ATGCAAATTT" (n=10); feature [8,3) wraps the origin covering positions
  // 8,9,0,1,2 = "TTATG". The [n-end, n-start) formula maps it to [7,2) (which
  // also wraps), and rc("AAATTTGCAT")[7,8,9,0,1] = "CATAA" = revcomp("TTATG").
  const r = reverseComplementWithFeatures("ATGCAAATTT", [
    { start: 8, end: 3, strand: 1, name: "cross" },
  ]);
  assert.equal(r.sequence, "AAATTTGCAT");
  assert.deepEqual(
    r.features.map((f) => [f.name, f.start, f.end, f.strand]),
    [["cross", 7, 2, -1]],
  );
  // The mapped interval still wraps the origin (start > end).
  assert.ok(r.features[0].start > r.features[0].end, "remapped feature wraps");
});
