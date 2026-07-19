// Contract tests for the T7 cross-platform CI workflow.
//
// Fixture source/license: .github/workflows/ci.yml is project-authored CI
// metadata. Expected values come from docs/MILESTONE.md T7 acceptance:
// Windows + macOS install, check-types, lint, test, Tauri build, and artifacts.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const workflow = await readFile(
  new URL("../../.github/workflows/ci.yml", import.meta.url),
  "utf8",
);

const uncommentedWorkflow = workflow
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("#"))
  .join("\n");

const assertIncludes = (needle) => {
  assert.ok(
    uncommentedWorkflow.includes(needle),
    `Expected CI workflow to include: ${needle}`,
  );
};

test("T7 CI runs on macOS and Windows", () => {
  assertIncludes("runs-on: ${{ matrix.os }}");
  assertIncludes("os: [macos-latest, windows-latest]");
  assertIncludes("fail-fast: false");
});

test("T7 CI keeps the local verification contract in the platform matrix", () => {
  for (const command of [
    "corepack yarn install --frozen-lockfile",
    "corepack yarn check-types",
    "corepack yarn lint",
    "corepack yarn test",
    "corepack yarn test:corpus",
    "corepack yarn check:licenses",
    "corepack yarn check:fonts",
    "cargo test --locked --manifest-path src-tauri/Cargo.toml",
    "corepack yarn build",
  ]) {
    assertIncludes(command);
  }
});

test("T7 CI builds unsigned Tauri bundles and uploads artifacts", () => {
  assertIncludes('cargo install tauri-cli --version "^2" --locked');
  assertIncludes("cargo tauri build --ci --no-sign");
  assertIncludes("name: Verify bundled app icon");
  assertIncludes("corepack yarn icons:verify-bundle");
  assertIncludes("actions/upload-artifact@v4");
  assertIncludes("name: clonebench-${{ matrix.os }}");
  assertIncludes("path: src-tauri/target/release/bundle/**");
  assertIncludes("if-no-files-found: error");
});

test("T7 CI lists platform bundles and writes downloadable checksums", () => {
  assertIncludes("name: List bundle artifacts");
  assertIncludes('find "$bundle_dir"');
  assertIncludes("name: Generate bundle checksums");
  assertIncludes(
    'checksum_file="$bundle_dir/clonebench-${{ matrix.os }}-sha256.txt"',
  );
  assertIncludes('createHash("sha256")');
  assertIncludes('console.log(fs.readFileSync(output, "utf8"));');
});
