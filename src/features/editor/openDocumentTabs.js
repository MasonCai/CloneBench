export const DOCUMENT_ROLES = Object.freeze([
  "vector",
  "insert",
  "product",
  "reference",
]);

const normalizeRole = (role) =>
  DOCUMENT_ROLES.includes(role) ? role : "insert";

const normalizeTab = (tab) =>
  Object.freeze({
    dirty: Boolean(tab?.dirty),
    id: String(tab?.id ?? "").trim(),
    name: String(tab?.name ?? "").trim() || "Untitled",
    path: String(tab?.path ?? "").trim(),
    readOnly: Boolean(tab?.readOnly),
    role: normalizeRole(tab?.role),
    stale: Boolean(tab?.stale),
    verification: ["pass", "warn", "fail"].includes(tab?.verification)
      ? tab.verification
      : null,
  });

export const inferDocumentRole = ({ circular, draftRole, readOnly } = {}) => {
  if (draftRole === "product") return "product";
  if (readOnly) return "reference";
  return circular ? "vector" : "insert";
};

export const createOpenDocumentTabs = ({ maxEntries = 12 } = {}) => {
  const safeMax = Math.max(2, Math.min(24, Number(maxEntries) || 12));
  let tabs = [];

  const list = () => tabs.map((tab) => ({ ...tab }));

  const upsert = (input) => {
    const tab = normalizeTab(input);
    if (!tab.id || !tab.path) return list();
    const existingIndex = tabs.findIndex((item) => item.id === tab.id);
    if (existingIndex >= 0) {
      tabs = tabs.map((item, index) => (index === existingIndex ? tab : item));
    } else {
      tabs = [...tabs, tab];
      if (tabs.length > safeMax) tabs = tabs.slice(tabs.length - safeMax);
    }
    return list();
  };

  const update = (id, patch) => {
    const current = tabs.find((tab) => tab.id === id);
    if (!current) return list();
    return upsert({ ...current, ...patch, id: current.id });
  };

  const remove = (id) => {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return { next: null, tabs: list() };
    const next = tabs[index + 1] ?? tabs[index - 1] ?? null;
    tabs = tabs.filter((tab) => tab.id !== id);
    return { next: next ? { ...next } : null, tabs: list() };
  };

  return Object.freeze({ list, remove, update, upsert });
};
