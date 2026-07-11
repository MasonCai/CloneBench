# CloneBench

A **local-first, free, AI-native desktop molecular cloning workbench** — built on Tauri 2 + React + an Open Vector Editor (OVE) port.

> Status: active pre-release development. The local library/editor foundation, context-bound tools, cloning-product provenance, and sequencing-verification records are implemented. Authorized real-instrument AB1/Plasmidsaurus compatibility fixtures and final legal review remain release gates. See [docs/MILESTONE.md](docs/MILESTONE.md).

## Develop

```bash
corepack yarn install --frozen-lockfile   # deps (Yarn 1)
corepack yarn dev                          # Vite frontend at http://localhost:1420
corepack yarn tauri:dev                    # desktop app (needs: cargo install tauri-cli --version '^2')

corepack yarn check-types                  # tsc
corepack yarn lint                         # eslint (scoped to authored code)
corepack yarn test                         # node --test (corpus golden tests)
corepack yarn verify                       # aggregate of the above + cargo check
```

## Docs

- [docs/PRODUCT_NORTH_STAR.md](docs/PRODUCT_NORTH_STAR.md) — product truth source.
- [docs/MILESTONE.md](docs/MILESTONE.md) — ordered tasks + acceptance.
- [docs/EXECUTION_PLAN.md](docs/EXECUTION_PLAN.md) — how/order, directory + script strategy.
- [docs/STORAGE_DESIGN.md](docs/STORAGE_DESIGN.md) — T2 storage design (confirm before implementing).
- [docs/PRE_DEVELOPMENT_AUDIT.md](docs/PRE_DEVELOPMENT_AUDIT.md) — baseline evidence.
- [CLAUDE.md](CLAUDE.md) — guide for automated coding agents.

## License & compliance

Third-party licenses and data-source / privacy red flags are tracked under [docs/compliance/](docs/compliance/). No public build ships while any red flag is open.
