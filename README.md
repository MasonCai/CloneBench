# CloneBench

A **local-first, free, AI-native desktop molecular cloning workbench** — built on Tauri 2 + React + an Open Vector Editor (OVE) port.

> Status: active pre-release development. The local library/editor foundation, context-bound tools, cloning-product provenance, and sequencing-verification records are implemented. Authorized real-instrument AB1/Plasmidsaurus compatibility fixtures and final legal review remain release gates. See [docs/MILESTONE.md](docs/MILESTONE.md).

## Contents

- [Prerequisites](#prerequisites)
- [Develop](#develop)
- [Build & deploy](#build--deploy)
- [Test](#test)
- [Contributing / collaboration](#contributing--collaboration)
- [Docs](#docs)
- [License & compliance](#license--compliance)

## Prerequisites

CloneBench is a **desktop app**, so a working local toolchain needs both a JS and a Rust side.

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | **20.x** (CI pins 20) | Ships Corepack, which pins the package manager. |
| Yarn | **1.22.22** | Do not install globally — Corepack provides it from `package.json`'s `packageManager` field. Always call it as `corepack yarn …`. |
| Rust | stable toolchain | Install via [rustup](https://rustup.rs). CI uses `dtolnay/rust-toolchain@stable`. |
| Tauri CLI | `^2` | `cargo install tauri-cli --version '^2' --locked`. The npm `@tauri-apps/cli` platform binaries are flaky in some environments — the Rust-side CLI is the supported path. |

Platform build dependencies (Tauri 2 native webview):

- **macOS** — Xcode Command Line Tools (`xcode-select --install`).
- **Windows** — MSVC C++ Build Tools + WebView2 runtime (preinstalled on Windows 11).
- **Linux** — `libwebkit2gtk-4.1-dev` and standard GTK build deps (not covered by CI yet; T7 acceptance targets macOS + Windows).

First-time setup:

```bash
corepack enable                            # activate the pinned Yarn 1
corepack yarn install --frozen-lockfile    # install JS deps (yarn.lock is authoritative)
cargo install tauri-cli --version '^2' --locked   # once, for desktop builds
```

## Develop

```bash
corepack yarn dev          # Vite frontend only, at http://localhost:1420 (fast UI loop)
corepack yarn tauri:dev    # full desktop app (Rust + webview); runs `yarn dev` for you
```

Use `corepack yarn dev` for pure UI/React work. Use `corepack yarn tauri:dev` when you touch Rust commands, storage, the filesystem/dialog plugins, or anything that needs the native shell. `tauri:dev` runs Vite with HMR, so it is **not** representative of the shipped Content-Security-Policy — validate CSP-sensitive behavior against a release build (see [Test](#test)).

## Build & deploy

"Deploy" for CloneBench means producing **signed-or-unsigned native installers**, not a web deployment — user sequences are local by default.

```bash
corepack yarn build        # frontend → dist/ (Vite production bundle)
corepack yarn tauri:build  # full desktop bundle (wraps `cargo tauri build`)
```

For an unsigned CI-style build (what the pipeline runs):

```bash
cargo tauri build --ci --no-sign
```

Artifacts land in `src-tauri/target/release/bundle/`:

- **macOS** — `*.app` and `*.dmg`
- **Windows** — `*.msi` and `*.exe`

Build must happen **on the target OS** (Tauri does not cross-compile the native bundle). CI builds a macOS + Windows matrix on every push to `main` and uploads the bundles plus SHA-256 checksums as workflow artifacts — see `.github/workflows/ci.yml`.

Before shipping any bundle:

- `corepack yarn icons:verify-bundle` — the app icon must be the CloneBench plasmid-ring icon, never the Tauri scaffold icon.
- `corepack yarn smoke` — builds a release bundle and prints the manual GUI/native smoke checklist (CSP, persistence, export, fonts, package identity). Full list in [docs/SMOKE_CHECKLIST.md](docs/SMOKE_CHECKLIST.md).
- No public build ships while any compliance red flag is open — see [docs/compliance/RED_FLAGS.md](docs/compliance/RED_FLAGS.md).

## Test

One aggregate gate mirrors CI locally:

```bash
corepack yarn verify       # check-types + build + lint + test + licenses + fonts + cargo test
```

Individual checks (each is also a CI step):

| Command | What it covers |
| --- | --- |
| `corepack yarn check-types` | TypeScript (`tsc --noEmit`). |
| `corepack yarn lint` | ESLint over authored code. |
| `corepack yarn test` | Frontend golden/corpus tests (`node --test` runner). |
| `corepack yarn test:corpus` | Corpus fixture manifest integrity. |
| `corepack yarn check:licenses` | Third-party license compliance. |
| `corepack yarn check:fonts` | No bundled proprietary fonts (Menlo/Monaco/Apple). |
| `cargo test --locked --manifest-path src-tauri/Cargo.toml` | Rust storage / safety / security / performance suite. |
| `corepack yarn smoke` | Release-build + manual desktop smoke checklist (not headless). |

**Biological correctness.** Any change to parsing, cloning, primers, CRISPR, codon optimization, protein analysis, restriction enzymes, annotation, translation, or sequencing alignment must add or update a **golden fixture in `tests/corpus/`**, documenting the fixture source, license, expected result, and edge cases (circular-origin crossing, reverse complement, overlaps, large sequences). Never claim biological correctness without a golden test; mark unknowns as `unverified` rather than hiding them behind confident UI.

**CI.** `.github/workflows/ci.yml` runs on every pull request and on push to `main`, across `macos-latest` and `windows-latest`, executing the full gate above plus the Tauri bundle build and icon verification. Keep the local `verify` gate green before pushing.

## Contributing / collaboration

CloneBench is developed by parallel agents and humans against a fixed milestone order. To keep merges clean:

**Milestone order is a hard boundary.** Work follows `P-0 → v0.1 → v0.2 → v0.3 → P3 → P4 → P5 → P6 → P7 → P8` (see [docs/MILESTONE.md](docs/MILESTONE.md)). Do not pull a capability forward (AI, cloning engine, CRISPR, ordering, rich BLAST, third-tier formats) before its milestone — these are planned, not rejected.

**Branch & commit flow.**

1. Branch from `main` per task (e.g. `codex/<short-task-name>`).
2. Make small, reversible changes: **one independent, revertible commit per completed task** (`P-0.x` / `T-x`), with the milestone item and verification evidence in the message. Never mix unrelated changes, and do not touch unrelated dirty files.
3. Open a PR into `main`. CI (macOS + Windows) must pass.

**Conventional Commits are enforced.** Commit messages run through commitlint (`@commitlint/config-conventional`) via the `commit-msg` hook — use `type(scope): summary`, e.g. `feat(library): add folder recycle bin`. The `pre-commit` hook runs `lint-staged` (ESLint `--fix` + `check-types` on staged TS/JS, Prettier on JSON). Hooks are installed by `corepack yarn install` (Husky).

**Internationalization.** New UI copy must be added to **both** `src/lang/zh-CN` and `src/lang/en-US`. A string in only one language is an incomplete change.

**Where code goes.** Product logic lives under `src/features/*` and `src/pages/{Library,Editor}`; keep the OVE port in `src/view/` adapter-only; keep Rust commands thin in `src-tauri/src/commands/` with db/safety logic in `src-tauri/src/{db,safety}/`. The full target layout is defined once in [docs/EXECUTION_PLAN.md](docs/EXECUTION_PLAN.md) §4 — follow it there rather than duplicating it.

**Data & network rules.** User sequences are local by default. Network access must be explicit, visible, and off by default unless user-initiated. Never put sequence data in telemetry, logs, or crash reports; hosted AI must never receive private sequence content without a second explicit user confirmation.

**Every PR should answer:** which milestone item it satisfies · which checks ran · which smoke items were exercised · whether both language files were updated · whether deps/fonts/biological-data/licenses changed · whether any biological claim is still `unverified`. Agents: read [CLAUDE.md](CLAUDE.md) first.

## Docs

- [docs/PRODUCT_NORTH_STAR.md](docs/PRODUCT_NORTH_STAR.md) — product truth source.
- [docs/MILESTONE.md](docs/MILESTONE.md) — ordered tasks + acceptance.
- [docs/EXECUTION_PLAN.md](docs/EXECUTION_PLAN.md) — how/order, directory + script strategy.
- [docs/STORAGE_DESIGN.md](docs/STORAGE_DESIGN.md) — T2 storage design (confirm before implementing).
- [docs/PRE_DEVELOPMENT_AUDIT.md](docs/PRE_DEVELOPMENT_AUDIT.md) — baseline evidence.
- [docs/SMOKE_CHECKLIST.md](docs/SMOKE_CHECKLIST.md) — release regression baseline.
- [CLAUDE.md](CLAUDE.md) — guide for automated coding agents.

## License & compliance

Third-party licenses and data-source / privacy red flags are tracked under [docs/compliance/](docs/compliance/). No public build ships while any red flag is open.
