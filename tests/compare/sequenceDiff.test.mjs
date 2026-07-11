// Golden tests for sequenceDiff.js.
//
// Fixture source/license: all sequences are synthetic, hand-written examples
// for this file (CC0/no third-party sequence content). No external alignment
// database, SnapGene private content, pLannotate output, REBASE-derived data, or
// Apple font is bundled.
//
// Expected values are hand-derived from the documented edit-distance model:
// - unit-cost global alignment prefers diagonal traceback, so substitutions are
//   represented as SNVs rather than arbitrary delete+insert pairs;
// - insertions are reported before the reference coordinate where they appear;
// - deletions report the deleted reference span;
// - circular mode tries query rotations and reports the best queryRotation.
//
// Boundary coverage: identity, SNV, insertion, deletion, circular origin
// rotation, variant at circular origin, JS DP guard, normalization, and broad
// deterministic invariants.
import assert from "node:assert/strict";
import { test } from "node:test";

import { sequenceDiff } from "../../src/features/compare/sequenceDiff.js";

test("identical linear sequences have no variants and exact alignment markers", () => {
  const diff = sequenceDiff("ACGTACGT", "ACGTACGT");

  assert.equal(diff.ok, true);
  assert.equal(diff.reason, undefined);
  assert.deepEqual(diff.variants, []);
  assert.deepEqual(diff.summary, {
    referenceLength: 8,
    queryLength: 8,
    editDistance: 0,
    snvCount: 0,
    insertionCount: 0,
    deletionCount: 0,
    queryRotation: 0,
  });
  assert.deepEqual(diff.alignment, {
    reference: "ACGTACGT",
    query: "ACGTACGT",
    markers: "||||||||",
  });
});

test("single-base substitution is reported as an SNV", () => {
  const diff = sequenceDiff("ACGTACGT", "ACGAACGT");

  assert.equal(diff.ok, true);
  assert.deepEqual(diff.variants, [
    { type: "snv", pos: 3, ref: "T", alt: "A" },
  ]);
  assert.equal(diff.summary.editDistance, 1);
  assert.equal(diff.summary.snvCount, 1);
  assert.deepEqual(diff.alignment, {
    reference: "ACGTACGT",
    query: "ACGAACGT",
    markers: "|||*||||",
  });
});

test("insertion and deletion coordinates are reference-based and explicit", () => {
  const insertion = sequenceDiff("AAACCCGGG", "AAATCCCGGG");
  assert.deepEqual(insertion.variants, [
    { type: "insertion", pos: 3, ref: "", alt: "T", length: 1 },
  ]);
  assert.equal(insertion.summary.insertionCount, 1);
  assert.deepEqual(insertion.alignment, {
    reference: "AAA-CCCGGG",
    query: "AAATCCCGGG",
    markers: "||| ||||||",
  });

  const deletion = sequenceDiff("AAACCTGGG", "AAACCGGG");
  assert.deepEqual(deletion.variants, [
    { type: "deletion", pos: 5, ref: "T", alt: "", length: 1 },
  ]);
  assert.equal(deletion.summary.deletionCount, 1);
  assert.deepEqual(deletion.alignment, {
    reference: "AAACCTGGG",
    query: "AAACC-GGG",
    markers: "||||| |||",
  });
});

test("circular mode rotates query to eliminate an origin-crossing difference", () => {
  const linear = sequenceDiff("AAACCCGGGTTT", "GGGTTTAAACCC");
  assert.equal(linear.summary.editDistance, 12);
  assert.equal(linear.summary.queryRotation, 0);

  const circular = sequenceDiff("AAACCCGGGTTT", "GGGTTTAAACCC", {
    circular: true,
  });
  assert.equal(circular.ok, true);
  assert.deepEqual(circular.variants, []);
  assert.equal(circular.summary.editDistance, 0);
  assert.equal(circular.summary.queryRotation, 6);
  assert.deepEqual(circular.alignment, {
    reference: "AAACCCGGGTTT",
    query: "AAACCCGGGTTT",
    markers: "||||||||||||",
  });
});

test("circular variant at the origin is reported at reference position 0", () => {
  const diff = sequenceDiff("AAACCCGGGTTT", "GGGTTTTAACCC", {
    circular: true,
  });

  assert.equal(diff.ok, true);
  assert.equal(diff.summary.queryRotation, 6);
  assert.equal(diff.summary.editDistance, 1);
  assert.deepEqual(diff.variants, [
    { type: "snv", pos: 0, ref: "A", alt: "T" },
  ]);
  assert.deepEqual(diff.alignment, {
    reference: "AAACCCGGGTTT",
    query: "TAACCCGGGTTT",
    markers: "*|||||||||||",
  });
});

test("normalizes lowercase, RNA U, whitespace, and junk before diffing", () => {
  const diff = sequenceDiff("acg u--n", "ACGTN");

  assert.equal(diff.ok, true);
  assert.deepEqual(diff.variants, []);
  assert.equal(diff.summary.referenceLength, 5);
  assert.equal(diff.summary.queryLength, 5);
  assert.equal(diff.alignment.reference, "ACGTN");
});

test("large inputs are rejected by the JS guard instead of freezing UI", () => {
  const diff = sequenceDiff("A".repeat(50), "A".repeat(50), {
    maxCells: 100,
  });

  assert.equal(diff.ok, false);
  assert.equal(diff.alignment, null);
  assert.deepEqual(diff.variants, []);
  assert.match(diff.reason, /exceeds JS DP limit/);
  assert.equal(diff.summary.referenceLength, 50);
  assert.equal(diff.summary.queryLength, 50);
});

// Project-authored deterministic plasmid-scale fixture. The LCG sequence is
// synthetic and non-repetitive; expected SNVs and rotations are hand-derived.
const syntheticPlasmid = (length) => {
  let state = 0x1a2b3c4d;
  const bases = ["A", "C", "G", "T"];
  let sequence = "";
  for (let index = 0; index < length; index++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    sequence += bases[(state >>> 30) & 3];
  }
  return sequence;
};

test("plasmid-scale circular maps use the sparse isolated-SNV fast path", () => {
  const reference = syntheticPlasmid(1800);
  const query =
    reference.slice(0, 417) +
    (reference[417] === "A" ? "C" : "A") +
    reference.slice(418, 1309) +
    (reference[1309] === "T" ? "G" : "T") +
    reference.slice(1310);
  const diff = sequenceDiff(reference, query, {
    circular: true,
    maxCells: 100,
  });

  assert.equal(diff.ok, true);
  assert.equal(diff.summary.editDistance, 2);
  assert.deepEqual(
    diff.variants.map(({ pos, type }) => ({ pos, type })),
    [
      { pos: 417, type: "snv" },
      { pos: 1309, type: "snv" },
    ],
  );
  assert.equal(diff.warnings[0], "plasmid-scale-snv-only");
});

test("plasmid-scale fast path finds an exact circular rotation", () => {
  const reference = syntheticPlasmid(1800);
  const offset = 337;
  const query = reference.slice(offset) + reference.slice(0, offset);
  const diff = sequenceDiff(reference, query, {
    circular: true,
    maxCells: 100,
  });

  assert.equal(diff.ok, true);
  assert.equal(diff.summary.editDistance, 0);
  assert.equal(diff.summary.queryRotation, reference.length - offset);
  assert.deepEqual(diff.variants, []);
});

test("plasmid-scale fast path refuses clustered indel-like differences", () => {
  const reference = syntheticPlasmid(1800);
  const alt = (base) => (base === "A" ? "C" : "A");
  const query =
    reference.slice(0, 700) +
    alt(reference[700]) +
    alt(reference[701]) +
    reference.slice(702);
  const diff = sequenceDiff(reference, query, {
    circular: true,
    maxCells: 100,
  });

  assert.equal(diff.ok, false);
  assert.match(diff.reason, /exceeds JS DP limit/);
});

test("broad invariants: edit distance bounds and variant counts are stable", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const ref = "ACGT".repeat(8);
    const pos = seed % ref.length;
    const alt = ["A", "C", "G", "T"][(seed + 1) % 4];
    const query = ref.slice(0, pos) + alt + ref.slice(pos + 1);
    const diff = sequenceDiff(ref, query);

    assert.equal(diff.ok, true);
    assert.ok(diff.summary.editDistance >= 0);
    assert.ok(diff.summary.editDistance <= Math.max(ref.length, query.length));
    assert.equal(
      diff.summary.snvCount +
        diff.summary.insertionCount +
        diff.summary.deletionCount,
      diff.variants.length,
    );
    if (ref[pos] === alt) {
      assert.equal(diff.variants.length, 0);
    } else {
      assert.deepEqual(diff.variants, [
        { type: "snv", pos, ref: ref[pos], alt },
      ]);
    }
  }
});
