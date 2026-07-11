export const MAX_DIGEST_ENZYMES = 4;

export const initialDigestSelection = (
  cutters,
  preferredNames = [],
  max = MAX_DIGEST_ENZYMES,
) => {
  const available = new Set((cutters || []).map((cutter) => cutter.name));
  const preferred = [];
  for (const name of preferredNames || []) {
    if (!available.has(name) || preferred.includes(name)) continue;
    preferred.push(name);
    if (preferred.length >= max) break;
  }
  if (preferred.length > 0) return preferred;

  const firstUnique = (cutters || []).find((cutter) => cutter.cutCount === 1);
  return firstUnique ? [firstUnique.name] : [];
};

export const orderDigestCutters = (cutters, selectedNames = []) => {
  const selectedOrder = new Map();
  for (const name of selectedNames || []) {
    if (!selectedOrder.has(name)) selectedOrder.set(name, selectedOrder.size);
  }

  return [...(cutters || [])].sort((a, b) => {
    const aRank = selectedOrder.has(a.name)
      ? selectedOrder.get(a.name)
      : Number.MAX_SAFE_INTEGER;
    const bRank = selectedOrder.has(b.name)
      ? selectedOrder.get(b.name)
      : Number.MAX_SAFE_INTEGER;
    return aRank - bRank;
  });
};

export const toggleDigestSelection = (
  selectedNames,
  name,
  max = MAX_DIGEST_ENZYMES,
) => {
  const selected = [];
  for (const selectedName of selectedNames || []) {
    if (selectedName && !selected.includes(selectedName)) {
      selected.push(selectedName);
    }
  }

  if (selected.includes(name)) {
    return selected.filter((selectedName) => selectedName !== name);
  }
  if (!name || selected.length >= max) return selected;
  return [...selected, name];
};
