// Project-authored session metadata only (CC0). No sequence fixture content.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  clearSequencingDraftSession,
  readSequencingDraftSession,
  stageSequencingDraftSession,
} from "../../src/features/sequencing/sequencingDraftSession.js";

test("keeps one draft in process memory and clears it explicitly", () => {
  const file = { name: "sample_F.ab1", content: { opaque: true } };
  const draft = { reads: [file], reference: null };
  assert.equal(stageSequencingDraftSession(draft), draft);
  assert.equal(readSequencingDraftSession(), draft);
  assert.equal(readSequencingDraftSession().reads[0].content, file.content);

  clearSequencingDraftSession();
  assert.equal(readSequencingDraftSession(), null);
});

test("null staging never leaves a stale draft", () => {
  stageSequencingDraftSession({ reads: [] });
  stageSequencingDraftSession(null);
  assert.equal(readSequencingDraftSession(), null);
});

test("session bridge never uses browser or disk persistence", async () => {
  const source = await readFile(
    new URL(
      "../../src/features/sequencing/sequencingDraftSession.js",
      import.meta.url,
    ),
    "utf8",
  );
  const executableSource = source.replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(
    executableSource,
    /(localStorage|sessionStorage|indexedDB|writeFile|invoke\()/,
  );
});
