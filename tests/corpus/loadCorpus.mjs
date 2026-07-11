// Corpus loading + golden helpers for ibioflow correctness tests.
// Pure Node (no DOM); used by tests/corpus/*.test.mjs (node --test) and
// scripts/corpus/verify-corpus.mjs. Never prints sequence content.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const SYNTHETIC_DIR = join(here, "synthetic");
export const GOLDEN_DIR = join(here, "golden");
export const FIXTURES_DIR = join(here, "fixtures");

export function loadJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function listSyntheticIds() {
  if (!existsSync(SYNTHETIC_DIR)) return [];
  return readdirSync(SYNTHETIC_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""))
    .sort();
}

export function loadSynthetic(id) {
  return loadJson(join(SYNTHETIC_DIR, `${id}.json`));
}

export function loadGolden(id) {
  return loadJson(join(GOLDEN_DIR, `${id}.json`));
}

export function hasGolden(id) {
  return existsSync(join(GOLDEN_DIR, `${id}.json`));
}

// Team-provided real fixtures (mirrors tests/corpus/MANIFEST.md). These are NOT
// committed (private / unclear license); the harness only reports which are missing.
export const REQUIRED_TEAM_FIXTURES = [
  "dna-basic-001",
  "plasmidsaurus-001",
  "clone-pass-001",
  "clone-fail-snv-001",
  "clone-fail-indel-001",
  "bac-large-001",
  "digest-known-001",
];

export function missingTeamFixtures() {
  if (!existsSync(FIXTURES_DIR)) return [...REQUIRED_TEAM_FIXTURES];
  const present = new Set(
    readdirSync(FIXTURES_DIR)
      .filter((f) => f !== ".gitkeep")
      .map((f) => f.replace(/\.[^.]+$/, "")),
  );
  return REQUIRED_TEAM_FIXTURES.filter((id) => !present.has(id));
}

// Minimal deterministic summary of a sequenceData-like object. A precursor to the
// real format/correctness validators built in T3 and v0.2; kept tiny on purpose.
export function summarizeSequence(seq) {
  const sequence = seq.sequence ?? "";
  const features = seq.features ?? [];
  return {
    name: seq.name ?? null,
    circular: Boolean(seq.circular),
    length: sequence.length,
    featureCount: features.length,
    // On a circular sequence, a feature whose start > end wraps the origin.
    crossesOrigin:
      Boolean(seq.circular) && features.some((f) => f.start > f.end),
  };
}
