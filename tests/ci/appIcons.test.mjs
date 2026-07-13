// T7 regression guard for desktop bundle branding.
//
// Fixture source/license: src-tauri/app-icon.svg is project-authored artwork
// based on CloneBench's in-app plasmid mark. The forbidden hashes below are
// the Tauri scaffold assets that previously leaked into release bundles.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);
const read = (path) => readFile(new URL(path, root));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const forbiddenTauriHashes = new Set([
  "19b4fec485db7df51a691fcce72a3dd6f983e754fc4262da7154e4a4c688f69e",
  "6c7660390d65217fe8de0892862254f47aee77e0af7096c75b8bfe168c5403f7",
  "1c6782dc65c8111c12cbc1882a0fea5e71ab8e51b18da2ce9580f5c88860ed02",
  "54f7a0f58c96a4b023c1edc4b53fc443e27dace50e345f6936fa29bc20f785ca",
  "fec1e2080ca73cd4c4a123b23b1cd364059a8a8efeba3076e21dfefed390693b",
  "65fb570cb0e61ffce02ad67784cb200a0bf058400300980a46fa0d0c8f43a77a",
  "ea0b7c5d4b1d1ab9c91d2f7c9b069c8df4557b0649a5777d47332cde610262",
  "cc72279c41b4ed343e8db7e7541ceef7b6b23edaa83d4e7338421dfcb8d63c33",
  "9733a89c539115de3c49bd06720bfc99639d9a918f5df48a810e267cf3554119",
  "10be9840e58fb018eb9029601d42008e16c0c9cfa66b8f9467fee94f600160d4",
  "2937fc83324cd9a1fddcfefd5927c791af31996a6840bfb3e2f1d578ad4129de",
  "12aed0e7ee06cb631427dc9da72c0c7ecf03857fbc4884d0c31f78314feb6c7f",
  "91a54024dd47230991546088f2e75d3e3199b3ccc9fe40f3f6b7d3bf1cbf7776",
  "3dc10493b7de48a61de58f768f8a5708d3a44a068c148cedf0502b9b9b71ba5d",
  "392206b573a809997f3ff16fe68f456a52e931c372107eade9572b329bbe3321",
  "273cd669e07c455ad1c7c095890a37984652157cee73128a867300067dfb80e7",
]);

const pngDimensions = (bytes) => {
  assert.equal(bytes.subarray(1, 4).toString("ascii"), "PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

test("Tauri config references the complete CloneBench desktop icon set", async () => {
  const config = JSON.parse(await read("src-tauri/tauri.conf.json"));
  assert.deepEqual(config.bundle.icon, [
    "icons/32x32.png",
    "icons/64x64.png",
    "icons/128x128.png",
    "icons/128x128@2x.png",
    "icons/icon.icns",
    "icons/icon.ico",
  ]);

  await Promise.all(
    config.bundle.icon.map((path) => read(`src-tauri/${path}`)),
  );
});

test("generated PNGs have the expected square dimensions", async () => {
  const sizes = new Map([
    ["32x32.png", 32],
    ["64x64.png", 64],
    ["128x128.png", 128],
    ["128x128@2x.png", 256],
    ["icon.png", 512],
  ]);

  for (const [name, size] of sizes) {
    assert.deepEqual(
      pngDimensions(await read(`src-tauri/icons/${name}`)),
      [size, size],
      name,
    );
  }
});

test("ICO and ICNS include modern desktop size representations", async () => {
  const ico = await read("src-tauri/icons/icon.ico");
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0]);
  const count = ico.readUInt16LE(4);
  const icoSizes = Array.from({ length: count }, (_, index) => {
    const width = ico[6 + index * 16];
    return width === 0 ? 256 : width;
  });
  assert.deepEqual(
    icoSizes.sort((a, b) => a - b),
    [16, 24, 32, 48, 64, 256],
  );

  const icns = await read("src-tauri/icons/icon.icns");
  assert.equal(icns.subarray(0, 4).toString("ascii"), "icns");
  const representations = new Set();
  for (let offset = 8; offset < icns.length; ) {
    representations.add(icns.subarray(offset, offset + 4).toString("ascii"));
    const length = icns.readUInt32BE(offset + 4);
    assert.ok(length >= 8, "invalid ICNS block length");
    offset += length;
  }
  for (const representation of ["ic07", "ic08", "ic09", "ic10"]) {
    assert.ok(representations.has(representation), representation);
  }
});

test("no shipped desktop asset is a known Tauri scaffold icon", async () => {
  const assets = [
    "32x32.png",
    "64x64.png",
    "128x128.png",
    "128x128@2x.png",
    "icon.png",
    "icon.icns",
    "icon.ico",
    "StoreLogo.png",
    "Square30x30Logo.png",
    "Square44x44Logo.png",
    "Square71x71Logo.png",
    "Square89x89Logo.png",
    "Square107x107Logo.png",
    "Square142x142Logo.png",
    "Square150x150Logo.png",
    "Square284x284Logo.png",
    "Square310x310Logo.png",
  ];

  for (const asset of assets) {
    assert.ok(
      !forbiddenTauriHashes.has(sha256(await read(`src-tauri/icons/${asset}`))),
      `${asset} must not use a Tauri scaffold icon`,
    );
  }
});

test("generated assets match the checked-in canonical-source manifest", async () => {
  const manifest = JSON.parse(await read("src-tauri/icons/manifest.json"));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.source, "../app-icon.svg");
  assert.equal(
    manifest.sourceSha256,
    sha256(await read("src-tauri/app-icon.svg")),
  );

  for (const [asset, expectedHash] of Object.entries(manifest.assets)) {
    assert.equal(sha256(await read(`src-tauri/icons/${asset}`)), expectedHash);
  }
});

test("desktop, favicon, and in-app marks share the CloneBench ocean palette", async () => {
  const source = (await read("src-tauri/app-icon.svg")).toString("utf8");
  const favicon = (await read("public/clonebench.svg")).toString("utf8");
  const rail = (await read("src/components/SideRail/index.tsx")).toString(
    "utf8",
  );

  for (const artwork of [source, favicon]) {
    assert.match(artwork, /#155e85/i);
    assert.match(artwork, /#4aa6c6/i);
    assert.doesNotMatch(artwork, /#ffc131|#24c8db|#b17832/i);
  }
  assert.match(rail, /ibf-rail__logo-backbone/);
  assert.match(rail, /ibf-rail__logo-feature/);
});
