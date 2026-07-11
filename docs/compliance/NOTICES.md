# NOTICES

> 状态：draft。本文不是商用合规完成证明；发布前必须由团队完成许可证和数据来源复核。

## Required Notices

### Source Code Pro

- Bundled file: `src/view/fonts/source-code-pro/SourceCodePro-Regular.woff2`
- License file: `src/view/fonts/source-code-pro/LICENSE.md`
- Upstream: <https://github.com/adobe-fonts/source-code-pro>
- License: SIL Open Font License, Version 1.1
- Copyright: © 2023 Adobe, with Reserved Font Name "Source".

### HyraxBio hyraxAbif reference

- Use: ABIF layout reference for `scripts/corpus/generate-ab1-fixtures.py`.
- Upstream: <https://github.com/hyraxbio/hyraxAbif>
- License choice: BSD-3-Clause.
- Copyright: HyraxBio © 2018–2020.
- The generated chromatograms and writer are project-authored; the upstream
  implementation is retained only in the user-provided, untracked `ab1/`
  reference folder.

## Known Review Items

- Teselagen OVE and `@teselagen/*`: `corepack yarn check:licenses` confirms package manifests are MIT and keeps tarballs without root LICENSE/NOTICE visible; final upstream copyright/notice preservation still requires human review.
- REBASE-derived enzyme data: must not be bundled without appropriate commercial permission.
- pLannotate GPLv3: must not be linked into closed core.
- SnapGene private content: do not copy private feature libraries or proprietary content.

## Dependency Notice Inventory

Generated/verified by engineering check on 2026-06-23:

- `@teselagen/react-list@0.8.18`: MIT; bundled `LICENSE` copyright Casey Foster.
- `@teselagen/react-table@6.10.16`: MIT; bundled `LICENSE` copyright Tanner Linsley.
- `@teselagen/file-utils`, `@teselagen/sequence-utils`, `@teselagen/ui`: package manifests declare MIT; source files include TeselaGen Biotechnology, Inc. copyright markers.
- `@teselagen/bio-parsers`, `@teselagen/bounce-loader`, `@teselagen/range-utils`: package manifests declare MIT; npm tarballs currently lack root LICENSE/NOTICE files and need upstream notice review before release.
- `jszip@3.10.1`: dual licensed `(MIT OR GPL-3.0-or-later)`; release must use the MIT option and preserve `LICENSE.markdown`.
- `r-efi@5.3.0`: `MIT OR Apache-2.0 OR LGPL-2.1-or-later`; release must use a permissive option and preserve crate notices.
- `bufferpack@0.0.6`: manifest lacks `license`; bundled root `LICENSE` is BSD-3-Clause text.
- Rust crates `cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`: MPL-2.0; keep in manual review list for T11.

## Release Rule

No public build may be published until this file has real notices, not placeholders.
