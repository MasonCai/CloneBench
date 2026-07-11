#!/usr/bin/env bash
# scripts/verify.sh — aggregate local checks for ibioflow.
# Skips are always explicit (never silent). Exits non-zero only on real failures.
# Tooling not yet introduced (test runner, corpus scripts) is reported as [skip].
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

FAIL=0

run() { # run <name> <cmd...>
  local name="$1"; shift
  echo "=== $name ==="
  if "$@"; then echo "[ok] $name"; else echo "[FAIL] $name"; FAIL=1; fi
  echo
}

skip() { # skip <name> <reason>
  echo "=== $1 ==="
  echo "[skip] $2"
  echo
}

run "check-types" corepack yarn check-types
run "build"       corepack yarn build
run "lint"        corepack yarn lint
run "test"        corepack yarn test
run "licenses"    corepack yarn check:licenses
run "fonts"       corepack yarn check:fonts

if [ -f scripts/corpus/verify-corpus.mjs ]; then
  run "corpus" node scripts/corpus/verify-corpus.mjs
else
  skip "corpus" "scripts/corpus/verify-corpus.mjs not present (added in P-0.5)"
fi

if [ -d src-tauri ]; then
  if command -v cargo >/dev/null 2>&1; then
    # cargo test compiles AND runs the storage/safety/security/perf suite
    # (subsumes cargo check); keeps the local gate in step with CI.
    run "cargo test" cargo test --locked --manifest-path src-tauri/Cargo.toml
  else
    echo "=== cargo test ==="
    echo "[FAIL] cargo not found"
    echo
    FAIL=1
  fi
else
  skip "cargo test" "no src-tauri directory"
fi

if [ "$FAIL" -ne 0 ]; then
  echo "verify: FAILED"
  exit 1
fi
echo "verify: OK (skips noted above are expected at this milestone)"
