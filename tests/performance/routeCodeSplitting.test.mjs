import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("heavy workspaces are loaded behind route-level dynamic imports", async () => {
  const router = await read("../../src/router/index.tsx");

  for (const page of ["Editor", "SequencingResults", "Tools"]) {
    assert.match(
      router,
      new RegExp(`lazy\\(\\(\\) => import\\(\"@/pages/${page}\"\\)\\)`),
    );
  }
  assert.match(router, /<Suspense fallback=\{<RouteLoading \/>\}>/);
  assert.match(router, /import Library from "@\/pages\/Library"/);
  assert.doesNotMatch(
    router,
    /component=\{(?:Editor|SequencingResults|Tools)\}/,
  );
  for (const page of ["Editor", "SequencingResults", "Tools"]) {
    assert.match(
      router,
      new RegExp(`render=\\{\\(routeProps: RouteRenderProps\\) =>`),
    );
    assert.match(router, new RegExp(`<${page} \\{\\.\\.\\.routeProps\\} \\/>`));
  }
});

test("the global store does not import the OVE UI barrel", async () => {
  const store = await read("../../src/store.ts");

  assert.match(store, /from "\.\/view\/redux"/);
  assert.doesNotMatch(store, /from "\.\/view"/);
});

test("large stable dependencies are split into cacheable vendor groups", async () => {
  const vite = await read("../../vite.config.js");

  for (const chunk of ["framework", "blueprint-positioning", "bio-io"]) {
    assert.match(vite, new RegExp(`return \"${chunk}\"`));
  }
  assert.match(vite, /`blueprint-\$\{blueprintPackage\[1\]\}`/);
  assert.match(vite, /`teselagen-\$\{teselagenPackage\[1\]\}`/);
  assert.match(vite, /manualChunks\(id\)/);
});
