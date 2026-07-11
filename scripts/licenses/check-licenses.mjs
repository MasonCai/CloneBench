#!/usr/bin/env node
// Dependency license gate for local engineering checks.
// This is not legal advice; it catches unknown and copyleft-only licenses before release.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const NODE_MODULES = path.join(ROOT, "node_modules");
const CARGO_MANIFEST = path.join(ROOT, "src-tauri", "Cargo.toml");

const COPYLEFT_PATTERN = /\b(?:AGPL|GPL|LGPL)-?\d/i;
const PERMISSIVE_ALTERNATIVE_PATTERN =
  /\b(?:MIT|Apache-?2\.0|BSD-[23]-Clause|ISC|0BSD|Zlib|CC0-1\.0|Unlicense|NCSA|BlueOak-1\.0\.0)\b/i;
const MANUAL_REVIEW_PATTERN =
  /\b(?:SEE LICENSE IN|license-file:|MPL-2\.0|EPL-|CDDL-)\b/i;

const REVIEWED_NPM_LICENSE_OVERRIDES = new Map([
  [
    "bufferpack@0.0.6",
    {
      license: "BSD-3-Clause",
      note: "package.json omits license; root LICENSE is BSD-3-Clause text",
    },
  ],
]);

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function relativePath(filePath) {
  return path.relative(ROOT, filePath).replaceAll(path.sep, "/");
}

function stringifyLicense(value) {
  if (!value) return "UNKNOWN";
  if (typeof value === "string") return normalizeLicenseText(value);
  if (Array.isArray(value)) {
    return value.map(stringifyLicense).join(" OR ");
  }
  if (typeof value === "object") {
    if (value.type) return normalizeLicenseText(value.type);
    if (value.name) return normalizeLicenseText(value.name);
    return JSON.stringify(value);
  }
  return String(value);
}

function normalizeLicenseText(value) {
  return value
    .replace(/^Apache 2\.0$/i, "Apache-2.0")
    .replace(/^BSD$/i, "BSD-3-Clause")
    .trim();
}

function noticeFiles(packageDir) {
  const names = fs.existsSync(packageDir) ? fs.readdirSync(packageDir) : [];
  return names
    .filter((name) =>
      /^(licen[cs]e|notice|copying|copyright)(\..*)?$/i.test(name),
    )
    .sort();
}

function collectNodePackageDirs(nodeModulesDir, output = []) {
  if (!fs.existsSync(nodeModulesDir)) return output;

  for (const entry of fs.readdirSync(nodeModulesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const entryPath = path.join(nodeModulesDir, entry.name);

    if (entry.name.startsWith("@")) {
      for (const scoped of fs.readdirSync(entryPath, { withFileTypes: true })) {
        if (!scoped.isDirectory()) continue;
        const packageDir = path.join(entryPath, scoped.name);
        addNodePackageDir(packageDir, output);
      }
      continue;
    }

    addNodePackageDir(entryPath, output);
  }

  return output;
}

function addNodePackageDir(packageDir, output) {
  if (fs.existsSync(path.join(packageDir, "package.json"))) {
    output.push(packageDir);
  }
  collectNodePackageDirs(path.join(packageDir, "node_modules"), output);
}

function dedupeRecords(records) {
  const byKey = new Map();

  for (const record of records) {
    const key = `${record.ecosystem}:${record.name}@${record.version}:${record.license}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...record, paths: [record.path] });
      continue;
    }
    existing.direct ||= record.direct;
    existing.paths.push(record.path);
    existing.noticeFiles = Array.from(
      new Set([...existing.noticeFiles, ...record.noticeFiles]),
    ).sort();
  }

  return [...byKey.values()].sort((a, b) =>
    `${a.ecosystem}:${a.name}@${a.version}`.localeCompare(
      `${b.ecosystem}:${b.name}@${b.version}`,
    ),
  );
}

function collectNpmRecords() {
  const rootPackage = readJson(path.join(ROOT, "package.json"));
  const directNames = new Set([
    ...Object.keys(rootPackage.dependencies ?? {}),
    ...Object.keys(rootPackage.devDependencies ?? {}),
  ]);

  if (!fs.existsSync(NODE_MODULES)) {
    throw new Error(
      "node_modules not found; run `corepack yarn install --frozen-lockfile`",
    );
  }

  const records = collectNodePackageDirs(NODE_MODULES).map((packageDir) => {
    const manifest = readJson(path.join(packageDir, "package.json"));
    const override = REVIEWED_NPM_LICENSE_OVERRIDES.get(
      `${manifest.name}@${manifest.version}`,
    );
    const rawLicense = stringifyLicense(manifest.license ?? manifest.licenses);
    return {
      ecosystem: "npm",
      name: manifest.name ?? relativePath(packageDir),
      version: manifest.version ?? "0.0.0",
      license:
        rawLicense === "UNKNOWN" && override ? override.license : rawLicense,
      licenseNote: rawLicense === "UNKNOWN" && override ? override.note : "",
      direct: directNames.has(manifest.name),
      path: relativePath(packageDir),
      noticeFiles: noticeFiles(packageDir),
    };
  });

  return dedupeRecords(records);
}

function collectCargoRecords() {
  if (!fs.existsSync(CARGO_MANIFEST)) return [];

  const metadata = JSON.parse(
    execFileSync(
      "cargo",
      [
        "metadata",
        "--locked",
        "--format-version",
        "1",
        "--manifest-path",
        CARGO_MANIFEST,
      ],
      {
        cwd: ROOT,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      },
    ),
  );

  const rootPackageId = metadata.resolve?.root;

  const records = metadata.packages
    .filter((pkg) => pkg.id !== rootPackageId)
    .map((pkg) => ({
      ecosystem: "cargo",
      name: pkg.name,
      version: pkg.version,
      license: pkg.license
        ? normalizeLicenseText(pkg.license)
        : pkg.license_file
          ? `license-file:${pkg.license_file}`
          : "UNKNOWN",
      direct: false,
      path: pkg.manifest_path,
      noticeFiles: [],
      licenseNote: "",
    }));

  return dedupeRecords(records);
}

function classifyRecord(record) {
  const license = record.license.trim();
  const lowered = license.toLowerCase();

  if (
    !license ||
    lowered === "unknown" ||
    lowered === "unlicensed" ||
    lowered === "not specified" ||
    lowered === "n/a"
  ) {
    return "fail";
  }

  if (COPYLEFT_PATTERN.test(license)) {
    if (
      /\bOR\b/i.test(license) &&
      PERMISSIVE_ALTERNATIVE_PATTERN.test(license)
    ) {
      return "choice";
    }
    return "fail";
  }

  if (MANUAL_REVIEW_PATTERN.test(license)) {
    return "review";
  }

  return "ok";
}

function groupByLicense(records) {
  const counts = new Map();
  for (const record of records) {
    counts.set(record.license, (counts.get(record.license) ?? 0) + 1);
  }
  return [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
}

function formatRecord(record) {
  const direct = record.direct ? " direct" : "";
  const notices = record.noticeFiles.length
    ? ` notices=${record.noticeFiles.join(",")}`
    : "";
  const note = record.licenseNote ? ` note=${record.licenseNote}` : "";
  return `- ${record.ecosystem}:${record.name}@${record.version}${direct} license=${record.license}${notices}${note}`;
}

function printSection(title, rows, limit = 20) {
  if (!rows.length) return;
  console.log(title);
  for (const row of rows.slice(0, limit)) {
    console.log(row);
  }
  if (rows.length > limit) {
    console.log(`- ... ${rows.length - limit} more`);
  }
  console.log();
}

const npmRecords = collectNpmRecords();
const cargoRecords = collectCargoRecords();
const records = [...npmRecords, ...cargoRecords];

const failures = [];
const choices = [];
const reviews = [];
for (const record of records) {
  const classification = classifyRecord(record);
  if (classification === "fail") failures.push(record);
  if (classification === "choice") choices.push(record);
  if (classification === "review") reviews.push(record);
}

const teselagenRecords = npmRecords.filter((record) =>
  record.name.startsWith("@teselagen/"),
);
const teselagenNoticeGaps = teselagenRecords.filter(
  (record) => record.noticeFiles.length === 0,
);
const directNonStandard = npmRecords.filter(
  (record) =>
    record.direct &&
    !/^(MIT|Apache-2\.0|BSD-[23]-Clause|ISC|0BSD)$/i.test(record.license),
);

console.log("=== ibioflow license status ===");
console.log(`npm packages      : ${npmRecords.length}`);
console.log(`cargo crates      : ${cargoRecords.length}`);
console.log(`total records     : ${records.length}`);
console.log();

printSection(
  "License groups:",
  groupByLicense(records).map(([license, count]) => `- ${license}: ${count}`),
  30,
);

printSection(
  "Copyleft-option records; use the permissive alternative and preserve notices:",
  choices.map(formatRecord),
);

printSection("Manual-review records:", reviews.map(formatRecord));

printSection(
  "Direct npm dependencies outside MIT/Apache/BSD/ISC/0BSD:",
  directNonStandard.map(formatRecord),
);

printSection(
  "@teselagen packages without root LICENSE/NOTICE files in the npm tarball:",
  teselagenNoticeGaps.map(formatRecord),
);

if (failures.length) {
  printSection(
    "Blocking license records:",
    failures.map(formatRecord),
    failures.length,
  );
  console.error(
    "license check failed: unknown, unlicensed, or copyleft-only records were found",
  );
  process.exit(1);
}

console.log(
  "[ok] no unknown, unlicensed, or copyleft-only dependency licenses found",
);
console.log(
  "[note] this script is an engineering gate; release still needs human notice/legal review",
);
