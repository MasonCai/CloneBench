// Deterministic sequence-complexity scanner for Tools > Analyze.
//
// Interface contract for UI consumers:
//   sequenceComplexity(sequence, opts?) -> {
//     ok:boolean,
//     length:number,
//     homopolymers:{base,start,end,length}[],
//     tandemRepeats:{motif,start,end,motifLength,copies,length}[],
//     windows:{
//       start:number,end:number,gc:number,nFraction:number,entropy:number,
//       lowComplexity:boolean,gcExtreme:boolean
//     }[],
//     lowComplexityWindows:Window[],
//     gcExtremeWindows:Window[],
//     warnings:string[],
//     reason?:string
//   }
//
// Options:
//   homopolymerMin = 6
//   repeatMotifMin = 2
//   repeatMotifMax = 6
//   repeatCopiesMin = 4
//   windowSize = 40
//   windowStep = windowSize
//   entropyThreshold = 1.2
//   gcLow = 0.25
//   gcHigh = 0.75
//
// Geometry convention:
// - Coordinates are 0-based half-open [start, end) on the normalized DNA
//   sequence. RNA U is converted to T; non A/C/G/T/N characters are removed
//   with warnings.
// - Shannon entropy is computed over A/C/G/T only and reported in bits
//   (0..2). Windows with no A/C/G/T return entropy 0 and nFraction 1.
// - Tandem repeats scan motif lengths from short to long and keep the first
//   maximal non-overlapping repeat at each position. Homopolymer-like motifs
//   are skipped because homopolymers are reported separately.

const BASES = ["A", "C", "G", "T"];

const fail = (reason, warnings = []) => ({
  ok: false,
  length: 0,
  homopolymers: [],
  tandemRepeats: [],
  windows: [],
  lowComplexityWindows: [],
  gcExtremeWindows: [],
  warnings,
  reason,
});

const normalizeDna = (sequence, warnings) => {
  const raw = String(sequence ?? "")
    .toUpperCase()
    .replace(/U/g, "T");
  const normalized = raw.replace(/[^ACGTN]/g, "");
  if (normalized.length !== raw.length) {
    warnings.push("removed non-DNA characters before complexity scan");
  }
  return normalized;
};

const finiteInt = (value, fallback) =>
  Number.isInteger(value) && value > 0 ? value : fallback;

const entropyBits = (sequence) => {
  const counts = { A: 0, C: 0, G: 0, T: 0 };
  for (const base of sequence) {
    if (base in counts) counts[base] += 1;
  }
  const total = BASES.reduce((sum, base) => sum + counts[base], 0);
  if (!total) return 0;
  let entropy = 0;
  for (const base of BASES) {
    if (!counts[base]) continue;
    const p = counts[base] / total;
    entropy -= p * Math.log2(p);
  }
  return entropy;
};

const gcFraction = (sequence) => {
  let gc = 0;
  let total = 0;
  for (const base of sequence) {
    if (base === "G" || base === "C") {
      gc += 1;
      total += 1;
    } else if (base === "A" || base === "T") {
      total += 1;
    }
  }
  return total ? gc / total : 0;
};

const nFraction = (sequence) =>
  sequence.length
    ? [...sequence].filter((base) => base === "N").length / sequence.length
    : 0;

const isHomopolymerMotif = (motif) =>
  motif.length > 0 && [...motif].every((base) => base === motif[0]);

const findHomopolymers = (sequence, minLength) => {
  const runs = [];
  let start = 0;
  for (let i = 1; i <= sequence.length; i += 1) {
    if (sequence[i] === sequence[start]) continue;
    const length = i - start;
    if (sequence[start] !== "N" && length >= minLength) {
      runs.push({
        base: sequence[start],
        start,
        end: i,
        length,
      });
    }
    start = i;
  }
  return runs;
};

const countCopies = (sequence, start, motif) => {
  let copies = 0;
  for (
    let pos = start;
    pos + motif.length <= sequence.length;
    pos += motif.length
  ) {
    if (sequence.slice(pos, pos + motif.length) !== motif) break;
    copies += 1;
  }
  return copies;
};

const findTandemRepeats = (
  sequence,
  { repeatMotifMin, repeatMotifMax, repeatCopiesMin },
) => {
  const repeats = [];
  let i = 0;
  while (i < sequence.length) {
    let found = null;
    for (
      let motifLength = repeatMotifMin;
      motifLength <= repeatMotifMax;
      motifLength += 1
    ) {
      const motif = sequence.slice(i, i + motifLength);
      if (
        motif.length !== motifLength ||
        motif.includes("N") ||
        isHomopolymerMotif(motif)
      ) {
        continue;
      }
      const copies = countCopies(sequence, i, motif);
      if (copies >= repeatCopiesMin) {
        found = {
          motif,
          start: i,
          end: i + copies * motifLength,
          motifLength,
          copies,
          length: copies * motifLength,
        };
        break;
      }
    }
    if (found) {
      repeats.push(found);
      i = found.end;
    } else {
      i += 1;
    }
  }
  return repeats;
};

const scanWindows = (
  sequence,
  { windowSize, windowStep, entropyThreshold, gcLow, gcHigh },
) => {
  const windows = [];
  for (let start = 0; start < sequence.length; start += windowStep) {
    const end = Math.min(start + windowSize, sequence.length);
    const slice = sequence.slice(start, end);
    if (!slice.length) continue;
    const entropy = entropyBits(slice);
    const gc = gcFraction(slice);
    const n = nFraction(slice);
    windows.push({
      start,
      end,
      gc,
      nFraction: n,
      entropy,
      lowComplexity: entropy <= entropyThreshold,
      gcExtreme: gc <= gcLow || gc >= gcHigh,
    });
    if (end === sequence.length) break;
  }
  return windows;
};

export const sequenceComplexity = (sequence, opts = {}) => {
  const warnings = [];
  const normalized = normalizeDna(sequence, warnings);
  if (!normalized.length)
    return fail("sequence is empty after normalization", warnings);

  const homopolymerMin = finiteInt(opts.homopolymerMin, 6);
  const repeatMotifMin = finiteInt(opts.repeatMotifMin, 2);
  const repeatMotifMax = Math.max(
    repeatMotifMin,
    finiteInt(opts.repeatMotifMax, 6),
  );
  const repeatCopiesMin = finiteInt(opts.repeatCopiesMin, 4);
  const windowSize = finiteInt(opts.windowSize, 40);
  const windowStep = finiteInt(opts.windowStep, windowSize);
  const entropyThreshold = Number.isFinite(opts.entropyThreshold)
    ? opts.entropyThreshold
    : 1.2;
  const gcLow = Number.isFinite(opts.gcLow) ? opts.gcLow : 0.25;
  const gcHigh = Number.isFinite(opts.gcHigh) ? opts.gcHigh : 0.75;

  if (normalized.length < windowSize) {
    warnings.push(
      "sequence shorter than windowSize; one partial window was scanned",
    );
  }

  const homopolymers = findHomopolymers(normalized, homopolymerMin);
  const tandemRepeats = findTandemRepeats(normalized, {
    repeatMotifMin,
    repeatMotifMax,
    repeatCopiesMin,
  });
  const windows = scanWindows(normalized, {
    windowSize,
    windowStep,
    entropyThreshold,
    gcLow,
    gcHigh,
  });

  return {
    ok: true,
    length: normalized.length,
    homopolymers,
    tandemRepeats,
    windows,
    lowComplexityWindows: windows.filter((window) => window.lowComplexity),
    gcExtremeWindows: windows.filter((window) => window.gcExtreme),
    warnings,
  };
};
