#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const tauri = JSON.parse(
  await readFile(join(root, "src-tauri/tauri.conf.json"), "utf8"),
);
const target = join(root, "src-tauri/target/release");

if (process.platform === "darwin") {
  const expected = await readFile(join(root, "src-tauri/icons/icon.icns"));
  const app = join(target, "bundle/macos", `${tauri.productName}.app`);
  const bundled = await readFile(join(app, "Contents/Resources/icon.icns"));
  assert.deepEqual(
    bundled,
    expected,
    "macOS bundle must contain the generated CloneBench ICNS",
  );

  const plist = await readFile(join(app, "Contents/Info.plist"), "utf8");
  assert.match(
    plist,
    /<key>CFBundleIconFile<\/key>\s*<string>icon\.icns<\/string>/,
  );
  console.log(`Verified CloneBench icon in ${app}`);
} else if (process.platform === "win32") {
  const ico = await readFile(join(root, "src-tauri/icons/icon.ico"));
  const count = ico.readUInt16LE(4);
  const images = Array.from({ length: count }, (_, index) => {
    const entry = 6 + index * 16;
    const size = ico.readUInt32LE(entry + 8);
    const offset = ico.readUInt32LE(entry + 12);
    return ico.subarray(offset, offset + size);
  });

  const executablePath = join(target, `${tauri.mainBinaryName}.exe`);
  const executable = await readFile(executablePath);
  assert.ok(
    images.some((image) => executable.indexOf(image) !== -1),
    "Windows executable must embed an image from the generated CloneBench ICO",
  );
  console.log(`Verified CloneBench icon in ${executablePath}`);
} else {
  console.log(
    `Bundle icon verification is not configured for ${process.platform}`,
  );
}
