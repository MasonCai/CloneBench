import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("desktop workspaces stay in the release entry graph", async () => {
  const router = await read("../../src/router/index.tsx");

  for (const page of ["Editor", "SequencingResults", "Tools"]) {
    assert.match(router, new RegExp(`import ${page} from \"@/pages/${page}\"`));
  }
  assert.match(router, /import Library from "@\/pages\/Library"/);
  assert.doesNotMatch(router, /lazy\(\(\) => import\(/);
  assert.doesNotMatch(router, /<Suspense/);
  assert.match(router, /<Editor \{\.\.\.routeProps\} \/>/);
  assert.match(router, /<Tools \{\.\.\.routeProps\} \/>/);
  assert.match(
    router,
    /<SequencingResults \{\.\.\.routeProps\} surface="data" \/>/,
  );
  assert.match(
    router,
    /<SequencingResults \{\.\.\.routeProps\} surface="task" \/>/,
  );
});

test("the global store does not import the OVE UI barrel", async () => {
  const store = await read("../../src/store.ts");

  assert.match(store, /from "\.\/view\/redux"/);
  assert.doesNotMatch(store, /from "\.\/view"/);
});

test("production bundling does not force React into circular vendor chunks", async () => {
  const vite = await read("../../vite.config.js");

  assert.doesNotMatch(vite, /return "framework"/);
  assert.doesNotMatch(vite, /return `blueprint-/);
  assert.doesNotMatch(vite, /return `teselagen-/);
});
