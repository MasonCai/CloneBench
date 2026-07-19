// T9-C session document-tab workspace.
// Fixture source/license: project-authored synthetic document metadata (CC0).

import assert from "node:assert/strict";
import test from "node:test";

import {
  createOpenDocumentTabs,
  inferDocumentRole,
} from "../../src/features/editor/openDocumentTabs.js";

test("vector, insert, product, and reference documents remain open together", () => {
  const workspace = createOpenDocumentTabs();
  for (const role of ["vector", "insert", "product", "reference"]) {
    workspace.upsert({ id: role, name: role, path: `/editor/${role}`, role });
  }
  assert.deepEqual(
    workspace.list().map((tab) => tab.role),
    ["vector", "insert", "product", "reference"],
  );
});

test("status updates are document-scoped and closing chooses an adjacent tab", () => {
  const workspace = createOpenDocumentTabs();
  workspace.upsert({ id: "a", name: "A", path: "/editor/a", role: "vector" });
  workspace.upsert({ id: "b", name: "B", path: "/editor/b", role: "insert" });
  workspace.update("a", { dirty: true, stale: true, verification: "warn" });
  assert.deepEqual(
    workspace.list().map(({ dirty, id, stale, verification }) => ({
      dirty,
      id,
      stale,
      verification,
    })),
    [
      { dirty: true, id: "a", stale: true, verification: "warn" },
      { dirty: false, id: "b", stale: false, verification: null },
    ],
  );
  assert.equal(workspace.remove("a").next?.id, "b");
});

test("first save rekeys a draft tab without duplicating the document", () => {
  const workspace = createOpenDocumentTabs();
  workspace.upsert({
    dirty: true,
    id: "new",
    name: "Untitled",
    path: "/editor/new",
    role: "insert",
  });

  workspace.rekey("new", {
    dirty: false,
    id: "saved-id",
    path: "/editor/saved-id",
  });

  assert.deepEqual(workspace.list(), [
    {
      dirty: false,
      id: "saved-id",
      name: "Untitled",
      path: "/editor/saved-id",
      readOnly: false,
      role: "insert",
      stale: false,
      verification: null,
    },
  ]);
});

test("document roles prefer product and reference context over topology", () => {
  assert.equal(inferDocumentRole({ circular: true }), "vector");
  assert.equal(inferDocumentRole({ circular: false }), "insert");
  assert.equal(
    inferDocumentRole({ circular: true, draftRole: "product" }),
    "product",
  );
  assert.equal(
    inferDocumentRole({ circular: true, readOnly: true }),
    "reference",
  );
});
