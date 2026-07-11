// Restriction/ligation compatible-end checker for Tools > Enzymes.
//
// Interface contract for UI/command callers:
//   restrictionEnd(input) -> {
//     kind: "5'" | "3'" | "blunt",
//     seq: string,
//     source: { name?: string, type: "enzyme" | "manual" },
//     reason?: string
//   }
//
//   checkCompatibleEnds(a, b) -> {
//     compatible: boolean,
//     left: EndReport,
//     right: EndReport,
//     warnings: string[],
//     reason?: string
//   }
//
// Accepted input shapes:
// - EnzymeEntry from restrictionEnzymes.js.
// - enzyme name string present in ENZYMES.
// - manual end: { kind: "5'"|"3'"|"blunt", seq: string }.
// - Type IIS/defined end: { enzyme: EnzymeEntry|string, overhangSeq: string }.
//
// Geometry:
// - Sticky ends ligate only when both have the same polarity and their
//   protruding sequences are reverse-complements in 5'->3' overhang notation.
// - Blunt ends ligate to blunt ends only.
// - Ordinary restriction enzyme overhangs are derived from their recognition
//   site and cutTop/cutBottom. Type IIS cuts outside the site, so the enzyme
//   entry alone does not identify the user-defined overhang; callers must pass
//   overhangSeq for those cases.

import { normalizeSeq } from "../analysis/codonTable.js";
import { compatibleEnds as ligationCompatibleEnds } from "../cloning/ligate.js";
import { ENZYMES } from "./restrictionEnzymes.js";

const ENZYME_BY_NAME = new Map(ENZYMES.map((enzyme) => [enzyme.name, enzyme]));
const VALID_KINDS = new Set(["5'", "3'", "blunt"]);

const failEnd = (input, reason) =>
  Object.freeze({
    kind: null,
    seq: "",
    source: Object.freeze({
      name: typeof input === "string" ? input : input?.name || input?.enzyme,
      type: "unknown",
    }),
    reason,
  });

const isEnzymeEntry = (input) =>
  input &&
  typeof input === "object" &&
  typeof input.name === "string" &&
  typeof input.site === "string" &&
  Number.isFinite(input.cutTop) &&
  Number.isFinite(input.cutBottom) &&
  typeof input.overhang === "string";

const enzymeFrom = (input) => {
  if (typeof input === "string") return ENZYME_BY_NAME.get(input) || null;
  if (isEnzymeEntry(input)) return input;
  return null;
};

const normalizeKind = (kind) =>
  kind === "5" ? "5'" : kind === "3" ? "3'" : kind;

const manualEnd = (input, source = { type: "manual" }) => {
  const kind = normalizeKind(input?.kind);
  if (!VALID_KINDS.has(kind)) {
    return failEnd(input, "compatibleEnds: end kind must be 5', 3', or blunt");
  }
  const seq = normalizeSeq(input?.seq || input?.overhangSeq || "");
  if (kind === "blunt" && seq.length > 0) {
    return failEnd(
      input,
      "compatibleEnds: blunt end must not include a sequence",
    );
  }
  if (kind !== "blunt" && seq.length === 0) {
    return failEnd(
      input,
      "compatibleEnds: sticky end requires an overhang sequence",
    );
  }
  if (seq.includes("N")) {
    return failEnd(
      input,
      "compatibleEnds: ambiguous N is not allowed in overhangs",
    );
  }
  return Object.freeze({
    kind,
    seq: kind === "blunt" ? "" : seq,
    source: Object.freeze(source),
  });
};

const overhangFromEnzyme = (enzyme) => {
  if (!enzyme) return null;
  const kind = normalizeKind(enzyme.overhang);
  if (kind === "blunt") return { kind, seq: "" };
  const start = Math.min(enzyme.cutTop, enzyme.cutBottom);
  const end = Math.max(enzyme.cutTop, enzyme.cutBottom);
  if (start < 0 || end > enzyme.site.length) return null;
  return { kind, seq: normalizeSeq(enzyme.site.slice(start, end)) };
};

export const restrictionEnd = (input) => {
  if (
    input &&
    typeof input === "object" &&
    Object.hasOwn(input, "overhangSeq")
  ) {
    const enzyme = enzymeFrom(input.enzyme);
    const kind = normalizeKind(input.kind || enzyme?.overhang);
    return manualEnd(
      { kind, seq: input.overhangSeq },
      { name: enzyme?.name || input.enzyme, type: "manual" },
    );
  }

  const enzyme = enzymeFrom(input);
  if (enzyme) {
    const derived = overhangFromEnzyme(enzyme);
    if (!derived) {
      return failEnd(
        enzyme,
        `compatibleEnds: ${enzyme.name} cuts outside the recognition site; pass overhangSeq`,
      );
    }
    return manualEnd(derived, { name: enzyme.name, type: "enzyme" });
  }

  if (input && typeof input === "object") return manualEnd(input);
  return failEnd(input, "compatibleEnds: unknown enzyme or end input");
};

const invalidReason = (left, right) =>
  left.reason || right.reason || "compatibleEnds: invalid end input";

const incompatibilityReason = (left, right) => {
  if (left.kind === "blunt" || right.kind === "blunt") {
    return "compatibleEnds: blunt ends only ligate to blunt ends";
  }
  if (left.kind !== right.kind) {
    return "compatibleEnds: sticky ends must have the same 5'/3' polarity";
  }
  return "compatibleEnds: sticky overhang sequences are not complementary";
};

export const checkCompatibleEnds = (a, b) => {
  const left = restrictionEnd(a);
  const right = restrictionEnd(b);
  const warnings = [];

  if (left.reason || right.reason) {
    return {
      compatible: false,
      left,
      right,
      warnings,
      reason: invalidReason(left, right),
    };
  }

  const compatible = ligationCompatibleEnds(left, right);
  if (
    compatible &&
    left.kind !== "blunt" &&
    (left.source.name !== right.source.name || left.seq !== right.seq)
  ) {
    warnings.push(
      "compatible cohesive ends may create a non-regenerating junction",
    );
  }

  return {
    compatible,
    left,
    right,
    warnings,
    reason: compatible ? undefined : incompatibilityReason(left, right),
  };
};

export default checkCompatibleEnds;
