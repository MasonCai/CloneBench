// Process-memory handoff for the current sequencing batch draft.
//
// File/Blob objects are intentionally kept by reference and never serialized.
// This lets users move between Data and Tasks without losing the current batch,
// while remaining honest about the storage boundary: refresh/app restart clears
// the draft, and nothing is written to localStorage, sessionStorage, or disk.

let currentDraft = null;

export const readSequencingDraftSession = () => currentDraft;

export const stageSequencingDraftSession = (draft) => {
  currentDraft = draft ?? null;
  return currentDraft;
};

export const clearSequencingDraftSession = () => {
  currentDraft = null;
};
