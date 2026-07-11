# Common Feature Seed Set

T5 ships a deliberately small exact-match seed set. It is not a feature database and does not claim broad biological correctness. The list is project-authored from short, factual oligo motifs verified against public reference pages; no pLannotate, SnapGene private feature database, REBASE data, or third-party feature table was copied.

## v0.1 Entries

| ID             | Name                          | Sequence             | Type        | Sources                                                                                     |
| -------------- | ----------------------------- | -------------------- | ----------- | ------------------------------------------------------------------------------------------- |
| t7-promoter    | T7 promoter                   | TAATACGACTCACTATAGGG | promoter    | Addgene sequencing primers; Gene Link T7/T3/SP6 primer sheet; Promega T7 primer design note |
| t3-promoter    | T3 promoter                   | AATTAACCCTCACTAAAGGG | promoter    | Gene Link T7/T3/SP6 primer sheet                                                            |
| sp6-promoter   | SP6 promoter                  | ATTTAGGTGACACTATAG   | promoter    | Addgene sequencing primers; Gene Link T7/T3/SP6 primer sheet                                |
| m13-forward-21 | M13 Forward (-21) primer site | TGTAAAACGACGGCCAGT   | primer_bind | Addgene sequencing primers                                                                  |
| m13-reverse    | M13 Reverse primer site       | CAGGAAACAGCTATGAC    | primer_bind | Addgene sequencing primers                                                                  |
| t7-terminator  | T7 terminator                 | GCTAGTTATTGCTCAGCGGT | terminator  | Gene Link T7/T3/SP6 primer sheet                                                            |

## Source Notes

- Addgene sequencing primers: https://www.addgene.org/mol-bio-reference/sequencing-primers/
- Gene Link T7, T3 & SP6 sequencing primer sheet: https://www.genelink.com/Literature/ps/T7_T3_seq_primer_COA_V3.1.pdf
- Promega T7 primer design note: https://www.promega.com/resources/pubhub/enotes/important-design-features-of-primers-used-to-generate-dna-template-for-tnt-systems/

## Test Coverage

- `tests/annotation/commonFeatures.test.mjs` checks source metadata, OVE custom-list shape, forward matches, reverse-complement matches, and circular origin-crossing matches.
- The OVE auto-annotation adapter skips exact existing feature duplicates (same name, type, strand, start, and end) before showing the add-confirmation table.
- `tests/corpus/synthetic/common-features-t5.json` and `tests/corpus/golden/common-features-t5.json` are project-created fixtures for the same boundary cases.
