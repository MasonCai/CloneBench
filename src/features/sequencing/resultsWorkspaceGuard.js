// Pure state guards for the async sequencing-results workspace. A visual
// disabled state is not enough: file pickers and already-open dialogs can still
// resolve after a run starts, so every async completion must prove it belongs
// to the current input generation.

export const createSequencingRunGuard = () => {
  let generation = 0;
  return Object.freeze({
    begin: () => {
      generation += 1;
      return generation;
    },
    invalidate: () => {
      generation += 1;
      return generation;
    },
    isCurrent: (candidate) => candidate === generation,
    current: () => generation,
  });
};

// Importing a whole file set starts a new batch. A missing GenBank reference
// must never fall back to a file/library reference from the previous batch.
export const referenceStateForImportedSet = (classification) => ({
  refSource: "file",
  libraryRefId: "",
  reference: classification?.reference ?? null,
});
