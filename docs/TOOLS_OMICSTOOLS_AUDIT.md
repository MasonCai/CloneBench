# Tools and OmicsTools Audit

Date: 2026-06-30

Purpose: rebuild the Tools workbench around real molecular-biology jobs, not
internal engine names. A user-visible tool should answer a question like "find
ORFs", "simulate PCR", "convert GenBank to FASTA", or "verify Sanger results".
Parser guards, lossy-warning classifiers, round-trip audits, and adapter
payload builders are internal capabilities, not first-class tools.

Sources checked:

- Current ibioflow catalog: `src/features/tools/toolCatalog.js`
- Current UI surfaces: `src/pages/Editor/*ToolsDialog.tsx`, `src/pages/Tools/index.tsx`
- OmicsTools current tools page: <https://www.omicstools.com/tools>
- OmicsTools category pages: <https://www.omicstools.com/tools/format_conversion>, <https://www.omicstools.com/tools/sequence_analysis>, <https://www.omicstools.com/tools/bio_calculator>, <https://www.omicstools.com/tools/database>

OmicsTools currently exposes 66 tools in 5 categories: Bio Calculator 10,
Database 16, Format Conversion 18, Sequence Analysis 22, Other 0. This audit
uses those tools as a task radar, not as copy text, code, data, or UX.

## Decision Key

- **Keep**: good user-facing tool, keep visible.
- **Rename**: user-facing but wording must become task-oriented.
- **Merge**: useful engine, but should live inside a broader user task.
- **Internal**: keep engine/tests, remove from Tools menu/page/dialog.
- **Add**: suitable OmicsTools-inspired task missing from ibioflow.
- **Later**: relevant, but not for the current local-first cloning wedge.
- **No**: not appropriate for current ibioflow.

## Immediate Catalog Fix

These are now internal, not visible tools:

- `analyze.base-composition`
- `analyze.nn-tm`
- `analyze.sequence-complexity`
- `analyze.local-similarity-search`
- `analyze.protein-domain-motifs`
- `clone.workflow`
- `clone.history`
- `clone.mutagenesis-workflow`
- `convert.format-warnings`
- `convert.format-fidelity-audit`
- `convert.genbank-roundtrip-audit`
- `enzymes.custom-library`
- `enzymes.methylation-rules`
- `verify.sequencing`
- `verify.alignment-tracks`
- `verify.summary`
- `verify.chromatogram-qc`

These remain visible after product-wording cleanup:

- `convert.write-fasta` -> FASTA formatter
- `convert.sequence-format-io` -> GenBank and FASTA conversion

## Current ibioflow Tool Audit

| Tool | Decision | Rationale / next action |
| --- | --- | --- |
| `analyze.sequence-stats` | Keep | Visible as Sequence overview: core first-touch summary for length, GC, mass. |
| `analyze.base-composition` | Internal | Useful table inside Sequence statistics, not a separate card. |
| `analyze.gc-track` | Keep | Visible as GC content and skew; map-aware GC/GC skew is a real analysis job. |
| `analyze.orf-finder` | Keep | Directly matches common user need and OmicsTools ORF Finder. |
| `analyze.common-feature-annotation` | Keep | Visible as Auto-annotate common features; valuable if data remains self-curated and verified. |
| `analyze.translate-frames` | Rename | Keep as "Translate DNA"; "frames" is implementation wording. |
| `analyze.codon-usage` | Keep | Directly useful for CDS review and matches OmicsTools Codon Usage. |
| `analyze.sequence-search` | Keep | Visible as Find sequence or motif; good user task. |
| `analyze.sequence-complexity` | Internal | Better as warnings inside cloning/primer/sequence QC than a headline tool. |
| `analyze.protein-stats` | Keep | Visible as Protein properties; MW, pI, GRAVY are real user tasks. |
| `analyze.nn-tm` | Internal | Tm belongs in Primer properties / oligo calculator. |
| `analyze.local-similarity-search` | Internal | Useful only when library UX and result ranking are polished. |
| `analyze.protein-domain-motifs` | Internal | Useful with curated/user motif sets; weak as a blank pattern scanner. |
| `enzymes.restriction-sites` | Keep | Core plasmid editor task. |
| `enzymes.digest-map` | Keep | Core virtual digest task. |
| `enzymes.compatible-ends` | Keep | Useful for cloning decisions; present as ligation/end compatibility. |
| `enzymes.virtual-gel` | Keep | High-value bridge from digest fragments to bench expectation. |
| `enzymes.custom-library` | Internal | Should be enzyme-library settings plus project panel, not a standalone "run" tool. |
| `enzymes.methylation-rules` | Internal | Advanced restriction scan; keep behind enzyme settings. |
| `primers.properties` | Keep | Matches OmicsTools PCR Primer Stats. |
| `primers.batch-qc` | Keep | Good practical workflow for ordering/checking primer lists. |
| `primers.design-pcr` | Keep | Core design job. |
| `primers.simulate-pcr` | Keep | Direct match to OmicsTools PCR Products. |
| `primers.mutagenesis` | Keep | Real cloning workflow, but needs strong warnings and fixtures. |
| `primers.sequencing-primer-picker` | Keep | Strong ibioflow differentiator for verification. |
| `clone.plan` | Keep | Should become the top-level "Plan cloning" workflow. |
| `clone.workflow` | Internal | Output view inside Plan cloning, not a separate user action. |
| `clone.history` | Internal | Record/provenance surface, not a standalone tool. |
| `clone.restriction` | Keep | Core molecular cloning job. |
| `clone.terminal-homology` | Keep | Visible as Homology assembly; use method-specific naming only when verified. |
| `clone.type-iis` | Keep | Visible as Type IIS assembly; Golden Gate-style assembly is a real cloning job. |
| `clone.overhang-ta` | Keep | Useful as A/T overhang cloning, but avoid kit-specific claims. |
| `clone.recombination-assembly` | Later | Relevant, but only with explicit user-provided site definitions. |
| `clone.mutagenesis-workflow` | Internal | Workflow around mutagenesis primers; avoid duplicate entry. |
| `verify.sequencing` | Internal | Deterministic verification engine; default entry is Import results and verify. |
| `verify.parse-and-verify` | Merge | Import step inside Sequencing verification. |
| `verify.alignment-tracks` | Internal | Adapter payload for OVE, not a user tool. |
| `verify.summary` | Internal | Result section inside verification, not a separate card. |
| `verify.chromatogram-qc` | Internal | Good result subsection for Sanger reads; not a standalone first screen. |
| `compare.sequence-diff` | Keep | Core review/version/verification task. |
| `compare.feature-diff` | Keep | Useful for plasmid map review. |
| `compare.sequence-set` | Keep | Useful for dedupe and library cleanup. |
| `compare.map-diff-report` | Keep | Good report artifact for design-vs-result review. |
| `convert.parse-fasta` | Rename | Visible as Clean / validate FASTA; "Parse FASTA" is developer wording. |
| `convert.write-fasta` | Rename | User-facing name should be FASTA formatter. |
| `convert.split-fasta` | Keep | Direct OmicsTools match and useful batch task. |
| `convert.combine-fasta` | Keep | Direct OmicsTools match and useful batch task. |
| `convert.reverse-complement-fasta` | Keep | Direct OmicsTools match. |
| `convert.format-warnings` | Internal | Warning classifier only; no user should choose it. |
| `convert.sequence-format-io` | Rename | Keep as GenBank and FASTA conversion. |
| `convert.format-fidelity-audit` | Internal | Regression audit only. |
| `convert.genbank-roundtrip-audit` | Internal | Regression audit only. |
| `calculators.mass-to-moles` | Keep | Useful bench calculator. |
| `calculators.moles-to-mass` | Keep | Useful bench calculator. |
| `calculators.mass-concentration` | Keep | Useful bench calculator. |
| `calculators.molarity` | Keep | Useful bench calculator. |
| `calculators.dilution` | Keep | Useful bench calculator. |
| `calculators.serial-dilution` | Keep | Useful bench calculator. |
| `calculators.od260-nucleic-acid` | Keep | Direct OmicsTools match. |
| `calculators.copy-number` | Keep | Useful plasmid/fragment calculator. |

## OmicsTools Integration Audit

### Format Conversion

| OmicsTools tool | Decision | ibioflow action |
| --- | --- | --- |
| GenBank to FASTA | Add / covered partly | Make visible via GenBank / FASTA conversion with real file import/export UX. |
| GenBank Feature Extractor | Add | High-value: extract feature/CDS/primer ranges from GenBank. |
| GenBank Trans Extractor | Add | Extract `/translation` or translate CDS features when verified. |
| One to Three | Later | Protein utility; low priority for cloning workbench. |
| Range Extractor DNA | Add | We have `extractRegion.js`; expose as "Extract region / feature". |
| Range Extractor Protein | Later | Add after protein-centric UX is stronger. |
| Reverse Complement | Keep / covered | Already visible as FASTA reverse complement; also should be selection action. |
| Split Codons | Later | Useful for codon-position analysis; not P0. |
| Split FASTA | Keep / covered | Already visible. |
| Three to One | Later | Protein utility; low priority. |
| Window Extractor DNA | Add | Useful around mutations, primer sites, and features. |
| Window Extractor Protein | Later | Protein workflow later. |
| Combine FASTA | Keep / covered | Already visible. |
| EMBL to FASTA | Later | Add after GenBank/FASTA quality is excellent. |
| EMBL Feature Extractor | Later | Same as EMBL to FASTA. |
| EMBL Trans Extractor | Later | Same as EMBL to FASTA. |
| Filter DNA | Add | Should be "Clean DNA sequence" and used during paste/import. |
| Filter Protein | Later | Useful but lower than DNA cleaning. |

### Sequence Analysis

| OmicsTools tool | Decision | ibioflow action |
| --- | --- | --- |
| CpG Islands | Later | Useful for some biology, not central to plasmid cloning wedge. |
| Fuzzy Search DNA | Add | Important: approximate motif/primer/search, circular-aware. |
| ORF Finder | Keep / covered | Already visible. |
| Protein Pattern Find | Later / covered partly | Current motif scanner needs better UX and curated examples. |
| Protein Isoelectric Point | Keep / covered | Already in protein stats. |
| Protein GRAVY | Keep / covered | Already in protein stats. |
| Fuzzy Search Protein | Later | Protein analysis expansion. |
| Codon Usage | Keep / covered | Already visible. |
| Codon Plot | Later | Useful visualization, not urgent. |
| Multi Rev Trans | No for now | Too specialized and depends on codon usage tables/alignment UX. |
| DNA Pattern Find | Keep / covered | Covered by sequence search; improve naming. |
| Pairwise DNA Alignment | Add | Needed for verification, compare, and sequence review. |
| Pairwise Align Protein | Later | Protein expansion. |
| Pairwise Align Codons | Later | Valuable for CDS review, but not before DNA alignment is solid. |
| Identity and Similarity | Later | Belongs inside alignment result summary. |
| Restriction Digest | Keep / covered | Already covered by digest map. |
| Restriction Summary | Keep / covered | Already covered by restriction sites. |
| Mutate for Digest | Add later | Good cloning helper: silent/site-introducing mutation design needs golden fixtures. |
| PCR Products | Keep / covered | Already visible as Simulate PCR. |
| Translate | Keep / covered | Already visible; rename to user wording. |
| DNA Sequence Alignment | Add | Duplicate of pairwise DNA alignment concept; one ibioflow tool is enough. |
| ORF Finder V2 | No | Duplicate of ORF Finder. |

### Bio Calculator

| OmicsTools tool | Decision | ibioflow action |
| --- | --- | --- |
| Protein Stats | Keep / covered | Already visible. |
| DNA Molecular Weight | Merge | Add as a clearer Sequence/DNA calculator output; partly in sequence stats. |
| DNA Stats | Merge | Belongs inside Sequence statistics. |
| Protein Molecular Weight | Keep / covered partly | Protein stats should expose MW clearly. |
| PCR Primer Stats | Keep / covered | Primer properties covers this. |
| qPCR_Quantitation | Later | Useful, but outside current cloning/editor wedge. |
| OD260 Concentration Calculator | Keep / covered | Already visible. |
| RNA Mass Moles Converter | Later | Add when RNA workflows exist. |
| DNA Mass Moles Converter | Keep / covered | Covered by mass/moles/copy-number calculators. |
| Dilution Calculator | Keep / covered | Already visible. |

### Database

| OmicsTools entry | Decision | ibioflow action |
| --- | --- | --- |
| NCBI | Later | Explicit public fetch connector only; network off by default. |
| EMBL-EBI | Later | Explicit public fetch connector only. |
| HCCDB | No | Cancer expression database, outside plasmid cloning workbench. |
| SEER | No | Epidemiology database, outside product scope. |
| GEO | Later | Possible public reference import, not current wedge. |
| Ensembl | Later | Genome annotation connector only after public-fetch UX exists. |
| GENCODE | Later | Same as Ensembl. |
| UCSC Genome Browser | Later | Same as Ensembl. |
| Nature Methods | No | Journal link, not an ibioflow tool. |
| KEGG | Later | Pathway/reference lookup, not current editor wedge. |
| HADb | No | Specialized disease/resource database. |
| Nature Protocols | No | Journal/protocol link, not a deterministic tool. |
| Protocol Online | No | Protocol directory, not current deterministic tool. |
| TCGA | No | Cancer multi-omics database, outside current scope. |
| GeneCards | Later | Gene lookup only after explicit network connectors exist. |
| UniProt | Later | Protein reference lookup only after explicit network connectors exist. |

## Priority Backlog From This Audit

P0 user-value cleanup:

1. Hide internal helper, format-audit, and verification-adapter tools from every visible Tools surface.
2. Rename engine-like labels: Translate frames, Base composition, NN Tm, Parse/Write FASTA.
3. Merge duplicated cards into richer single tools: Sequence statistics, Primer properties, Sequencing verification, Clone plan.

P1 OmicsTools-aligned additions:

1. GenBank to FASTA / FASTA to GenBank conversion as one polished format task.
2. GenBank feature/CDS/translation extractor.
3. Clean DNA sequence / Filter DNA.
4. Extract region/window around coordinate or feature.
5. Pairwise DNA alignment with identity and variant summary.
6. Fuzzy DNA search.

P2 advanced additions:

1. Mutate for digest / silent restriction-site engineering.
2. CpG islands.
3. Codon plot.
4. Protein pattern/fuzzy search and protein utilities.
5. Public database connectors, explicit and network-off by default.
