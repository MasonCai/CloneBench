# license scripts

Implemented:

- `check-licenses.mjs` reads installed npm package manifests plus locked `cargo metadata`, reports license groups, and fails on unknown, unlicensed, or copyleft-only records.
- The check is an engineering gate, not a legal sign-off. It intentionally keeps dual-license choices and weak-copyleft/manual-review items visible in output.

The script flags but does not auto-resolve:

- GPL/AGPL/LGPL dependencies
- unknown licenses
- packages whose npm tarball lacks a root LICENSE/NOTICE file
- Rust crates with MPL/EPL/CDDL-style licenses
- reviewed metadata gaps such as `bufferpack@0.0.6` lacking a package `license` field while its bundled LICENSE is BSD-3-Clause

Still out of scope for this script:

- REBASE-derived data
- Apple proprietary fonts
- bundled biological datasets without source metadata
- final NOTICES/legal review before public release
