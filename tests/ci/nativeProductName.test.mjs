// Contract tests for the native CloneBench app identity.
//
// Fixture source/license: src-tauri/tauri.conf.json, src-tauri/Cargo.toml,
// and src-tauri/Cargo.lock are project-authored metadata. Expected values come
// from the T7 product-name alignment task: user-facing native labels should be
// CloneBench while the bundle identifier remains stable for local data continuity.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const tauriConfigText = await readFile(
  new URL("../../src-tauri/tauri.conf.json", import.meta.url),
  "utf8",
);
const tauriConfig = JSON.parse(tauriConfigText);
const cargoToml = await readFile(
  new URL("../../src-tauri/Cargo.toml", import.meta.url),
  "utf8",
);
const cargoLock = await readFile(
  new URL("../../src-tauri/Cargo.lock", import.meta.url),
  "utf8",
);

const readTomlStringValue = (toml, section, key) => {
  const header = `[${section}]`;
  const sectionStart = toml.indexOf(`${header}\n`);

  assert.notEqual(sectionStart, -1, `Expected ${header} in TOML`);

  const bodyStart = sectionStart + header.length;
  const nextSectionStart = toml.indexOf("\n[", bodyStart);
  const sectionBody =
    nextSectionStart === -1
      ? toml.slice(bodyStart)
      : toml.slice(bodyStart, nextSectionStart);
  const valuePattern = new RegExp(`^${key}\\s*=\\s*"([^"]+)"\\s*$`, "m");
  const match = sectionBody.match(valuePattern);

  assert.ok(match, `Expected ${key} string value in ${header}`);

  return match[1];
};

test("native app labels use the CloneBench product name", () => {
  assert.equal(tauriConfig.productName, "CloneBench");
  assert.equal(tauriConfig.mainBinaryName, "CloneBench");
  assert.equal(tauriConfig.app.windows[0].title, "CloneBench");
});

test("native app keeps the existing bundle identifier", () => {
  assert.equal(tauriConfig.identifier, "com.ibioflow.app");
});

test("Cargo package metadata matches the CloneBench app identity", () => {
  assert.equal(readTomlStringValue(cargoToml, "package", "name"), "CloneBench");
  assert.equal(
    readTomlStringValue(cargoToml, "package", "description"),
    "CloneBench desktop molecular cloning workbench",
  );
});

test("Cargo lockfile resolves the native package as CloneBench", () => {
  assert.match(cargoLock, /name = "CloneBench"/);
  assert.doesNotMatch(cargoLock, /name = "iBio-flow"/);
});

test("native metadata does not reintroduce stale user-facing product labels", () => {
  for (const metadata of [tauriConfigText, cargoToml, cargoLock]) {
    assert.doesNotMatch(metadata, /iBio-flow/);
    assert.doesNotMatch(metadata, /iBio flow/i);
  }
});
