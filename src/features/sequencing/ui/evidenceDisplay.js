// Presentation helpers for the editor verification panel.
//
// These helpers do not compute biological truth. They project an existing
// verifySequencing result into customer-readable evidence UI: binned coverage,
// read coordinate labels, variant marker positions, and import-warning rows.

const mod = (value, length) => ((value % length) + length) % length;

const finite = (value) => Number.isFinite(value);

export const formatPercent = (value) => {
  const ratio = finite(value) ? value : 0;
  const pct = Math.round(ratio * 100);
  // A verification percentage must never round *up* to a perfect 100%: showing
  // "100%" for an identity or coverage that is actually below 1 (e.g. a read
  // with a single mismatch, 499/500 = 99.8%) would hide the very variant or gap
  // this evidence panel exists to surface. Only an exact 1.0 ratio reads 100%.
  return `${pct >= 100 && ratio < 1 ? 99 : pct}%`;
};

export const formatNumber = (value) =>
  finite(value) ? new Intl.NumberFormat().format(value) : "0";

export const makeCoverageBins = (result, binCount = 96) => {
  const refLen = result?.evidence?.referenceLength ?? 0;
  const circular = Boolean(result?.evidence?.circular);
  const bins = Array.from({ length: Math.max(0, binCount) }, () => false);
  if (!refLen || binCount <= 0) return bins;

  const posToBin = (pos) =>
    Math.max(0, Math.min(binCount - 1, Math.floor((pos / refLen) * binCount)));
  const markRange = (start, end) => {
    if (!finite(start) || !finite(end) || end <= start) return;
    const first = posToBin(Math.max(0, Math.min(refLen - 1, start)));
    const last = posToBin(Math.max(0, Math.min(refLen - 1, end - 1)));
    for (let i = first; i <= last; i += 1) bins[i] = true;
  };

  for (const read of result?.reads ?? []) {
    if (!read?.aligned || !finite(read.refStart) || !finite(read.refEnd)) {
      continue;
    }
    const start = read.refStart;
    const end = read.refEnd;
    const span = end - start;
    if (span >= refLen) {
      bins.fill(true);
      continue;
    }
    if (!circular) {
      markRange(Math.max(0, start), Math.min(refLen, end));
      continue;
    }

    const wrappedStart = mod(start, refLen);
    const wrappedEnd = mod(end, refLen);
    const crossesOrigin = read.crossesOrigin || wrappedEnd < wrappedStart;
    if (crossesOrigin) {
      markRange(wrappedStart, refLen);
      if (wrappedEnd > 0) markRange(0, wrappedEnd);
    } else {
      markRange(wrappedStart, wrappedEnd === 0 ? refLen : wrappedEnd);
    }
  }

  return bins;
};

export const variantPositionPercent = (
  variant,
  referenceLength,
  circular = true,
) => {
  if (!referenceLength || !finite(variant?.refPos)) return "0%";
  const pos = circular
    ? mod(variant.refPos, referenceLength)
    : Math.max(0, Math.min(referenceLength - 1, variant.refPos));
  return `${(pos / Math.max(1, referenceLength - 1)) * 100}%`;
};

export const formatReadRange = (read, referenceLength, circular = true) => {
  if (
    !read?.aligned ||
    !referenceLength ||
    !finite(read.refStart) ||
    !finite(read.refEnd)
  ) {
    return "-";
  }

  const start = read.refStart;
  const end = read.refEnd;
  if (!circular) {
    return `${Math.max(0, Math.round(start)) + 1}-${Math.round(end)}`;
  }

  const span = end - start;
  if (span >= referenceLength) return `1-${formatNumber(referenceLength)}`;

  const wrappedStart = mod(start, referenceLength);
  const wrappedEnd = mod(end, referenceLength);
  const crossesOrigin = read.crossesOrigin || wrappedEnd < wrappedStart;
  if (!crossesOrigin) {
    return `${Math.round(wrappedStart) + 1}-${Math.round(
      wrappedEnd === 0 ? referenceLength : wrappedEnd,
    )}`;
  }

  const left = `${Math.round(wrappedStart) + 1}-${formatNumber(
    referenceLength,
  )}`;
  const right = wrappedEnd > 0 ? `, 1-${Math.round(wrappedEnd)}` : "";
  return `${left}${right}`;
};

// A short, at-a-glance summary of WHERE the changes are, for the verdict
// headline: "41 (A→C), 55 (+T) +2". Positions are 1-based (circular positions
// folded mod referenceLength). Purely presentational — the variants themselves
// come from the verdict engine.
export const describeVariantPositions = (
  variants,
  { referenceLength = 0, circular = true, limit = 6 } = {},
) => {
  const list = Array.isArray(variants) ? variants : [];
  const labelChange = (v) => {
    if (v?.type === "insertion") return `+${v.bases ?? ""}`;
    if (v?.type === "deletion") return `−${v.bases ?? ""}`;
    return `${v?.ref ?? "?"}→${v?.read ?? "?"}`;
  };
  const parts = list.slice(0, limit).map((v) => {
    const raw = finite(v?.refPos) ? v.refPos : 0;
    const pos =
      referenceLength && circular
        ? mod(raw, referenceLength) + 1
        : Math.max(0, raw) + 1;
    return `${formatNumber(pos)} (${labelChange(v)})`;
  });
  const extra = list.length - parts.length;
  return parts.join(", ") + (extra > 0 ? ` +${extra}` : "");
};

export const noVariantMessageKey = (result) => {
  if (result?.importReport?.blocked) return "verify.panel.noVariants.blocked";
  if (result?.verdict === "PASS") return "verify.panel.noVariants.pass";
  return "verify.panel.noVariants.warn";
};

export const collectImportWarnings = (importReport) => {
  if (!importReport) return [];
  const rows = [];
  const addInspect = (scope, inspect) => {
    if (!inspect) return;
    for (const message of inspect.blockingErrors ?? []) {
      rows.push({ scope, severity: "error", message });
    }
    for (const message of inspect.formatWarnings ?? []) {
      rows.push({ scope, severity: inspect.severity ?? "warning", message });
    }
    if (inspect.lossy && !(inspect.formatWarnings ?? []).length) {
      rows.push({
        scope,
        severity: "warning",
        message: "",
        messageKey: "verify.warnings.lossy",
      });
    }
  };

  addInspect("reference", importReport.reference);
  for (const read of importReport.reads ?? []) {
    addInspect(String(read.id ?? "read"), read);
  }
  return rows;
};
