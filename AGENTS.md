# AGENTS.md — CloneBench project guide

This file is for automated coding agents working in this repository. Keep it practical and project-specific; use source search for mechanical details.

## Product North Star

CloneBench is a **local-first, free, AI-native desktop molecular cloning workbench**. The long-term target is broader than SnapGene: verified cloning, advanced analysis, AI assistance, sequencing/vendor workflows, collaboration, and shareable web views. The near-term wedge is a trustworthy local plasmid library and editor that makes sequencing verification dramatically better than the current SnapGene-adjacent workflow.

Read these before significant work:

- `docs/PRODUCT_NORTH_STAR.md` — product truth source.
- `docs/MILESTONE.md` — ordered task list and acceptance criteria.
- `docs/EXECUTION_PLAN.md` — execution order, directory principles, scripts.
- `docs/PRE_DEVELOPMENT_AUDIT.md` — current baseline blockers and evidence.
- `docs/STORAGE_DESIGN.md` — T2 storage draft that must be confirmed before implementation.
- `docs/SMOKE_CHECKLIST.md` — regression baseline.

If docs conflict, follow `PRODUCT_NORTH_STAR.md`.

## Hard Boundaries

- Do not rewrite the OVE editor in `src/view/`.
- Do not skip the milestone order: `P-0 -> v0.1 -> v0.2 -> v0.3 -> P3 -> P4 -> P5 -> P6 -> P7 -> P8`.
- Tauri 1 -> 2 is the only approved major architecture migration.
- Do not add AI, cloning engine, CRISPR, ordering, rich BLAST annotation, or third-tier formats before the relevant milestone. These are planned product capabilities, not rejected ideas.
- Do not implement T2 storage before the team confirms `docs/STORAGE_DESIGN.md`.
- Never claim biological correctness without golden tests.
- Do not bundle REBASE-derived enzyme data, pLannotate-linked GPL code, SnapGene private content, or Apple proprietary fonts.
- New UI copy must go through `src/lang/zh-CN` and `src/lang/en-US`.

## Current Repo Facts

- Tauri 2 + React 18 + Redux + Vite + TypeScript (migrated from Tauri 1 in P-0.4).
- Editor is a Teselagen OpenVectorEditor port in `src/view/`.
- Current route points to `src/pages/EditorDemo/index.jsx` (de-demo is T1).
- `src-tauri/src/main.rs` registers the fs/dialog/shell plugins; the template `greet` command remains until T2 adds real library commands. Permissions live in `src-tauri/capabilities/`.
- `README.md` has conflict markers and template text.
- `src/view/Menlo.ttf` and `src/view/Monaco.ttf` must be removed/replaced.
- Git is initialized (baseline commit on `main`); commit one revertible commit per completed task. `.codegraph/` and build artifacts are gitignored.
- Package manager is **Yarn 1**, pinned via `packageManager: yarn@1.22.22`; use `corepack yarn`. `package-lock.json` was removed in P-0.1 (yarn.lock is authoritative — no double-lock).

## Commands

```bash
corepack yarn install --frozen-lockfile
corepack yarn dev                 # Vite only
corepack yarn tauri:dev           # after script/Tauri migration
corepack yarn build
corepack yarn check-types
corepack yarn lint                # add/repair script in P-0
corepack yarn test                # add when test runner is introduced
corepack yarn test:corpus         # corpus scaffold
```

Rust/Tauri (Tauri 2):

```bash
cd src-tauri && cargo build            # or: cargo check (validates conf + capabilities)
cargo install tauri-cli --version '^2' # local CLI; the npm @tauri-apps/cli platform binaries are flaky in some envs
cargo tauri dev                        # run the desktop app (yarn tauri:dev / tauri:build wrap cargo tauri)
```

Before finishing a coding task, run the most relevant checks. If a check is unavailable or failing from baseline debt, say so plainly and point to the evidence.

## Architecture Direction

The target frontend/backend layout is defined once in [`docs/EXECUTION_PLAN.md`](docs/EXECUTION_PLAN.md) §4 — do not duplicate the tree here (avoid drift). In short: keep `src/view/` (OVE port) as an adapter-only layer; put product logic under `src/features/*` and `src/pages/{Library,Editor}`; keep Rust commands thin in `src-tauri/src/commands/` with db/safety logic in `src-tauri/src/{db,safety}/`.

## Storage Decision Draft

Preferred storage is SQLite via Rust-side `rusqlite` (NOT `tauri-plugin-sql`), with Rust-side safety wrappers for atomic transactions, migrations, backups (online backup / `VACUUM INTO`, not raw file copy under WAL), and recovery. Required model includes `sequences`, `folders`, `sequence_versions`, `library_events`, and app metadata. Saves must use optimistic version checks. Name/tag search via FTS5; subsequence search via substring/k-mer (not FTS5).

Do not implement this from memory. Use [`docs/STORAGE_DESIGN.md`](docs/STORAGE_DESIGN.md) as the authoritative source and get confirmation first.

## Biological Correctness Rules

Correctness-sensitive areas include parsing fidelity, cloning, primers, CRISPR, codon optimization, protein analysis, restriction enzymes, annotation, translation, and sequencing alignment.

For any such change:

- Add or update golden fixtures in `tests/corpus/`.
- Document fixture source, license, expected result, and edge case.
- Cover circular origin crossing, reverse complement, overlaps, and large sequences when relevant.
- Mark unknowns as `unverified`; do not hide them behind confident UI.

## Data And Network Rules

- User sequences are local by default.
- Network access must be explicit, visible, and off by default unless it is a user-initiated public fetch.
- Never include sequence data in telemetry, crash reports, logs, or support exports.
- Hosted AI must never receive private sequence content without a second explicit user confirmation.
- AI may explain, summarize, and suggest, but biological conclusions must come from deterministic verification.

## Editing Norms

- Prefer small, reversible changes by milestone. The repo is under git: commit one independent, revertible commit per completed task (P-0.x / T-x), with the milestone item and verification evidence in the message; never mix unrelated changes.
- Keep individual files short enough to read in roughly one screen; split by responsibility when a file outgrows that. Long files are allowed only when genuinely necessary (e.g. the existing OVE port).
- Preserve Redux and OVE data flow unless a milestone explicitly requires a narrow adapter.
- Keep new dependencies rare and justified.
- Use structured parsers and existing libraries for biological formats; avoid ad hoc parsing.
- Use `rg` for code search; make minimal, reviewable edits with whatever edit tooling your agent provides.
- Do not touch unrelated dirty files.

## PR Verification Checklist

Every PR/change should answer:

- Which milestone item does this satisfy?
- Which checks ran?
- Which smoke checklist items were exercised?
- Did UI strings update both languages?
- Did dependencies, fonts, biological data, or licenses change?
- Are any biological claims still unverified?
