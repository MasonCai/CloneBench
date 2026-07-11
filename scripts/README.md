# scripts

All scripts should run from the repository root, fail with non-zero exit codes on real failures, and avoid downloading private or license-unclear biological data.

Implemented:

- `verify.sh` — aggregate check-types + build + lint + test + licenses + fonts + corpus + locked cargo test; skips are explicit.
- `smoke.sh` — `yarn smoke`: run the headless gate, build the unsigned release Tauri bundle with `cargo tauri build --ci --no-sign`, locate bundle artifacts/checksums, then print the manual GUI/native + RF-6 checklist (the visual/native parts can't be automated). `--no-build` skips the release build.
- `corpus/verify-corpus.mjs` — report fixture presence/metadata; never prints sequence content.
- `licenses/check-licenses.mjs` — scan npm + Cargo dependency licenses and fail on unknown, unlicensed, or copyleft-only records.
- `fonts/check-fonts.mjs` — enforce the T6 runtime font boundary and bundled Source Code Pro OFL license.

Planned:

- `corpus/format-roundtrip.mjs` — parse/export/parse fidelity checks (T3).
- `bootstrap.sh` — local environment checks and dependency install.

Tests use Node's built-in runner: `yarn test` (`node --test`), not vitest — see `docs/EXECUTION_PLAN.md` §9.

Do not put secrets, user sequences, API keys, or private fixture contents into script output.
