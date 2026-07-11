#!/usr/bin/env node
// T6 font compliance gate.
// Verifies that CloneBench bundles only the approved OFL monospace font and
// that runtime code no longer references proprietary Apple monospace fonts.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

const APPROVED_FONT_DIR = "src/view/fonts/source-code-pro";
const APPROVED_FONT_FILE = `${APPROVED_FONT_DIR}/SourceCodePro-Regular.woff2`;
const APPROVED_LICENSE_FILE = `${APPROVED_FONT_DIR}/LICENSE.md`;
const STYLE_FILE = "src/view/style.css";
const PROPRIETARY_FONT_PATTERN = /\b(?:Menlo|Monaco|SFMono-Regular)\b/;
const FONT_ASSET_PATTERN = /\.(?:ttf|otf|woff2?|eot)$/i;
const TEXT_RUNTIME_PATTERN =
  /^(?:src\/|public\/|index\.html$|vite\.config\.[cm]?[jt]s$|tsconfig(?:\.[^/]+)?\.json$|src-tauri\/)/;
const TEXT_EXT_PATTERN =
  /\.(?:[cm]?[jt]sx?|css|scss|html|json|toml|rs|svg|md|yml|yaml)$/i;

function readUtf8(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

function fail(message) {
  console.error(`[FAIL] ${message}`);
  process.exitCode = 1;
}

function listCandidateFiles() {
  const output = execFileSync(
    "git",
    ["ls-files", "-co", "--exclude-standard", "-z"],
    { cwd: ROOT, encoding: "buffer", stdio: ["ignore", "pipe", "pipe"] },
  );
  return output.toString("utf8").split("\0").filter(Boolean).sort();
}

function existingFile(relativePath) {
  return fs.existsSync(path.join(ROOT, relativePath));
}

const files = listCandidateFiles();

const fontAssets = files.filter((file) => FONT_ASSET_PATTERN.test(file));
const rejectedFontAssets = fontAssets.filter(
  (file) =>
    file !== APPROVED_FONT_FILE && !file.startsWith(`${APPROVED_FONT_DIR}/`),
);

if (rejectedFontAssets.length > 0) {
  fail(
    `unapproved font asset(s): ${rejectedFontAssets.slice(0, 20).join(", ")}`,
  );
}

for (const required of [
  APPROVED_FONT_FILE,
  APPROVED_LICENSE_FILE,
  STYLE_FILE,
]) {
  if (!existingFile(required)) {
    fail(`required font file missing: ${required}`);
  }
}

if (existingFile(APPROVED_FONT_FILE)) {
  const stat = fs.statSync(path.join(ROOT, APPROVED_FONT_FILE));
  if (stat.size <= 0) {
    fail(`approved font file is empty: ${APPROVED_FONT_FILE}`);
  }
}

if (existingFile(APPROVED_LICENSE_FILE)) {
  const license = readUtf8(APPROVED_LICENSE_FILE);
  if (
    !license.includes("SIL OPEN FONT LICENSE") ||
    !license.includes("Version 1.1")
  ) {
    fail(
      `approved font license is not clearly OFL-1.1: ${APPROVED_LICENSE_FILE}`,
    );
  }
}

if (existingFile(STYLE_FILE)) {
  const style = readUtf8(STYLE_FILE);
  if (!style.includes('font-family: "Source Code Pro"')) {
    fail(`${STYLE_FILE} does not define Source Code Pro`);
  }
  if (!style.includes("fonts/source-code-pro/SourceCodePro-Regular.woff2")) {
    fail(`${STYLE_FILE} does not load the approved bundled font`);
  }
}

const runtimeTextFiles = files.filter(
  (file) =>
    TEXT_RUNTIME_PATTERN.test(file) &&
    TEXT_EXT_PATTERN.test(file) &&
    !file.startsWith(`${APPROVED_FONT_DIR}/`),
);

const proprietaryReferences = [];
for (const file of runtimeTextFiles) {
  const absolutePath = path.join(ROOT, file);
  let text;
  try {
    text = fs.readFileSync(absolutePath, "utf8");
  } catch {
    continue;
  }
  if (PROPRIETARY_FONT_PATTERN.test(text)) {
    proprietaryReferences.push(file);
  }
}

if (proprietaryReferences.length > 0) {
  fail(
    `runtime proprietary font reference(s): ${proprietaryReferences
      .slice(0, 20)
      .join(", ")}`,
  );
}

if (process.exitCode) {
  process.exit(process.exitCode);
}

console.log(
  [
    "font compliance: OK",
    `approved font: ${APPROVED_FONT_FILE}`,
    `license: ${APPROVED_LICENSE_FILE}`,
    `runtime files scanned: ${runtimeTextFiles.length}`,
    `font assets scanned: ${fontAssets.length}`,
  ].join("\n"),
);
