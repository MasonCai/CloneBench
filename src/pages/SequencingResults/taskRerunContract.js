// Frozen task inputs need an explicit order: sample grouping stores readIndexes,
// while task input ids are UUIDs and therefore cannot reconstruct that order.
// Older snapshots without ordinals are blocked rather than guessed.

const ordinal = (value) =>
  Number.isInteger(value) && value >= 0 ? value : null;

export const orderFrozenAssetInputs = (inputs) => {
  const records = (Array.isArray(inputs) ? inputs : []).map((input) => {
    let snapshot;
    try {
      snapshot = JSON.parse(input.snapshotJson);
    } catch {
      throw new Error("frozen_input_order_missing");
    }
    const inputIndex = ordinal(snapshot?.inputIndex);
    const readIndex =
      input.role === "read" ? ordinal(snapshot?.readIndex) : null;
    if (inputIndex === null || (input.role === "read" && readIndex === null)) {
      throw new Error("frozen_input_order_missing");
    }
    return { input, inputIndex, readIndex };
  });

  const inputIndexes = records.map((record) => record.inputIndex);
  if (new Set(inputIndexes).size !== inputIndexes.length) {
    throw new Error("frozen_input_order_invalid");
  }
  const readIndexes = records
    .filter((record) => record.input.role === "read")
    .map((record) => record.readIndex)
    .sort((left, right) => left - right);
  if (readIndexes.length === 0) {
    throw new Error("frozen_read_order_missing");
  }
  if (readIndexes.some((value, index) => value !== index)) {
    throw new Error("frozen_read_order_invalid");
  }
  return records.sort((left, right) => left.inputIndex - right.inputIndex);
};
