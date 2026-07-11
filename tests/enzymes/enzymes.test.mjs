// Golden tests for the self-built restriction-enzyme dataset + site scanner.
//
// Every EXPECTED value here was derived BY HAND (plain string indexing on
// paper), independently of findCutSites' own logic, so the test is a real
// oracle rather than a mirror of the implementation. Covers the four acceptance
// cases: EcoRI on a plasmid-like string, a palindromic single cut, a circular
// origin-spanning site, and an absent site -> [].
import assert from "node:assert/strict";
import { test } from "node:test";

import { findCutSites } from "../../src/features/enzymes/findCutSites.js";
import { ENZYMES } from "../../src/features/enzymes/restrictionEnzymes.js";

const byName = (name) => {
  const e = ENZYMES.find((x) => x.name === name);
  if (!e) throw new Error(`enzyme ${name} missing from dataset`);
  return e;
};

// A plasmid-like sequence with two EcoRI sites, one BamHI, one HindIII, no NotI.
//   index: 0         1         2         3
//          0123456789012345678901234567890123456789
const PLASMID = "ATGCGAATTCGGTACCAAGCTTGGATCCAAGAATTCTTT";

test("dataset is a curated batch of >=30 common enzymes, well-formed", () => {
  assert.ok(
    ENZYMES.length >= 30,
    `expected >=30 enzymes, got ${ENZYMES.length}`,
  );
  for (const e of ENZYMES) {
    assert.equal(typeof e.name, "string");
    assert.match(e.site, /^[ACGTRYSWKMBDHVN]+$/, `bad site for ${e.name}`);
    assert.equal(e.length, e.site.length, `length mismatch for ${e.name}`);
    assert.ok(
      ["5'", "3'", "blunt"].includes(e.overhang),
      `bad overhang ${e.name}`,
    );
    // Cut offsets are non-negative. Orthodox (Type IIP-style) enzymes cut
    // WITHIN the site (offset <= length); Type IIS enzymes cut a short, fixed
    // distance DOWNSTREAM of the site (offset > length) — both are valid.
    assert.ok(e.cutTop >= 0, `cutTop non-negative ${e.name}`);
    assert.ok(e.cutBottom >= 0, `cutBottom non-negative ${e.name}`);
    // Cuts never sit absurdly far away (sanity bound: within the site or a few
    // bases past it, well under twice the site length for these Type IIS cases).
    assert.ok(
      e.cutTop <= e.length * 2 && e.cutBottom <= e.length * 2,
      `cut offsets within sane bound ${e.name}`,
    );
    // Overhang kind agrees with the top/bottom geometry.
    if (e.overhang === "blunt")
      assert.equal(e.cutTop, e.cutBottom, `blunt ${e.name}`);
    if (e.overhang === "5'")
      assert.ok(e.cutBottom > e.cutTop, `5' overhang ${e.name}`);
    if (e.overhang === "3'")
      assert.ok(e.cutBottom < e.cutTop, `3' overhang ${e.name}`);
  }
});

test("canonical sites match textbook facts (spot-check)", () => {
  assert.equal(byName("EcoRI").site, "GAATTC");
  assert.equal(byName("EcoRI").cutTop, 1); // G^AATTC
  assert.equal(byName("BamHI").site, "GGATCC");
  assert.equal(byName("HindIII").site, "AAGCTT");
  assert.equal(byName("NotI").site, "GCGGCCGC");
  assert.equal(byName("NotI").cutTop, 2); // GC^GGCCGC
  assert.equal(byName("EcoRV").site, "GATATC");
  assert.equal(byName("EcoRV").overhang, "blunt");
  assert.equal(byName("EcoRV").cutTop, 3); // GAT^ATC
});

test("EcoRI cuts a plasmid-like string at the hand-verified indices", () => {
  // GAATTC occurs at string indices 4 and 30; cut is after G -> +1 -> 5 and 31.
  const cuts = findCutSites(PLASMID, byName("EcoRI"));
  assert.deepEqual(cuts, [5, 31]);
});

test("a palindromic site reports one cut at the expected index", () => {
  // BamHI GGATCC occurs once (start 22); G^GATCC -> cut at 23. One match, one cut.
  const bam = findCutSites(PLASMID, byName("BamHI"));
  assert.deepEqual(bam, [23]);
  // HindIII AAGCTT once (start 16); A^AGCTT -> cut at 17.
  const hind = findCutSites(PLASMID, byName("HindIII"));
  assert.deepEqual(hind, [17]);
});

test("an absent site returns []", () => {
  // NotI GCGGCCGC does not occur in PLASMID.
  assert.deepEqual(findCutSites(PLASMID, byName("NotI")), []);
});

test("a circular site spanning the origin is found", () => {
  // 32 bp; tail is "GAA", head is "TTC", so EcoRI GAATTC straddles the join.
  // The wrap match starts at index 29; cut = (29 + 1) % 32 = 30.
  const CIRC = "TTCAAACCCGGGTTTAAAGGGCCCAAATGGAA";
  assert.equal(CIRC.length, 32);
  // Linear scan finds nothing (the site only exists across the origin)...
  assert.deepEqual(
    findCutSites(CIRC, byName("EcoRI"), { circular: false }),
    [],
  );
  // ...but the circular scan finds the wrapped cut.
  assert.deepEqual(findCutSites(CIRC, byName("EcoRI"), { circular: true }), [
    30,
  ]);
});

test("circular scan still finds an ordinary interior palindromic cut", () => {
  // SmaI CCCGGG sits at start 6 in CIRC; blunt CCC^GGG -> cut at 9.
  const CIRC = "TTCAAACCCGGGTTTAAAGGGCCCAAATGGAA";
  assert.deepEqual(findCutSites(CIRC, byName("SmaI"), { circular: true }), [9]);
});

test("non-palindromic enzyme: forward and reverse-strand sites both cut", () => {
  // Synthetic asymmetric enzyme to exercise the reverse-strand scan, which the
  // (all-palindromic) canonical table can't reach. Site GACTC, rc = GAGTC.
  // cutTop = 1, cutBottom = 4 (a 5' overhang). Expected, hand-derived:
  //   forward GACTC at index 2 -> cut at 2 + 1 = 3
  //   reverse GAGTC at index 12 -> top-strand cut at 12 + (5 - 4) = 13
  const TEST_ENZYME = {
    name: "TestI",
    site: "GACTC",
    cutTop: 1,
    cutBottom: 4,
    overhang: "5'",
    length: 5,
  };
  const SEQ = "TTGACTCAATTTGAGTCGG";
  assert.deepEqual(findCutSites(SEQ, TEST_ENZYME), [3, 13]);
});

test("IUPAC ambiguity codes in a site match the right bases", () => {
  // Synthetic enzyme with an N in the site: GANTC matches GAATC/GACTC/GAGTC/GATTC.
  // Palindrome? rc(GANTC) = GANTC -> yes, so only the forward scan runs.
  const AMBIG = {
    name: "AmbigI",
    site: "GANTC",
    cutTop: 2,
    cutBottom: 3,
    overhang: "5'",
    length: 5,
  };
  // Two distinct concrete sites present: GAATC (start 1) and GACTC (start 8).
  //         0123456789...
  const SEQ = "AGAATCAAGACTCAA";
  // cut = start + 2 -> 1+2=3 and 8+2=10.
  assert.deepEqual(findCutSites(SEQ, AMBIG), [3, 10]);
});

test("Type IIS enzymes have cut offsets OUTSIDE the recognition site", () => {
  // The defining feature of Type IIS: cutTop and cutBottom both fall past the
  // recognition site (offset >= site length), unlike the orthodox enzymes whose
  // cuts lie within the site.
  for (const name of ["BsaI", "BsmBI", "Esp3I", "BbsI", "BpiI", "SapI"]) {
    const e = byName(name);
    assert.ok(e.cutTop >= e.length, `${name} cutTop should be outside site`);
    assert.ok(
      e.cutBottom >= e.length,
      `${name} cutBottom should be outside site`,
    );
    assert.equal(e.overhang, "5'", `${name} leaves a 5' overhang`);
  }
  // Overhang widths: BsaI/BsmBI/BbsI = 4 nt; SapI = 3 nt.
  assert.equal(byName("BsaI").cutBottom - byName("BsaI").cutTop, 4);
  assert.equal(byName("BsmBI").cutBottom - byName("BsmBI").cutTop, 4);
  assert.equal(byName("BbsI").cutBottom - byName("BbsI").cutTop, 4);
  assert.equal(byName("SapI").cutBottom - byName("SapI").cutTop, 3);
  // Exact canonical geometry, hand-derived (length + downstream offset):
  assert.deepEqual(
    [byName("BsaI").cutTop, byName("BsaI").cutBottom],
    [7, 11], // GGTCTC(1/5): 6+1, 6+5
  );
  assert.deepEqual(
    [byName("BbsI").cutTop, byName("BbsI").cutBottom],
    [8, 12], // GAAGAC(2/6): 6+2, 6+6
  );
  assert.deepEqual(
    [byName("SapI").cutTop, byName("SapI").cutBottom],
    [8, 11], // GCTCTTC(1/4): 7+1, 7+4
  );
});

test("BsaI (Type IIS) cuts downstream on BOTH strands, hand-derived", () => {
  // BsaI GGTCTC: cutTop = 7, cutBottom = 11, length L = 6, rc(GGTCTC) = GAGACC.
  // findCutSites: forward cut at i + cutTop; reverse-strand match of GAGACC at
  // index j gives a TOP-strand cut at j + (L - cutBottom) = j + (6 - 11) = j - 5.
  //   index: 0         1         2         3
  //          0123456789012345678901234567890123456789
  const SEQ = "AAAAAGGTCTCAAAAAAAAAGAGACCAAAAAAAAAAAAAA";
  //                ^GGTCTC at 5        ^GAGACC at 20
  // forward: GGTCTC at 5 -> cut at 5 + 7 = 12
  // reverse: GAGACC at 20 -> cut at 20 - 5 = 15
  assert.deepEqual(findCutSites(SEQ, byName("BsaI")), [12, 15]);
});

test("SapI (Type IIS, 3-nt overhang) cuts downstream on BOTH strands", () => {
  // SapI GCTCTTC: cutTop = 8, cutBottom = 11, L = 7, rc(GCTCTTC) = GAAGAGC.
  // reverse cut = j + (7 - 11) = j - 4.
  //          0123456789012345678901234567890123456789
  const SEQ = "AAAAAGCTCTTCAAAAAAAAAAGAAGAGCAAAAAAAAAAA";
  //                ^GCTCTTC at 5      ^GAAGAGC at 22
  // forward: 5 + 8 = 13 ; reverse: 22 - 4 = 18
  assert.deepEqual(findCutSites(SEQ, byName("SapI")), [13, 18]);
});

test("BbsI (Type IIS) cuts downstream on BOTH strands, hand-derived", () => {
  // BbsI GAAGAC: cutTop = 8, cutBottom = 12, L = 6, rc(GAAGAC) = GTCTTC.
  // reverse cut = j + (6 - 12) = j - 6.
  //          0123456789012345678901234567890123456789
  const SEQ = "AAAAAGAAGACAAAAAAAAAAAGTCTTCAAAAAAAAAAAA";
  //                ^GAAGAC at 5       ^GTCTTC at 22
  // forward: 5 + 8 = 13 ; reverse: 22 - 6 = 16
  assert.deepEqual(findCutSites(SEQ, byName("BbsI")), [13, 16]);
});

test("Type IIS cut off a LINEAR terminus is dropped, but wraps when circular", () => {
  // Regression: findCutSites used to apply `% n` unconditionally, so a Type IIS
  // cut whose bond index fell past the end of a LINEAR molecule was wrapped to a
  // phantom interior position instead of being dropped (fabricating cut sites for
  // Golden Gate on linear fragments — the normal Golden Gate case).
  //
  // BsaI GGTCTC, cutTop = 7 (cut 1 nt past the 6-bp site on the top strand).
  //          0123456789
  const FWD = "AAAAGGTCTC"; // GGTCTC at index 4 -> forward cut at 4 + 7 = 11
  assert.equal(FWD.length, 10);
  // Linear: the cut at 11 is off the 3' end (n = 10) and must NOT appear.
  assert.deepEqual(findCutSites(FWD, byName("BsaI"), { circular: false }), []);
  // Circular: 11 folds to 11 % 10 = 1 — a real cut on a 10-bp circle.
  assert.deepEqual(findCutSites(FWD, byName("BsaI"), { circular: true }), [1]);

  // Same story on the reverse strand near the 5' end. rc(GGTCTC) = GAGACC, and a
  // reverse match at index j gives a top-strand cut at j + (6 - 11) = j - 5.
  const REV = "GAGACCAAAAAAAAAA"; // GAGACC at index 0 -> cut at 0 - 5 = -5
  assert.equal(REV.length, 16);
  // Linear: the cut at -5 is off the 5' end and must NOT appear.
  assert.deepEqual(findCutSites(REV, byName("BsaI"), { circular: false }), []);
  // Circular: -5 folds to 11 — a real cut on a 16-bp circle.
  assert.deepEqual(findCutSites(REV, byName("BsaI"), { circular: true }), [11]);
});

test("lowercase / U / whitespace input is normalized before scanning", () => {
  // normalizeSeq upcases, maps U->T, strips non-ACGT. EcoRI site survives.
  const cuts = findCutSites("atg cgaa uuc", byName("EcoRI"));
  // "atg cgaa uuc" -> "ATGCGAATTC"; GAATTC at index 4 -> cut at 5.
  assert.deepEqual(cuts, [5]);
});
