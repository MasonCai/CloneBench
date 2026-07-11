# DATA_SOURCES

> Biological datasets, feature sets, enzyme data, test fixtures, and generated examples must be recorded here before distribution.
> 合规/隐私红旗的总登记与发布闸门见 [RED_FLAGS.md](./RED_FLAGS.md)。

## Rules

- Record source URL or citation.
- Record license or written permission.
- Record whether redistribution is allowed.
- Record last checked date.
- Mark private user/team fixtures as non-redistributable.

## Entries

| ID | Data | Location | Source/license | Redistributable | Status | Notes |
|---|---|---|---|---|---|---|
| default-enzymes-disabled | Default restriction enzyme table | disabled in `src/view/utils/restrictionEnzymeRegistry.js`; root package imports redirected by `vite.config.js` | unknown; not used | no bundled redistribution | resolved | No default enzyme data ships in the app. User-created custom enzymes can still be used. Future bundled default enzyme sources must be recorded here before implementation |
| example-bac-removed | Former `pBACe3.6 GRCm39 insert.gb` BAC sample | removed from `src/exampleData/` | unknown | no | resolved | Removed from distributable source; future BAC performance fixtures must be private/non-distributable or source-cleared here before commit |
| common-features-v0.1 | Small exact-match common feature seed set | `src/features/annotation/commonFeatures.js`; `docs/COMMON_FEATURES.md`; `tests/corpus/synthetic/common-features-t5.json` | Project-authored compilation of short factual motifs verified against public reference pages; source URLs recorded in `docs/COMMON_FEATURES.md`; no pLannotate, SnapGene private feature database, REBASE data, or third-party feature table copied | yes | active | Keep the set small; every expansion must add source notes and golden tests before release |
| self-built-enzymes-v0.1 | Self-built common Type II restriction enzyme table (recognition sites + cut offsets) | dataset `src/features/enzymes/restrictionEnzymes.js`; scanner `src/features/enzymes/findCutSites.js`; golden tests `tests/enzymes/enzymes.test.mjs` | Project-authored from well-established, widely published molecular-biology facts (textbook / vendor tube-label canon — recognition sequences and cut positions of common Type II enzymes are scientific facts, not a copyrightable database). NOT copied or derived from REBASE, EMBOSS enzyme files (GPL), SnapGene private content, or pLannotate. Authoring method + the fact that every cut offset was hand-verified are documented in the `restrictionEnzymes.js` and `findCutSites.js` headers | yes | active | Distinct from the OVE bundled default registry, which stays empty (id `default-enzymes-disabled`). Keep the table curated; every future expansion needs per-enzyme source notes + hand-verified golden tests before release |
| calculator-nucleic-acid-constants-v0.1 | Calculator constants for DNA copy number and OD260 nucleic-acid concentration | `src/features/calculators/solutionCalculators.js`; `tests/calculators/solutionCalculators.test.mjs` | Avogadro constant is the exact SI defining constant `6.02214076e23 mol^-1`; dsDNA copy-number default uses the common average `660 Da/bp` approximation; OD260 default factors use public spectrophotometry conventions documented by NEB BioCalculator (`https://nebiocalculator.neb.com/views/od260-cfd7eebab2.html`): A260=1 -> 50 ug/mL dsDNA, 40 ug/mL ssRNA/RNA, 33 ug/mL ssDNA. No proprietary database or vendor-private table is copied | yes | active | These are calculator assumptions, not sequence-specific extinction coefficients. UI must surface assumptions and allow caller-provided factors for oligos/custom molecules |
| synthetic-ab1-t9 | Deterministic synthetic chromatograms for AB1 import, variant, origin-crossing, and QC tests | `scripts/corpus/generate-ab1-fixtures.py`; `tests/corpus/synthetic/ab1/`; `tests/sequencing/ab1SyntheticFixtures.test.mjs` | Project-authored 60 bp sequence and simulated traces; ABIF container layout cross-checked against the user-provided HyraxBio `hyraxAbif` reference implementation (BSD-3-Clause or Apache-2.0). No vendor, patient, or SnapGene-private sequence content | yes | active | Development fixtures only and always labelled “not instrument output”; they prove deterministic parser wiring but do not replace an authorized real-instrument compatibility fixture |
