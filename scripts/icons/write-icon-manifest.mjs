#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const sourcePath = join(root, "src-tauri/app-icon.svg");
const iconDirectory = join(root, "src-tauri/icons");
const assetNames = [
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

// Tauri emits ICNS representations in parallel, so block order can vary across
// identical runs. Sort the self-contained blocks before hashing/checking in the
// generated asset; macOS does not require a particular representation order.
const icnsPath = join(iconDirectory, "icon.icns");
const icns = await readFile(icnsPath);
if (icns.subarray(0, 4).toString("ascii") !== "icns") {
  throw new Error("Generated icon.icns has an invalid header");
}
const icnsBlocks = [];
for (let offset = 8; offset < icns.length; ) {
  const length = icns.readUInt32BE(offset + 4);
  if (length < 8 || offset + length > icns.length) {
    throw new Error("Generated icon.icns has an invalid block length");
  }
  icnsBlocks.push(icns.subarray(offset, offset + length));
  offset += length;
}
icnsBlocks.sort((left, right) =>
  left.subarray(0, 4).compare(right.subarray(0, 4)),
);
const icnsLength = 8 + icnsBlocks.reduce((sum, block) => sum + block.length, 0);
const icnsHeader = Buffer.alloc(8);
icnsHeader.write("icns", 0, "ascii");
icnsHeader.writeUInt32BE(icnsLength, 4);
await writeFile(icnsPath, Buffer.concat([icnsHeader, ...icnsBlocks]));

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const assets = Object.fromEntries(
  await Promise.all(
    assetNames.map(async (name) => [
      name,
      sha256(await readFile(join(iconDirectory, name))),
    ]),
  ),
);
const manifest = {
  schemaVersion: 1,
  source: "../app-icon.svg",
  sourceSha256: sha256(await readFile(sourcePath)),
  assets,
};

await writeFile(
  join(iconDirectory, "manifest.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
