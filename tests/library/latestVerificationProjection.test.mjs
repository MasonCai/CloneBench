// Library verification-status projection contract.
// Fixture source/license: project-authored storage/IPC contract (CC0).

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) =>
  readFile(new URL(path, import.meta.url), { encoding: "utf8" });

test("latest verification status is exposed as one batch command across Rust and TypeScript", async () => {
  const [models, library, commands, main, client] = await Promise.all([
    read("../../src-tauri/src/db/models.rs"),
    read("../../src-tauri/src/db/library.rs"),
    read("../../src-tauri/src/commands/mod.rs"),
    read("../../src-tauri/src/main.rs"),
    read("../../src/services/tauri/libraryClient.ts"),
  ]);

  assert.match(models, /struct LatestVerificationStatus/);
  assert.match(library, /fn list_latest_verification_statuses\(/);
  assert.match(commands, /fn library_list_latest_verification_statuses\(/);
  assert.match(main, /commands::library_list_latest_verification_statuses/);
  assert.match(
    client,
    /listLatestVerificationStatuses: \(sequenceIds: string\[\]\)/,
  );
  assert.match(client, /"library_list_latest_verification_statuses"/);
  assert.match(client, /\{ sequenceIds \}/);
});

test("projection exposes summary and staleness fields but no private evidence payload", async () => {
  const [models, client] = await Promise.all([
    read("../../src-tauri/src/db/models.rs"),
    read("../../src/services/tauri/libraryClient.ts"),
  ]);
  const rustProjection = models.match(
    /pub struct LatestVerificationStatus \{([\s\S]*?)\n\}/,
  )?.[1];
  const tsProjection = client.match(
    /export type LatestVerificationStatus = \{([\s\S]*?)\n\};/,
  )?.[1];
  assert.ok(rustProjection);
  assert.ok(tsProjection);

  for (const field of [
    "sequence_id",
    "record_id",
    "verdict",
    "created_at",
    "sequence_version",
    "current_sequence_version",
    "coverage",
    "variant_count",
    "warning_count",
    "stale",
  ]) {
    assert.match(rustProjection, new RegExp(`pub ${field}:`), field);
  }
  for (const field of [
    "sequenceId",
    "recordId",
    "verdict",
    "createdAt",
    "sequenceVersion",
    "currentSequenceVersion",
    "coverage",
    "variantCount",
    "warningCount",
    "stale",
  ]) {
    assert.match(tsProjection, new RegExp(`${field}:`), field);
  }
  assert.doesNotMatch(
    rustProjection,
    /sequence:|evidence_json|import_report_json|input_files_json/,
  );
  assert.doesNotMatch(
    tsProjection,
    /sequence:|evidenceJson|importReportJson|inputFilesJson/,
  );
});

test("latest selection and warning count use structured persisted fields", async () => {
  const library = await read("../../src-tauri/src/db/library.rs");
  assert.match(library, /ORDER BY latest\.created_at DESC, latest\.rowid DESC/);
  assert.match(library, /get\("blockingErrors"\)/);
  assert.match(library, /get\("formatWarnings"\)/);
  assert.match(library, /get\("lossy"\)/);
  assert.doesNotMatch(library, /contains\([^\n]*warning/i);
});
