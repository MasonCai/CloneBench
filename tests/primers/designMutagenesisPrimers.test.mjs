// Golden tests for designMutagenesisPrimers.js.
//
// Fixture source/license: all templates are synthetic, project-authored DNA
// strings for this test file (CC0/no third-party sequence content). No REBASE,
// pLannotate, SnapGene private content, Apple font, or external primer-design
// parameter table is bundled.
//
// Expected values are hand-derived from the engine contract and fixed against
// nearestNeighborTm under default NN conditions:
// - edits are 0-based half-open on the original template;
// - the mutated primer window is emitted on the mutated template;
// - reverse primer is the reverse complement of the forward mutagenic window;
// - SNV/insertion/deletion mutate the template exactly once, and ref mismatch
//   must fail rather than producing an unverified primer.
//
// Boundary coverage: SNV, insertion, deletion, circular origin-wrapping primer
// window, reference mismatch, no-solution short template, and low-complexity
// warning signals.
import assert from "node:assert/strict";
import { test } from "node:test";

import { reverseComplement } from "../../src/features/analysis/codonTable.js";
import { nearestNeighborTm } from "../../src/features/analysis/nnTm.js";
import { designMutagenesisPrimers } from "../../src/features/primers/designMutagenesisPrimers.js";

const TEMPLATE =
  "TTGACCGTACGATCGTACGCTAGCTGACGATCGTACGCTGATGAAACCCGGGTTTAAACCCGGGAAATTTCCCGGGAAATTTCCCGGGCGATCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAAT";

const circularSlice = (seq, start, len) => {
  let out = "";
  for (let i = 0; i < len; i++) {
    out += seq[(((start + i) % seq.length) + seq.length) % seq.length];
  }
  return out;
};

const assertPairGeometry = (result) => {
  assert.equal(result.reason, undefined);
  assert.equal(result.reverse.seq, reverseComplement(result.forward.seq));
  assert.equal(result.forward.tm, nearestNeighborTm(result.forward.seq));
  assert.equal(result.reverse.tm, nearestNeighborTm(result.reverse.seq));
  assert.equal(result.forward.tm, result.reverse.tm);
  assert.equal(result.pairTmDiff, 0);
  assert.equal(result.forward.length, result.reverse.length);
  assert.equal(
    result.forward.mutationOffset +
      result.reverse.mutationOffset +
      result.forward.mutationLength,
    result.forward.length,
  );
};

test("designs a centered SNV mutagenesis primer pair with NN Tm", () => {
  const result = designMutagenesisPrimers(TEMPLATE, {
    pos: 70,
    ref: "C",
    alt: "A",
  });

  assertPairGeometry(result);
  assert.equal(result.mutation.type, "snv");
  assert.equal(result.mutation.start, 70);
  assert.equal(result.mutation.end, 71);
  assert.equal(
    result.mutatedSequence,
    `${TEMPLATE.slice(0, 70)}A${TEMPLATE.slice(71)}`,
  );
  assert.equal(result.forward.seq, "GGTTTAAACCCGGGAAATTTACCGGGAAATTTCCCGGG");
  assert.equal(result.forward.start, 50);
  assert.equal(result.forward.end, 88);
  assert.equal(result.forward.length, 38);
  assert.equal(result.forward.tm, 68.1);
  assert.equal(result.forward.gc, 50);
  assert.equal(result.forward.mutationOffset, 20);
  assert.equal(result.reverse.seq, "CCCGGGAAATTTCCCGGTAAATTTCCCGGGTTTAAACC");
  assert.equal(result.reverse.mutationOffset, 17);
  assert.ok(
    result.warnings.some((warning) => /hairpin/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("embeds an insertion and reports length-changing mutation warning", () => {
  const result = designMutagenesisPrimers(TEMPLATE, {
    pos: 64,
    insert: "GGTACC",
  });

  assertPairGeometry(result);
  assert.equal(result.mutation.type, "insertion");
  assert.equal(result.mutation.start, 64);
  assert.equal(result.mutation.end, 64);
  assert.equal(result.mutation.ref, "");
  assert.equal(result.mutation.alt, "GGTACC");
  assert.equal(result.mutatedSequence.length, TEMPLATE.length + 6);
  assert.equal(
    result.mutatedSequence,
    `${TEMPLATE.slice(0, 64)}GGTACC${TEMPLATE.slice(64)}`,
  );
  assert.equal(result.forward.seq, "GGTTTAAACCCGGGGGTACCAAATTTCCCGGGAAAT");
  assert.equal(result.forward.start, 50);
  assert.equal(result.forward.end, 86);
  assert.equal(result.forward.tm, 67.9);
  assert.equal(result.forward.gc, 50);
  assert.equal(result.forward.mutationOffset, 14);
  assert.equal(result.forward.mutationLength, 6);
  assert.ok(
    result.warnings.some((warning) => /insertion mutagenesis/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("designs across a deletion junction without retaining deleted bases", () => {
  const result = designMutagenesisPrimers(TEMPLATE, {
    start: 62,
    end: 68,
    alt: "",
  });

  assertPairGeometry(result);
  assert.equal(result.mutation.type, "deletion");
  assert.equal(result.mutation.ref, "GGAAAT");
  assert.equal(result.mutation.alt, "");
  assert.equal(result.mutatedSequence.length, TEMPLATE.length - 6);
  assert.equal(
    result.mutatedSequence,
    `${TEMPLATE.slice(0, 62)}${TEMPLATE.slice(68)}`,
  );
  assert.equal(result.forward.seq, "CCCGGGTTTAAACCCGTTCCCGGGAAATTTCC");
  assert.equal(result.forward.start, 46);
  assert.equal(result.forward.end, 78);
  assert.equal(result.forward.length, 32);
  assert.equal(result.forward.tm, 68);
  assert.equal(result.forward.gc, 56.3);
  assert.equal(result.forward.mutationOffset, 16);
  assert.equal(result.forward.mutationLength, 0);
  assert.ok(
    result.warnings.some((warning) => /deletion mutagenesis/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});

test("supports circular primer windows that wrap the origin", () => {
  const circularTemplate =
    "GGGAAATTTCCCGGGCGATCGTACGTTAGCGTACGATCGATGCTAGCTAGGCTAATTTGACCGTACGATCGTACGCTAGCTGACGATCGTACGCTGATGAAACCCGGGTTTAAACCC";
  const result = designMutagenesisPrimers(
    circularTemplate,
    { pos: 3, ref: "A", alt: "G" },
    { circular: true },
  );

  assertPairGeometry(result);
  assert.equal(result.forward.start, 106);
  assert.equal(result.forward.end, 19);
  assert.ok(result.forward.start > result.forward.end, "window crosses origin");
  assert.equal(result.forward.seq, "GGTTTAAACCCGGGGAATTTCCCGGGCGAT");
  assert.equal(
    result.forward.seq,
    circularSlice(result.mutatedSequence, 106, 30),
  );
  assert.equal(result.forward.tm, 68);
  assert.equal(result.forward.gc, 56.7);
  assert.equal(result.forward.mutationOffset, 14);
});

test("fractional mutation coordinates are rejected, not silently truncated", () => {
  // Regression: coerceInt(70.5) used to truncate to 70, so the "must be
  // integers" check passed and primers were designed for a shifted mutation.
  // A fractional coordinate must be rejected up front; integers are unchanged.
  const frac = designMutagenesisPrimers(TEMPLATE, {
    pos: 70.5,
    ref: "C",
    alt: "A",
  });
  assert.equal(frac.forward, null);
  assert.match(frac.reason, /must be integers/);

  const ok = designMutagenesisPrimers(TEMPLATE, {
    pos: 70,
    ref: "C",
    alt: "A",
  });
  assert.equal(ok.reason, undefined);
  assert.equal(ok.forward.seq, "GGTTTAAACCCGGGAAATTTACCGGGAAATTTCCCGGG");
});

test("reference mismatch and impossible windows fail with explicit reasons", () => {
  const mismatch = designMutagenesisPrimers(TEMPLATE, {
    pos: 70,
    ref: "G",
    alt: "A",
  });
  assert.equal(mismatch.forward, null);
  assert.equal(mismatch.reverse, null);
  assert.equal(mismatch.mutatedSequence, null);
  assert.match(mismatch.reason, /ref mismatch/);

  const tooShort = designMutagenesisPrimers("ACGTACGTACGT", {
    pos: 4,
    ref: "A",
    alt: "G",
  });
  assert.equal(tooShort.forward, null);
  assert.equal(tooShort.reverse, null);
  assert.match(tooShort.reason, /no mutagenic primer satisfies/);
});

test("low-complexity mutagenic primers surface warnings", () => {
  const template = "ATGC".repeat(30);
  const result = designMutagenesisPrimers(
    template,
    { pos: 50, ref: template[50], alt: "A" },
    { minGc: 20, maxGc: 80 },
  );

  assertPairGeometry(result);
  assert.equal(result.forward.seq, "CATGCATGCATGCATGCATACATGCATGCATGCATG");
  assert.equal(result.forward.tm, 68);
  assert.ok(
    result.warnings.some((warning) => /low-complexity/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
  assert.ok(
    result.warnings.some((warning) => /hairpin|self-dimer/.test(warning)),
    `warnings: ${result.warnings.join("; ")}`,
  );
});
