import assert from "node:assert/strict";
import { test } from "node:test";

import { orderFrozenAssetInputs } from "../../src/pages/SequencingResults/taskRerunContract.js";

const input = (id, inputIndex, readIndex, role = "read") => ({
  role,
  snapshotJson: JSON.stringify({ inputIndex, readIndex }),
  sourceId: id,
});

test("frozen task inputs restore explicit input and read order", () => {
  const ordered = orderFrozenAssetInputs([
    input("read-b", 2, 1),
    input("reference", 0, null, "reference"),
    input("read-a", 1, 0),
  ]);
  assert.deepEqual(
    ordered.map((record) => record.input.sourceId),
    ["reference", "read-a", "read-b"],
  );
});

test("legacy or ambiguous task input order is blocked instead of guessed", () => {
  assert.throws(() => orderFrozenAssetInputs([]), /frozen_read_order_missing/);
  assert.throws(
    () => orderFrozenAssetInputs([input("reference", 0, null, "reference")]),
    /frozen_read_order_missing/,
  );
  assert.throws(
    () =>
      orderFrozenAssetInputs([
        { role: "read", snapshotJson: "{}", sourceId: "legacy" },
      ]),
    /frozen_input_order_missing/,
  );
  assert.throws(
    () =>
      orderFrozenAssetInputs([input("read-a", 0, 0), input("read-b", 0, 1)]),
    /frozen_input_order_invalid/,
  );
  assert.throws(
    () =>
      orderFrozenAssetInputs([input("read-a", 0, 0), input("read-b", 1, 2)]),
    /frozen_read_order_invalid/,
  );
});
