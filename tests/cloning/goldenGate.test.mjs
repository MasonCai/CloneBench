// Golden tests for goldenGate.js.
//
// Fixture source/license: all parts are synthetic, hand-written Golden
// Gate/MoClo-style constructs for this file (CC0/no third-party sequence
// content). They use this repository's self-built BsaI entry from
// src/features/enzymes/restrictionEnzymes.js. No REBASE table, pLannotate
// output, SnapGene private content, Apple font, or external parameter table is
// bundled.
//
// Expected values are hand-derived from BsaI GGTCTC(1/5):
// - left inward site layout:  GGTCTC + spacer + LEFT_OVERHANG + cargo
// - right inward site layout: RIGHT_TOP + spacer + reverse-complement(BsaI)
//   where the released insert's actual right-end 5' overhang is
//   reverseComplement(RIGHT_TOP).
// - The two released 13 nt inserts ligate into a 26 bp scarless circle.
import assert from "node:assert/strict";
import { test } from "node:test";

import { length } from "../../src/features/cloning/dseq.js";
import { goldenGate } from "../../src/features/cloning/goldenGate.js";
import { findCutSites } from "../../src/features/enzymes/findCutSites.js";
import { ENZYMES } from "../../src/features/enzymes/restrictionEnzymes.js";

const BsaI = ENZYMES.find((enzyme) => enzyme.name === "BsaI");
const BSAI_RC_SITE = "GAGACC";

const bsaIPart = (leftOverhang, cargo, rightTopOverhang) =>
  BsaI.site +
  "A" +
  leftOverhang +
  cargo +
  rightTopOverhang +
  "T" +
  BSAI_RC_SITE;

test("two-part BsaI Golden Gate assembly is scarless and directional", () => {
  // Released inserts after digest:
  //   part1: left AATG, cargo CCCAAATTT, right AAGC
  //   part2: left GCTT, cargo GGGTTTAAA, right CATT
  // Compatibility:
  //   part1.right AAGC pairs with part2.left GCTT
  //   part2.right CATT pairs with part1.left AATG
  const part1 = bsaIPart("AATG", "CCCAAATTT", "GCTT");
  const part2 = bsaIPart("GCTT", "GGGTTTAAA", "AATG");

  const result = goldenGate([part1, part2], BsaI);

  assert.equal(result.reason, undefined);
  assert.deepEqual(result.order, [0, 1]);
  assert.deepEqual(result.orientations, [1, 1]);
  assert.equal(result.product.circular, true);
  assert.equal(result.product.watson, "AATGCCCAAATTTGCTTGGGTTTAAA");
  assert.equal(length(result.product), 26);
  assert.deepEqual(result.insertLengths, [13, 13]);
  assert.equal(
    length(result.product),
    result.insertLengths.reduce((sum, value) => sum + value, 0),
  );
  assert.deepEqual(result.junctions, [
    { pos: 13, leftEnzyme: "BsaI", rightEnzyme: "BsaI" },
    { pos: 0, leftEnzyme: "BsaI", rightEnzyme: "BsaI" },
  ]);
  assert.deepEqual(
    findCutSites(result.product.watson, BsaI, { circular: true }),
    [],
  );
});

test("incompatible Type IIS overhangs are rejected with a clear reason", () => {
  const part1 = bsaIPart("AATG", "CCCAAATTT", "GCTT");
  // part2.left TTTT is not reverse-complementary to part1.right AAGC.
  const incompatiblePart2 = bsaIPart("TTTT", "GGGTTTAAA", "AATG");

  const result = goldenGate([part1, incompatiblePart2], BsaI);

  assert.equal(result.product, null);
  assert.deepEqual(result.order, []);
  assert.match(result.reason, /no compatible Type IIS overhang assembly/);
});

test("released insert carrying a BsaI site is refused before assembly", () => {
  const internalSitePart = bsaIPart("AATG", "CCCGGTCTCTTT", "GCTT");
  const cleanPart = bsaIPart("GCTT", "GGGTTTAAA", "AATG");

  const result = goldenGate([internalSitePart, cleanPart], BsaI);

  assert.equal(result.product, null);
  assert.deepEqual(result.order, []);
  assert.match(result.reason, /did not release a scarless Type IIS insert/);
});
