#!/usr/bin/env bash
# scripts/smoke.sh — drive the v0.1 release smoke.
#
# Automates the non-visual prerequisites (headless gate + release bundle build +
# artifact locate), then prints the manual GUI/native checklist that a human
# must run on a desktop. The GUI/native items CANNOT be automated here; this
# script just gets you to the point of running them and tells you exactly what
# to look for. Full list: docs/SMOKE_CHECKLIST.md. Security items: RF-6 in
# docs/compliance/RED_FLAGS.md.
#
# Usage:  bash scripts/smoke.sh            # full: verify + release build + checklist
#         bash scripts/smoke.sh --no-build # skip the (slow) release build
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

NO_BUILD=0
[ "${1:-}" = "--no-build" ] && NO_BUILD=1

echo "================================================================"
echo " CloneBench v0.1 release smoke"
echo "================================================================"

# 1) Headless gate — must be green before a smoke is meaningful.
echo
echo ">> Step 1/3: headless verification gate (scripts/verify.sh)"
if ! bash scripts/verify.sh; then
  echo "[ABORT] verify gate failed — fix before smoking the release." >&2
  exit 1
fi

# 2) Release bundle build (the prerequisite for native + RF-6 CSP smoke).
#    Must be a RELEASE build: `tauri dev` runs Vite HMR which interacts with the
#    CSP and is not representative of what ships.
if [ "$NO_BUILD" -eq 1 ]; then
  echo
  echo ">> Step 2/3: release build SKIPPED (--no-build)"
else
  echo
  echo ">> Step 2/3: release bundle build (cargo tauri build --ci --no-sign)"
  if ! command -v cargo >/dev/null 2>&1; then
    echo "[ABORT] cargo not found." >&2; exit 1
  fi
  if ! cargo tauri --version >/dev/null 2>&1; then
    echo "[info] tauri CLI not found — installing locally (cargo install tauri-cli --version ^2)"
    cargo install tauri-cli --version '^2' --locked || { echo "[ABORT] could not install tauri CLI." >&2; exit 1; }
  fi
  if ! cargo tauri build --ci --no-sign; then
    echo "[ABORT] release build failed." >&2; exit 1
  fi
fi

# 3) Locate the built artifacts.
echo
echo ">> Step 3/3: built bundles"
BUNDLE_DIR="src-tauri/target/release/bundle"
if [ -d "$BUNDLE_DIR" ]; then
  BUNDLE_ARTIFACTS="$(
    find "$BUNDLE_DIR" \
      \( \( -type d -name '*.app' \) -o \( -type f \( -name '*.dmg' -o -name '*.msi' -o -name '*.exe' \) \) \) \
      -print 2>/dev/null
  )"
  if [ -n "$BUNDLE_ARTIFACTS" ]; then
    printf '%s\n' "$BUNDLE_ARTIFACTS"
  else
    echo "  (no bundle files found under $BUNDLE_DIR)"
  fi
  ls -1 "$BUNDLE_DIR" 2>/dev/null | sed 's/^/  bundle type: /'
  CHECKSUM_FILE="$BUNDLE_DIR/clonebench-local-sha256.txt"
  if ! BUNDLE_DIR="$BUNDLE_DIR" CHECKSUM_FILE="$CHECKSUM_FILE" node <<'NODE'
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const root = process.env.BUNDLE_DIR;
const output = process.env.CHECKSUM_FILE;
const files = [];

const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (full === output) continue;
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile()) files.push(full);
  }
};

walk(root);
files.sort();

if (files.length === 0) {
  console.log("  (no bundle files available for checksum)");
} else {
  const lines = files.map((file) => {
    const hash = crypto
      .createHash("sha256")
      .update(fs.readFileSync(file))
      .digest("hex");
    const rel = path.relative(root, file).split(path.sep).join("/");
    return `${hash}  ${rel}`;
  });
  fs.writeFileSync(output, `${lines.join("\n")}\n`);
  console.log(`  checksum: ${output}`);
  console.log(fs.readFileSync(output, "utf8"));
}
NODE
  then
    echo "[ABORT] could not generate bundle checksums." >&2
    exit 1
  fi
else
  echo "  (no $BUNDLE_DIR — run without --no-build, or build on the target OS)"
fi

# 4) Manual checklist — RUN THESE BY HAND on the desktop app you just built.
cat <<'CHECKLIST'

================================================================
 MANUAL smoke — run the built app and verify each (docs/SMOKE_CHECKLIST.md)
================================================================

RF-6 security (release-only; debug does not enforce CSP/fs-scope):
  [ ] App launches and FULLY renders — no white screen, no blank editor/panels
      (a too-strict CSP shows as missing UI). Open devtools console: NO
      "Content-Security-Policy" violation errors.
  [ ] Map export still works (PNG/SVG/PDF) — exercises img-src data:/blob:.
  [ ] CSV/file import still works — exercises the parser path.
  [ ] Export to a folder OUTSIDE ~/Downloads, ~/Documents, ~/Desktop (e.g.
      ~/code) via the Save dialog → file IS written (dialog runtime-grants it).
      If any of the above fail, see RF-6 fallbacks in docs/compliance/RED_FLAGS.md.

T2 persistence:
  [ ] New/import sequence -> save -> close app -> reopen -> data still present.
  [ ] Folder move, recycle-bin restore, version-history restore survive restart.
  [ ] Backup -> mutate -> restore-from-backup returns to backup state.
  [ ] Simulated crash (kill mid-edit) -> reopen -> last committed save intact.

T4 publication export (open results in PPT / Illustrator / Acrobat):
  [ ] Circular + linear maps export SVG, PNG, PDF; files non-empty.
  [ ] PNG at DPI=300 (and try 600) is crisp; SVG/PDF are vector + editable.

T5 auto-annotation:
  [ ] Auto Annotate Features on a seq with T7/M13 sites -> CloneBench common
      features matched (fwd + reverse-complement + origin-crossing), coords ok.

T6 fonts:
  [ ] Sequence/monospace text uses Source Code Pro; no Menlo/Monaco fallback
      misalignment. Check on macOS AND Windows.

T7 package identity:
  [ ] Finder/Dock (macOS) and Explorer/taskbar/installer (Windows) show the
      CloneBench plasmid-ring icon — never the Tauri scaffold icon.

Performance (EXECUTION_PLAN §12; search already verified headless <200ms):
  [ ] BAC (~1.4MB) opens < 3s and is interactive.
  [ ] Library list with >=2000 plasmids scrolls smoothly (~60fps).

After running, record date/commit/platform/result in docs/SMOKE_CHECKLIST.md
"Run Log", and flip RF-6 to resolved if the security items pass.
================================================================
CHECKLIST
