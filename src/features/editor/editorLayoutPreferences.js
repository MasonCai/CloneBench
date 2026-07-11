export const EDITOR_LAYOUT_STORAGE_KEY = "clonebench:editor-layout:v1";
export const EDITOR_LAYOUT_WORKFLOWS = Object.freeze([
  "editor",
  "tool",
  "verify",
]);
export const EDITOR_LAYOUT_MODES = Object.freeze([
  "balanced",
  "map",
  "sequence",
  "analysis",
  "verify",
]);
export const EDITOR_DOCK_MIN_WIDTH = 280;
export const EDITOR_DOCK_MAX_WIDTH = 520;

const DEFAULTS = Object.freeze({
  dockWidths: Object.freeze({ editor: 320, tool: 520, verify: 360 }),
  modes: Object.freeze({
    editor: "balanced",
    tool: "analysis",
    verify: "verify",
  }),
  schemaVersion: 1,
  tabsExpanded: true,
  verifyHeight: 420,
});

const asStorage = (storage) => {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
};

export const clampEditorDockWidth = (value) => {
  const width = Number(value);
  if (!Number.isFinite(width)) return EDITOR_DOCK_MIN_WIDTH;
  return Math.min(
    EDITOR_DOCK_MAX_WIDTH,
    Math.max(EDITOR_DOCK_MIN_WIDTH, Math.round(width)),
  );
};

export const clampVerifyPanelHeight = (value) => {
  const height = Number(value);
  if (!Number.isFinite(height)) return DEFAULTS.verifyHeight;
  return Math.min(640, Math.max(220, Math.round(height)));
};

export const defaultEditorLayoutPreferences = () => ({
  dockWidths: { ...DEFAULTS.dockWidths },
  modes: { ...DEFAULTS.modes },
  schemaVersion: 1,
  tabsExpanded: true,
  verifyHeight: DEFAULTS.verifyHeight,
});

const validWorkflow = (value) => EDITOR_LAYOUT_WORKFLOWS.includes(value);
const validMode = (value) => EDITOR_LAYOUT_MODES.includes(value);

export const normalizeEditorLayoutPreferences = (value) => {
  const defaults = defaultEditorLayoutPreferences();
  if (!value || typeof value !== "object" || value.schemaVersion !== 1) {
    return defaults;
  }
  for (const workflow of EDITOR_LAYOUT_WORKFLOWS) {
    const mode = value.modes?.[workflow];
    const width = value.dockWidths?.[workflow];
    defaults.modes[workflow] = validMode(mode)
      ? mode
      : DEFAULTS.modes[workflow];
    defaults.dockWidths[workflow] = Number.isFinite(Number(width))
      ? clampEditorDockWidth(width)
      : DEFAULTS.dockWidths[workflow];
  }
  defaults.tabsExpanded =
    typeof value.tabsExpanded === "boolean"
      ? value.tabsExpanded
      : DEFAULTS.tabsExpanded;
  defaults.verifyHeight = clampVerifyPanelHeight(value.verifyHeight);
  return defaults;
};

export const writeEditorLayoutPreferences = (preferences, storage) => {
  const target = asStorage(storage);
  if (!target?.setItem) return false;
  try {
    target.setItem(
      EDITOR_LAYOUT_STORAGE_KEY,
      JSON.stringify(normalizeEditorLayoutPreferences(preferences)),
    );
    return true;
  } catch {
    return false;
  }
};

export const readEditorLayoutPreferences = (storage) => {
  const target = asStorage(storage);
  if (!target?.getItem) return defaultEditorLayoutPreferences();
  try {
    const raw = target.getItem(EDITOR_LAYOUT_STORAGE_KEY);
    if (!raw) return defaultEditorLayoutPreferences();
    const parsed = JSON.parse(raw);
    const normalized = normalizeEditorLayoutPreferences(parsed);
    if (JSON.stringify(parsed) !== JSON.stringify(normalized)) {
      writeEditorLayoutPreferences(normalized, target);
    }
    return normalized;
  } catch {
    const fallback = defaultEditorLayoutPreferences();
    writeEditorLayoutPreferences(fallback, target);
    return fallback;
  }
};

export const updateEditorLayoutPreference = (
  preferences,
  { dockWidth, mode, tabsExpanded, verifyHeight, workflow } = {},
) => {
  const next = normalizeEditorLayoutPreferences(preferences);
  if (validWorkflow(workflow)) {
    if (validMode(mode)) next.modes[workflow] = mode;
    if (dockWidth !== undefined) {
      next.dockWidths[workflow] = clampEditorDockWidth(dockWidth);
    }
  }
  if (typeof tabsExpanded === "boolean") {
    next.tabsExpanded = tabsExpanded;
  }
  if (verifyHeight !== undefined) {
    next.verifyHeight = clampVerifyPanelHeight(verifyHeight);
  }
  return next;
};
