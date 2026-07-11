import { langFormat } from "@/lang";

// Localized display name for a catalog tool. The catalog (toolCatalog.js) is the
// English-only structural contract; Chinese names live in src/lang/zh-CN under
// `tools.label.<id>`. We look up the localized key and fall back to the catalog
// label when none exists — so English uses the catalog as its single source
// (no drift) and any tool Codex adds still shows a name until it is translated.
export const toolLabel = (tool: { id: string; label: string }): string => {
  const v = langFormat(`tools.label.${tool.id}`);
  return v === "Not has key" ? tool.label : v;
};

export const toolDescription = (tool: {
  id: string;
  description: string;
}): string => {
  const v = langFormat(`tools.desc.${tool.id}`);
  return v === "Not has key" ? tool.description : v;
};
