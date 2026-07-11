# THIRD_PARTY_LICENSES

> 状态：engineering inventory added。`corepack yarn check:licenses` 已接入 `corepack yarn verify`，用于阻断 unknown、unlicensed、纯 GPL/AGPL/LGPL 依赖。本文仍不是法律复核结论；公开发布前 RF-5/T11 仍需人工补全 NOTICES 与法律/团队复核。

## Automated Inventory

Last run: 2026-06-23

Command:

```bash
corepack yarn check:licenses
```

Inputs:

- installed npm package manifests under `node_modules/` (resolved by `yarn.lock`)
- `cargo metadata --format-version 1 --manifest-path src-tauri/Cargo.toml` (resolved by `src-tauri/Cargo.lock`)

Result on 2026-06-23:

- npm package records: 831
- Cargo crate records: 435
- blocking unknown/unlicensed/copyleft-only records: 0
- explicit permissive-license choices required:
  - `jszip@3.10.1`: `(MIT OR GPL-3.0-or-later)`; use MIT path and preserve notice.
  - `r-efi@5.3.0`: `MIT OR Apache-2.0 OR LGPL-2.1-or-later`; use MIT/Apache path and preserve notice.
- manual review records:
  - Rust crates under `MPL-2.0`: `cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`.
  - `bufferpack@0.0.6`: package manifest omits `license`; bundled root `LICENSE` is BSD-3-Clause text and is allowlisted in the checker.
- `@teselagen/*` tarball notice gaps remain visible: several packages declare MIT in `package.json` but ship no root `LICENSE`/`NOTICE` file. Preserve available package metadata/source copyright notices and complete human review before release.

Required release checks still not automated:

- copyright notice completeness
- commercial redistribution compatibility review
- final NOTICES generation
- bundled data/font licenses
- REBASE/GPL/SnapGene boundary review

## High-Risk Items To Verify First

| Item | Risk | Status |
|---|---|---|
| `@teselagen/sequence-utils` default enzyme table | possible REBASE-derived data | disabled; default enzyme data is not bundled in the app |
| Menlo/Monaco | Apple proprietary fonts | removed in T6 font replacement |
| Source Code Pro | bundled OFL monospace font | OFL-1.1 notice recorded |
| pLannotate | GPLv3 if integrated | not integrated |
| Example GenBank/BAC data | redistribution unknown | removed unknown-source BAC sample; future BAC fixtures require source clearance |
| HyraxBio `hyraxAbif` reference | BSD-3-Clause or Apache-2.0 | used only to cross-check the project-authored synthetic ABIF fixture writer; preserve HyraxBio notice |
| OVE and `@teselagen/*` dependency notices | MIT requires preserving notices; some npm tarballs lack root notice files | automated license gate added; RF-5 remains open for final NOTICES/human review |
