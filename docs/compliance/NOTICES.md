# NOTICES

> 状态：draft。本文不是商用合规完成证明；发布前必须由团队完成许可证和数据来源复核。

## Required Notices

### TeselaGen Open Vector Editor (OVE)

- Use: the map and sequence editor under `src/view/` is a product-adapted OVE
  port; related `@teselagen/*` packages support UI, parsing, sequence, range,
  and file operations.
- Upstream: <https://github.com/TeselaGen/tg-oss>
- License: MIT.
- Upstream license copyright: © 2023 Teselagen Biotechnology, Inc.
- Retained source headers in the port and related packages also identify
  TeselaGen Biotechnology, Inc. copyright from 2018.
- Distribution rule: preserve the upstream copyright and MIT permission notice
  in copies or substantial portions of the software. The in-app About dialog is
  a user-facing attribution aid; it does not replace the complete notice that
  must ship with a public build.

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

- Teselagen OVE and `@teselagen/*`: the upstream repository and installed
  package manifests identify MIT; the user-facing attribution and notice
  inventory are present, but final packaged-license completeness still requires
  human review because some npm tarballs omit a root LICENSE/NOTICE file.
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
