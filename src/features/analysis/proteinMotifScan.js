// Caller-supplied protein motif scanner for Tools > Analyze.
//
// Interface contract for UI/command callers:
//   scanProteinMotifs(protein, motifs, opts?) -> {
//     ok:boolean,
//     matches:{
//       motifId:string, name:string, pattern:string,
//       start:number, end:number, sequence:string, length:number
//     }[],
//     summary:{
//       proteinLength:number, motifCount:number, validMotifCount:number,
//       invalidMotifCount:number, matchCount:number
//     },
//     warnings:string[],
//     reason?:string
//   }
//
// Motif grammar:
// - Exact residue: `A`, `C`, ...
// - Wildcard: `X`
// - Allowed class: `[ST]`
// - Disallowed class: `{P}`
// - Repeats after any token: `(2)` or `(2,4)`
// - Hyphens and whitespace are separators and ignored.
//
// Compliance boundary:
// - This engine ships no protein-domain database, public motif table, vendor
//   content, or proprietary annotation source. It only scans motif definitions
//   supplied by the caller.
// - Matches are deterministic sequence-pattern hits, not curated domain
//   annotations or biological function claims.

const AA = "ACDEFGHIKLMNPQRSTVWY";
const AA_SET = new Set(AA.split(""));
const MAX_REPEAT = 20;

const asArray = (value) =>
  Array.isArray(value) ? value : value == null ? [] : [value];

const normalizeProtein = (protein) =>
  String(protein || "")
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/-/g, "");

const residueSet = (text) =>
  new Set(
    String(text || "")
      .toUpperCase()
      .split("")
      .filter((residue) => AA_SET.has(residue) || residue === "X"),
  );

const tokenMatches = (token, residue) => {
  if (!AA_SET.has(residue)) return false;
  if (token.kind === "any") return true;
  if (token.kind === "exact") return residue === token.residue;
  if (token.kind === "allow") return token.residues.has(residue);
  if (token.kind === "deny") return !token.residues.has(residue);
  return false;
};

const parseRepeat = (pattern, index, maxRepeat) => {
  if (pattern[index] !== "(") {
    return { repeat: { min: 1, max: 1 }, next: index };
  }
  const end = pattern.indexOf(")", index + 1);
  if (end === -1) return { error: "missing repeat close paren" };
  const body = pattern.slice(index + 1, end);
  const match = /^(\d+)(?:,(\d+))?$/.exec(body);
  if (!match) return { error: `invalid repeat (${body})` };
  const min = Number(match[1]);
  const max = match[2] == null ? min : Number(match[2]);
  if (
    !Number.isInteger(min) ||
    !Number.isInteger(max) ||
    min < 1 ||
    max < min
  ) {
    return { error: `invalid repeat (${body})` };
  }
  if (max > maxRepeat) {
    return { error: `repeat (${body}) exceeds maxRepeat ${maxRepeat}` };
  }
  return { repeat: { min, max }, next: end + 1 };
};

const parseClass = (pattern, index, open, close, kind) => {
  const end = pattern.indexOf(close, index + 1);
  if (end === -1) return { error: `missing ${close}` };
  const residues = residueSet(pattern.slice(index + 1, end));
  if (!residues.size) return { error: `empty ${open}${close} residue class` };
  return {
    token: { kind, residues },
    next: end + 1,
  };
};

const parsePattern = (rawPattern, { maxRepeat = MAX_REPEAT } = {}) => {
  const pattern = String(rawPattern || "").toUpperCase();
  const tokens = [];
  let i = 0;
  while (i < pattern.length) {
    const char = pattern[i];
    if (char === "-" || /\s/.test(char)) {
      i += 1;
      continue;
    }

    let tokenResult;
    if (char === "[") {
      tokenResult = parseClass(pattern, i, "[", "]", "allow");
    } else if (char === "{") {
      tokenResult = parseClass(pattern, i, "{", "}", "deny");
    } else if (char === "X") {
      tokenResult = { token: { kind: "any" }, next: i + 1 };
    } else if (AA_SET.has(char)) {
      tokenResult = { token: { kind: "exact", residue: char }, next: i + 1 };
    } else {
      return { error: `unsupported motif token ${char}` };
    }
    if (tokenResult.error) return { error: tokenResult.error };

    const repeatResult = parseRepeat(pattern, tokenResult.next, maxRepeat);
    if (repeatResult.error) return { error: repeatResult.error };
    tokens.push({ ...tokenResult.token, repeat: repeatResult.repeat });
    i = repeatResult.next;
  }

  if (!tokens.length) return { error: "motif pattern is empty" };
  return { tokens };
};

const normalizeMotif = (motif, index, opts) => {
  const pattern = String(motif?.pattern || "");
  const parsed = parsePattern(pattern, opts);
  if (parsed.error) {
    return {
      warning: `${motif?.id || motif?.name || `motif-${index + 1}`}: ${parsed.error}`,
    };
  }
  const motifId = String(motif?.id || motif?.name || `motif-${index + 1}`);
  return {
    motif: Object.freeze({
      motifId,
      name: String(motif?.name || motifId),
      pattern,
      tokens: parsed.tokens,
    }),
  };
};

const matchLengthsFrom = (
  protein,
  start,
  tokens,
  tokenIndex = 0,
  pos = start,
) => {
  if (tokenIndex === tokens.length) return [pos - start];
  const token = tokens[tokenIndex];
  const lengths = [];

  for (let count = token.repeat.min; count <= token.repeat.max; count += 1) {
    let ok = true;
    for (let i = 0; i < count; i += 1) {
      if (!tokenMatches(token, protein[pos + i])) {
        ok = false;
        break;
      }
    }
    if (!ok) break;
    lengths.push(
      ...matchLengthsFrom(protein, start, tokens, tokenIndex + 1, pos + count),
    );
  }

  return lengths;
};

export const scanProteinMotifs = (
  protein,
  motifs,
  { allowOverlap = true, maxRepeat = MAX_REPEAT } = {},
) => {
  const sequence = normalizeProtein(protein);
  if (!sequence.length) {
    return {
      ok: false,
      matches: [],
      summary: {
        proteinLength: 0,
        motifCount: asArray(motifs).length,
        validMotifCount: 0,
        invalidMotifCount: 0,
        matchCount: 0,
      },
      warnings: [],
      reason: "scanProteinMotifs: protein sequence is empty",
    };
  }

  const warnings = [];
  const motifInputs = asArray(motifs);
  const validMotifs = [];
  motifInputs.forEach((motif, index) => {
    const normalized = normalizeMotif(motif, index, { maxRepeat });
    if (normalized.warning) warnings.push(normalized.warning);
    if (normalized.motif) validMotifs.push(normalized.motif);
  });

  if (!validMotifs.length) {
    return {
      ok: false,
      matches: [],
      summary: {
        proteinLength: sequence.length,
        motifCount: motifInputs.length,
        validMotifCount: 0,
        invalidMotifCount: motifInputs.length,
        matchCount: 0,
      },
      warnings,
      reason: "scanProteinMotifs: at least one valid motif is required",
    };
  }

  const matches = [];
  for (const motif of validMotifs) {
    let start = 0;
    while (start < sequence.length) {
      const lengths = matchLengthsFrom(sequence, start, motif.tokens);
      const uniqueLengths = [...new Set(lengths)].sort((a, b) => b - a);
      if (uniqueLengths.length) {
        for (const len of uniqueLengths) {
          matches.push({
            motifId: motif.motifId,
            name: motif.name,
            pattern: motif.pattern,
            start,
            end: start + len,
            sequence: sequence.slice(start, start + len),
            length: len,
          });
        }
        if (!allowOverlap) {
          start += uniqueLengths[0];
          continue;
        }
      }
      start += 1;
    }
  }

  matches.sort(
    (a, b) =>
      a.start - b.start || a.end - b.end || a.motifId.localeCompare(b.motifId),
  );

  return {
    ok: true,
    matches,
    summary: {
      proteinLength: sequence.length,
      motifCount: motifInputs.length,
      validMotifCount: validMotifs.length,
      invalidMotifCount: motifInputs.length - validMotifs.length,
      matchCount: matches.length,
    },
    warnings,
  };
};

export default scanProteinMotifs;
