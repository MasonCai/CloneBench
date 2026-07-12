// Compliance regression for T6 font replacement.
//
// Fixture source/license: project-authored file inventory checks. The expected
// bundled font is Source Code Pro under SIL OFL-1.1.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const sourceRoot = join(repoRoot, "src");
const sourceCodeProFont = join(
  sourceRoot,
  "view/fonts/source-code-pro/SourceCodePro-Regular.woff2",
);
const sourceCodeProLicense = join(
  sourceRoot,
  "view/fonts/source-code-pro/LICENSE.md",
);

const textExtensions = new Set([
  ".css",
  ".html",
  ".js",
  ".jsx",
  ".json",
  ".md",
  ".ts",
  ".tsx",
]);

const extensionOf = (path) => {
  const match = path.match(/\.[^.]+$/);
  return match ? match[0].toLowerCase() : "";
};

const walk = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) return walk(path);
    return [path];
  });

const proprietaryMonospacePattern = /\b(?:Menlo|Monaco|SFMono-Regular)\b/;

test("source tree has no bundled or referenced Apple monospace fonts", () => {
  const files = walk(sourceRoot);
  const proprietaryFontFiles = files
    .map((path) => relative(repoRoot, path))
    .filter((path) => /(?:menlo|monaco|sfmono)/i.test(path));
  assert.deepEqual(proprietaryFontFiles, []);

  const matches = [];
  for (const path of files) {
    if (!textExtensions.has(extensionOf(path))) continue;
    const text = readFileSync(path, "utf8");
    if (proprietaryMonospacePattern.test(text)) {
      matches.push(relative(repoRoot, path));
    }
  }
  assert.deepEqual(matches, []);
});

test("Source Code Pro OFL font asset and license are bundled", () => {
  assert.equal(statSync(sourceCodeProFont).isFile(), true);
  const license = readFileSync(sourceCodeProLicense, "utf8");
  assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/);
});
