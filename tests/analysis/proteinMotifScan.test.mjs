// Golden tests for proteinMotifScan.js.
//
// Fixture source/license: all proteins and motif definitions are synthetic
// project-authored strings for this test file (CC0/no third-party sequence or
// motif database content). No PROSITE/Pfam/InterPro/domain table, vendor
// annotation data, SnapGene private content, REBASE data, pLannotate output, or
// Apple font is bundled.
//
// Expected values are hand-derived from the documented caller-supplied motif
// grammar:
// - exact residues match themselves;
// - X matches any standard amino acid but not stops/unknowns;
// - [ST] is an allowed class and {P} is a disallowed class;
// - repeats expand to one-residue token repeats;
// - allowOverlap:false advances by the longest hit at a start.
import assert from "node:assert/strict";
import { test } from "node:test";

import { scanProteinMotifs } from "../../src/features/analysis/proteinMotifScan.js";

const PROTEIN = "MAANQSTGGNPTTACDCGGHHPQSTAAACDCD";

test("scans exact, wildcard, allowed-class, denied-class, and fixed-repeat motifs", () => {
  const result = scanProteinMotifs(PROTEIN, [
    {
      id: "glyco-like",
      name: "Synthetic glyco-like",
      pattern: "N-{P}-[ST]-{P}",
    },
    { id: "cxc", name: "C x C", pattern: "C-X-C" },
    { id: "hhp", name: "HH then P", pattern: "H(2)-P" },
  ]);

  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.summary, {
    proteinLength: 32,
    motifCount: 3,
    validMotifCount: 3,
    invalidMotifCount: 0,
    matchCount: 4,
  });
  assert.deepEqual(
    result.matches.map((match) => [
      match.motifId,
      match.start,
      match.end,
      match.sequence,
    ]),
    [
      ["glyco-like", 3, 7, "NQST"],
      ["cxc", 14, 17, "CDC"],
      ["hhp", 19, 22, "HHP"],
      ["cxc", 28, 31, "CDC"],
    ],
  );
});

test("supports variable repeats and overlapping control", () => {
  const overlapping = scanProteinMotifs("AAAAC", [
    { id: "a2c", pattern: "A(2,3)-C" },
  ]);
  assert.equal(overlapping.ok, true, overlapping.reason);
  assert.deepEqual(
    overlapping.matches.map((match) => [
      match.start,
      match.end,
      match.sequence,
    ]),
    [
      [1, 5, "AAAC"],
      [2, 5, "AAC"],
    ],
  );

  const nonOverlapping = scanProteinMotifs(
    "AAAA",
    [{ id: "aa", pattern: "A(2)" }],
    { allowOverlap: false },
  );
  assert.deepEqual(
    nonOverlapping.matches.map((match) => [match.start, match.end]),
    [
      [0, 2],
      [2, 4],
    ],
  );
});

test("normalizes separators and prevents X from matching stops or unsupported residues", () => {
  const result = scanProteinMotifs("AC*DXC", [{ id: "cxc", pattern: "C-X-C" }]);

  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(result.matches, []);

  const spaced = scanProteinMotifs("A C D C", [
    { id: "spaced", pattern: "C x C" },
  ]);
  assert.deepEqual(
    spaced.matches.map((match) => match.sequence),
    ["CDC"],
  );
});

test("invalid caller motifs are ignored with warnings while valid motifs still scan", () => {
  const result = scanProteinMotifs(PROTEIN, [
    { id: "bad-class", pattern: "N-[ST" },
    { id: "bad-repeat", pattern: "A(3,2)" },
    { id: "ok", pattern: "P-Q-S" },
  ]);

  assert.equal(result.ok, true, result.reason);
  assert.equal(result.summary.motifCount, 3);
  assert.equal(result.summary.validMotifCount, 1);
  assert.equal(result.summary.invalidMotifCount, 2);
  assert.deepEqual(result.warnings, [
    "bad-class: missing ]",
    "bad-repeat: invalid repeat (3,2)",
  ]);
  assert.deepEqual(
    result.matches.map((match) => [
      match.motifId,
      match.start,
      match.end,
      match.sequence,
    ]),
    [["ok", 21, 24, "PQS"]],
  );
});

test("returns explicit reasons for empty protein or no valid motifs", () => {
  const emptyProtein = scanProteinMotifs(" --- ", [{ id: "x", pattern: "A" }]);
  assert.equal(emptyProtein.ok, false);
  assert.match(emptyProtein.reason, /protein sequence is empty/);

  const noMotifs = scanProteinMotifs("ACDE", [{ id: "bad", pattern: "[" }]);
  assert.equal(noMotifs.ok, false);
  assert.match(noMotifs.reason, /at least one valid motif/);
  assert.deepEqual(noMotifs.warnings, ["bad: missing ]"]);

  const repeatTooLarge = scanProteinMotifs("AAAA", [
    { id: "big", pattern: "A(21)" },
  ]);
  assert.equal(repeatTooLarge.ok, false);
  assert.match(repeatTooLarge.reason, /valid motif/);
  assert.deepEqual(repeatTooLarge.warnings, [
    "big: repeat (21) exceeds maxRepeat 20",
  ]);
});
