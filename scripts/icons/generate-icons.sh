#!/usr/bin/env bash
# Regenerate CloneBench's desktop bundle icons from the canonical SVG source.
# Tauri also emits mobile assets; this desktop project intentionally copies only
# the PNG/ICNS/ICO and Windows Store files consumed by its current bundles.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SOURCE="$ROOT/src-tauri/app-icon.svg"
OUTPUT="$ROOT/src-tauri/icons"
TEMP="$(mktemp -d "${TMPDIR:-/tmp}/clonebench-icons.XXXXXX")"
trap 'rm -rf "$TEMP"' EXIT

if ! command -v cargo >/dev/null 2>&1; then
  echo "cargo is required to generate Tauri icons" >&2
  exit 1
fi

cargo tauri icon "$SOURCE" --output "$TEMP"

DESKTOP_ASSETS=(
  32x32.png
  64x64.png
  128x128.png
  128x128@2x.png
  icon.png
  icon.icns
  icon.ico
  StoreLogo.png
  Square30x30Logo.png
  Square44x44Logo.png
  Square71x71Logo.png
  Square89x89Logo.png
  Square107x107Logo.png
  Square142x142Logo.png
  Square150x150Logo.png
  Square284x284Logo.png
  Square310x310Logo.png
)

mkdir -p "$OUTPUT"
for asset in "${DESKTOP_ASSETS[@]}"; do
  install -m 0644 "$TEMP/$asset" "$OUTPUT/$asset"
done

node "$ROOT/scripts/icons/write-icon-manifest.mjs"
echo "Generated ${#DESKTOP_ASSETS[@]} desktop icons from src-tauri/app-icon.svg"
