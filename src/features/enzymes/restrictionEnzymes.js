// Self-built restriction-enzyme dataset (ROADMAP §4 decision 3: "酶数据源先自行
//构建一批" — build a curated batch ourselves, avoiding REBASE/GPL data).
//
// This is a small, hand-curated table of COMMON cloning enzymes whose
// recognition sites and cut positions are textbook-canonical (taught in every
// molecular-biology course and printed on every vendor tube label). It carries
// NO REBASE-derived content: each entry below was written from well-known
// canonical biochemistry, not copied from a database file. Provenance/license
// is recorded in docs/compliance/DATA_SOURCES.md before bundling.
//
// Geometry of each entry (all offsets are 0-based, measured from the START of
// the recognition site, reading 5'->3' on the TOP strand):
//   - `site`     : IUPAC recognition sequence, 5'->3', top strand.
//   - `cutTop`   : index of the phosphodiester bond cut on the TOP strand,
//                  i.e. the cut falls between base (cutTop-1) and base cutTop.
//                  Example EcoRI G^AATTC -> the cut is after the first base ->
//                  cutTop = 1.
//   - `cutBottom`: the corresponding cut index on the BOTTOM strand, expressed
//                  in the SAME top-strand coordinate frame (distance from the
//                  site start). For a 5' overhang cutBottom > cutTop; for a 3'
//                  overhang cutBottom < cutTop; for a blunt cutter they are
//                  equal. Example EcoRI: bottom strand is cut after C, i.e.
//                  G A A T T C
//                  --------^---  (top cut at 1)
//                  ----^-------  (bottom cut at 5) -> 4 nt 5' overhang AATT.
//   - `overhang` : "5'" | "3'" | "blunt" — the kind of end produced.
//   - `length`   : site length (== site.length; stored for convenience).
//
// Palindromic sites (the common case here) need only the top-strand offsets;
// findCutSites derives the bottom-strand cut from cutBottom directly. Only
// enzymes whose canonical geometry is beyond doubt are included; anything
// uncertain is deliberately omitted (per the "be exact and conservative" rule).

const enzyme = (name, site, cutTop, cutBottom, overhang) =>
  Object.freeze({
    name,
    site,
    cutTop,
    cutBottom,
    overhang,
    length: site.length,
  });

export const ENZYMES = Object.freeze([
  // --- 6-cutters, 5' overhang -------------------------------------------------
  enzyme("EcoRI", "GAATTC", 1, 5, "5'"), //  G^AATT_C
  enzyme("BamHI", "GGATCC", 1, 5, "5'"), //  G^GATC_C
  enzyme("HindIII", "AAGCTT", 1, 5, "5'"), //  A^AGCT_T
  enzyme("XhoI", "CTCGAG", 1, 5, "5'"), //  C^TCGA_G
  enzyme("SalI", "GTCGAC", 1, 5, "5'"), //  G^TCGA_C
  enzyme("XbaI", "TCTAGA", 1, 5, "5'"), //  T^CTAG_A
  enzyme("SpeI", "ACTAGT", 1, 5, "5'"), //  A^CTAG_T
  enzyme("NheI", "GCTAGC", 1, 5, "5'"), //  G^CTAG_C
  enzyme("BglII", "AGATCT", 1, 5, "5'"), //  A^GATC_T
  enzyme("BspEI", "TCCGGA", 1, 5, "5'"), //  T^CCGG_A
  enzyme("NcoI", "CCATGG", 1, 5, "5'"), //  C^CATG_G
  enzyme("AflII", "CTTAAG", 1, 5, "5'"), //  C^TTAA_G
  enzyme("AvrII", "CCTAGG", 1, 5, "5'"), //  C^CTAG_G

  // --- 8-cutter, 5' overhang --------------------------------------------------
  enzyme("NotI", "GCGGCCGC", 2, 6, "5'"), //  GC^GGCCGC

  // --- 6-cutters, 3' overhang -------------------------------------------------
  enzyme("KpnI", "GGTACC", 5, 1, "3'"), //  G_GTAC^C
  enzyme("SacI", "GAGCTC", 5, 1, "3'"), //  G_AGCT^C
  enzyme("PstI", "CTGCAG", 5, 1, "3'"), //  C_TGCA^G
  enzyme("SphI", "GCATGC", 5, 1, "3'"), //  G_CATG^C
  enzyme("NsiI", "ATGCAT", 5, 1, "3'"), //  A_TGCA^T

  // --- blunt cutters ----------------------------------------------------------
  enzyme("SmaI", "CCCGGG", 3, 3, "blunt"), //  CCC^GGG
  enzyme("PvuII", "CAGCTG", 3, 3, "blunt"), //  CAG^CTG
  enzyme("StuI", "AGGCCT", 3, 3, "blunt"), //  AGG^CCT
  enzyme("ScaI", "AGTACT", 3, 3, "blunt"), //  AGT^ACT
  enzyme("HpaI", "GTTAAC", 3, 3, "blunt"), //  GTT^AAC
  enzyme("DraI", "TTTAAA", 3, 3, "blunt"), //  TTT^AAA
  enzyme("EcoRV", "GATATC", 3, 3, "blunt"), //  GAT^ATC

  // --- 2 nt 3' overhang cutters ----------------------------------------------
  enzyme("ApaI", "GGGCCC", 5, 1, "3'"), //  G_GGCC^C
  enzyme("SacII", "CCGCGG", 4, 2, "3'"), //  CC_GC^GG
  enzyme("KasI", "GGCGCC", 1, 5, "5'"), //  G^GCGC_C

  // --- additional common 6-cutters -------------------------------------------
  enzyme("NdeI", "CATATG", 2, 4, "5'"), //  CA^TA_TG (2 nt 5' overhang TA)
  enzyme("ClaI", "ATCGAT", 2, 4, "5'"), //  AT^CG_AT
  enzyme("MfeI", "CAATTG", 1, 5, "5'"), //  C^AATT_G
  enzyme("BstBI", "TTCGAA", 2, 4, "5'"), //  TT^CG_AA
  enzyme("AgeI", "ACCGGT", 1, 5, "5'"), //  A^CCGG_T
  enzyme("XmaI", "CCCGGG", 1, 5, "5'"), //  C^CCGG_G (isoschizomer of SmaI, sticky)
  enzyme("NruI", "TCGCGA", 3, 3, "blunt"), //  TCG^CGA
  enzyme("MluI", "ACGCGT", 1, 5, "5'"), //  A^CGCG_T
  enzyme("BclI", "TGATCA", 1, 5, "5'"), //  T^GATC_A
  enzyme("AatII", "GACGTC", 5, 1, "3'"), //  G_ACGT^C
  enzyme("PacI", "TTAATTAA", 5, 3, "3'"), //  TTAAT^TA_A (8-cutter, 2 nt 3')
  enzyme("FseI", "GGCCGGCC", 6, 2, "3'"), //  GG_CCGG^CC (8-cutter, 4 nt 3')
  enzyme("AscI", "GGCGCGCC", 2, 6, "5'"), //  GG^CGCG_CC (8-cutter, 4 nt 5')

  // --- Type IIS enzymes (cut OUTSIDE the recognition site) --------------------
  // These are NON-PALINDROMIC and cut a fixed distance DOWNSTREAM of the site,
  // on the 3' side of the top strand. By the convention above, cutTop/cutBottom
  // are 0-based offsets from the site START; because the cut lies past the site,
  // both offsets are >= the site length. The notation "(a/b)" on the vendor
  // tube means: top strand cut a nt after the site, bottom strand cut b nt after
  // the site. So cutTop = length + a, cutBottom = length + b. A 5' overhang of
  // (b - a) nt results (b > a here for all of these -> 5' overhang).
  //
  // BsaI GGTCTC(1/5): site is 6 nt; +1 top, +5 bottom -> 4-nt 5' overhang.
  //   pos: 0 1 2 3 4 5 6 7 8 9 10
  //   top  G G T C T C N N N N  N      cutTop = 6+1 = 7  (between 6 and 7)
  //   bot  C C A G A G N N N N  N      cutBottom = 6+5 = 11 (between 10 and 11)
  //   5'-G G T C T C N^N N N N    -3'
  //   3'-C C A G A G N N N N N^   -5'   -> 4-nt 5' overhang (the NNNN)
  enzyme("BsaI", "GGTCTC", 7, 11, "5'"), // GGTCTC(1/5), 4-nt 5' overhang

  // BsmBI / Esp3I CGTCTC(1/5): identical geometry to BsaI, different site.
  enzyme("BsmBI", "CGTCTC", 7, 11, "5'"), // CGTCTC(1/5), 4-nt 5' overhang
  enzyme("Esp3I", "CGTCTC", 7, 11, "5'"), // isoschizomer of BsmBI

  // BbsI / BpiI GAAGAC(2/6): site 6 nt; +2 top, +6 bottom -> 4-nt 5' overhang.
  //   5'-G A A G A C N N^N N N N    -3'   cutTop    = 6+2 = 8
  //   3'-C T T C T G N N N N N N^   -5'   cutBottom = 6+6 = 12
  enzyme("BbsI", "GAAGAC", 8, 12, "5'"), // GAAGAC(2/6), 4-nt 5' overhang
  enzyme("BpiI", "GAAGAC", 8, 12, "5'"), // isoschizomer of BbsI

  // SapI GCTCTTC(1/4): site 7 nt; +1 top, +4 bottom -> 3-nt 5' overhang.
  //   5'-G C T C T T C N^N N N    -3'   cutTop    = 7+1 = 8
  //   3'-C G A G A A G N N N N^   -5'   cutBottom = 7+4 = 11
  enzyme("SapI", "GCTCTTC", 8, 11, "5'"), // GCTCTTC(1/4), 3-nt 5' overhang
]);

export default ENZYMES;
