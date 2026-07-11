// Golden tests for the T8 circular-aware alignment engine (node --test).
// Synthetic, non-repetitive reference; reads are extracted (and mutated) from
// it at known offsets so the expected strand / coordinates / variants are
// hand-derivable. Covers the T8 acceptance: arbitrary start offset, nanopore
// indels, cross-origin coordinates, and reverse-complement reads.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  alignReadToReference,
  buildKmerIndex,
  findAnchor,
  reverseComplement,
} from "../../src/features/sequencing/circularAlign.js";

// 48 bp, deliberately non-repetitive so alignments are unambiguous.
const REF = "TGCAGTACCGTTAGCATGGCCAATTGGACCTAGCGTAATCGGATCCAA";
const N = REF.length;

// Circular substring of length `len` starting at `offset` (wraps the origin).
const circularSlice = (offset, len) => {
  let out = "";
  for (let i = 0; i < len; i++) out += REF[(offset + i) % N];
  return out;
};

test("reverseComplement is correct and normalizes", () => {
  assert.equal(reverseComplement("ATGC"), "GCAT");
  assert.equal(reverseComplement("aug c"), "GCAT"); // lowercase, U->T, strip space
});

test("perfect read at offset 0: no variants, full identity", () => {
  const read = REF.slice(0, 24);
  const a = alignReadToReference(REF, read, { circular: true });
  assert.equal(a.strand, 1);
  assert.equal(a.refStart, 0);
  assert.equal(a.crossesOrigin, false);
  assert.equal(a.variants.length, 0);
  assert.equal(a.identity, 1);
});

test("read at an arbitrary interior offset maps to that offset", () => {
  const read = REF.slice(13, 37); // 24 bp starting at 13
  const a = alignReadToReference(REF, read, { circular: true });
  assert.equal(a.strand, 1);
  assert.equal(a.refStart, 13);
  assert.equal(a.crossesOrigin, false);
  assert.equal(a.variants.length, 0);
});

test("origin-crossing read: correct start, crossesOrigin, no variants", () => {
  const offset = 40; // 8 bp before the origin, then 16 bp after -> crosses
  const read = circularSlice(offset, 24);
  const a = alignReadToReference(REF, read, { circular: true });
  assert.equal(a.strand, 1);
  assert.equal(a.refStart, 40);
  assert.equal(a.crossesOrigin, true);
  assert.equal(a.refEnd, 40 + 24); // 64 (> N): the last 16 bp wrap past 0
  assert.equal(a.variants.length, 0);
});

test("SNV is reported at the correct (origin-crossing) reference coordinate", () => {
  const offset = 42;
  const clean = circularSlice(offset, 24);
  // mutate read position 10 -> reference position (42+10) mod 48 = 4
  const mutAt = 10;
  const orig = clean[mutAt];
  const sub = orig === "A" ? "C" : "A";
  const read = clean.slice(0, mutAt) + sub + clean.slice(mutAt + 1);
  const a = alignReadToReference(REF, read, { circular: true });
  assert.equal(a.strand, 1);
  assert.equal(a.refStart, 42);
  assert.equal(a.crossesOrigin, true);
  assert.deepEqual(a.variants, [
    { type: "snv", refPos: (offset + mutAt) % N, ref: orig, read: sub },
  ]);
});

test("insertion in the read is detected", () => {
  const offset = 5;
  const clean = REF.slice(offset, offset + 24);
  const insAt = 12;
  const read = clean.slice(0, insAt) + "GGG" + clean.slice(insAt);
  const a = alignReadToReference(REF, read, { circular: true });
  assert.equal(a.strand, 1);
  assert.equal(a.refStart, 5);
  const ins = a.variants.filter((v) => v.type === "insertion");
  assert.equal(ins.length, 1);
  assert.equal(ins[0].bases, "GGG"); // affine gap groups the homopolymer-ish run
  assert.equal(ins[0].refPos, offset + insAt);
});

test("deletion (nanopore-style) in the read is detected", () => {
  const offset = 5;
  const clean = REF.slice(offset, offset + 24);
  const delAt = 12;
  const deleted = clean.slice(delAt, delAt + 2); // remove 2 bp
  const read = clean.slice(0, delAt) + clean.slice(delAt + 2);
  const a = alignReadToReference(REF, read, { circular: true });
  assert.equal(a.refStart, 5);
  const del = a.variants.filter((v) => v.type === "deletion");
  assert.equal(del.length, 1);
  assert.equal(del[0].bases, deleted);
  assert.equal(del[0].refPos, offset + delAt);
});

test("reverse-complement read aligns on the minus strand at forward coords", () => {
  const region = REF.slice(10, 34);
  const read = reverseComplement(region);
  const a = alignReadToReference(REF, read, { circular: true });
  assert.equal(a.strand, -1);
  assert.equal(a.refStart, 10);
  assert.equal(a.variants.length, 0);
});

test("linear reference never reports an origin crossing", () => {
  const read = circularSlice(40, 24); // would cross if circular
  const a = alignReadToReference(REF, read, { circular: false });
  assert.equal(a.crossesOrigin, false);
});

// --- k-mer-anchored fast path ---------------------------------------------

// Deterministic non-repetitive reference generator (seeded LCG).
const makeRef = (len, seed) => {
  let s = seed >>> 0;
  const next = () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 0xffffffff;
  };
  const bases = "ACGT";
  let out = "";
  for (let i = 0; i < len; i++) out += bases[(next() * 4) | 0];
  return out;
};
const cyc = (ref, offset, len) => {
  let out = "";
  for (let i = 0; i < len; i++) out += ref[(offset + i) % ref.length];
  return out;
};

test("buildKmerIndex maps positions and skips N-containing k-mers", () => {
  const idx = buildKmerIndex("ACGTACGT", 4);
  assert.deepEqual(idx.get("ACGT"), [0, 4]); // occurs at 0 and 4
  const withN = buildKmerIndex("ACGNTACGT", 4);
  assert.equal(withN.has("ACGN"), false); // N-containing k-mer excluded
});

test("findAnchor recovers the read's diagonal from seeds", () => {
  const ref = makeRef(3000, 11);
  const target = ref + ref;
  const index = buildKmerIndex(target, 15, 3000 + 200);
  const read = cyc(ref, 1234, 120);
  const anchor = findAnchor(index, 15, read);
  assert.ok(anchor);
  assert.equal(anchor.refStart, 1234); // exact diagonal for a clean read
});

test("anchored path == full-DP across read types on a 4kb reference", () => {
  const ref = makeRef(4000, 7);
  let s = 99 >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 0xffffffff;
  };
  const sub = (c) => (c === "A" ? "C" : "A");
  for (let t = 0; t < 40; t++) {
    const offset = (rnd() * 4000) | 0;
    const len = 80 + ((rnd() * 80) | 0);
    let read = cyc(ref, offset, len);
    const kind = t % 5;
    if (kind === 1) {
      const p = 20 + ((rnd() * (len - 40)) | 0);
      read = read.slice(0, p) + sub(read[p]) + read.slice(p + 1); // SNV
    } else if (kind === 2) {
      const p = 20 + ((rnd() * (len - 40)) | 0);
      read = read.slice(0, p) + "TT" + read.slice(p); // insertion
    } else if (kind === 3) {
      const p = 20 + ((rnd() * (len - 40)) | 0);
      read = read.slice(0, p) + read.slice(p + 2); // deletion
    } else if (kind === 4) {
      read = reverseComplement(read); // minus strand
    }
    const anchored = alignReadToReference(ref, read, {
      circular: true,
      anchorMinRef: 0, // force the anchored path
    });
    const full = alignReadToReference(ref, read, {
      circular: true,
      forceFullDP: true,
    });
    assert.deepEqual(
      anchored,
      full,
      `case ${t} (offset ${offset}, len ${len}, kind ${kind})`,
    );
  }
});

test("anchored path scales: a 200kb reference aligns without full-DP blowup", () => {
  const refLen = 200_000;
  const ref = makeRef(refLen, 3);
  const offset = refLen - 10; // origin-crossing read on a large reference
  const clean = cyc(ref, offset, 200);
  const read = clean.slice(0, 50) + sub100(clean[50]) + clean.slice(51); // one SNV
  const a = alignReadToReference(ref, read, { circular: true }); // default -> anchored
  assert.ok(a);
  assert.equal(a.refStart, offset);
  assert.equal(a.crossesOrigin, true);
  assert.equal(a.variants.length, 1);
  assert.equal(a.variants[0].type, "snv");
  assert.equal(a.variants[0].refPos, (offset + 50) % refLen);
  // The full-DP path is intentionally refused at this size (>MAX_PRODUCT cells).
  assert.throws(() =>
    alignReadToReference(ref, read, { circular: true, forceFullDP: true }),
  );
});

function sub100(c) {
  return c === "A" ? "C" : "A";
}
