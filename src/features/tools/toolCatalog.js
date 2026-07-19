// Deterministic Tools menu/catalog contract.
//
// Interface contract for UI/command callers:
//   TOOL_MENU_CONTRACT -> { primaryMenu:"tools", sectionOrder:string[] }
//   TOOL_SECTIONS -> { id, label, rank }[]
//   TOOL_CATALOG -> {
//     id:string,
//     section:"analyze"|"enzymes"|"primers"|"clone"|"verify"|"compare"|"convert"|"calculators",
//     label:string,
//     description:string,
//     status:"ready"|"planned"|"blocked",
//     rank:number,
//     modulePath?:string,
//     exportName?:string,
//     deterministic:boolean,
//     biologicalClaim:boolean,
//     requiresGolden:boolean,
//     surface:"tool"|"internal",
//     dataPolicy:"local-only"|"public-reference",
//     ipPolicy:"independent-implementation"|"public-literature"|"self-curated",
//     tags:string[],
//     inputs:string[],
//     outputs:string[],
//     allowedInputScopes:("whole_sequence"|"selection"|"feature"|"manual")[],
//     defaultInputScope:string,
//     outputKinds:string[]
//   }[]
//   listTools(opts?) -> ToolEntry[]
//   listToolSections(opts?) -> { ...section, tools:ToolEntry[] }[]
//   findTool(id) -> ToolEntry|null
//   validateToolCatalog(tools?) -> { ok:boolean, errors:string[], warnings:string[], summary:object }
//
// Conventions:
// - This file is metadata only. It does not import or run biological engines.
//   UI code can render Tools > Analyze / Enzymes / Primers / Clone / Verify /
//   Compare / Convert / Calculators from this single deterministic source.
// - Ready tools must point to pure engine modules under src/features/** and
//   must not point at UI, pages, OVE internals, or network/telemetry code.
// - Biological or data-transforming tools are marked requiresGolden:true so
//   release gates can refuse untested claims.
// - The catalog avoids bundling proprietary vendor content, private software
//   material, GPL biological datasets, or commercial kit recipes.

const STATUSES = Object.freeze(["ready", "planned", "blocked"]);
const DATA_POLICIES = Object.freeze(["local-only", "public-reference"]);
const IP_POLICIES = Object.freeze([
  "independent-implementation",
  "public-literature",
  "self-curated",
]);
const SURFACES = Object.freeze(["tool", "internal"]);
export const TOOL_INPUT_SCOPES = Object.freeze([
  "whole_sequence",
  "selection",
  "feature",
  "manual",
]);

export const TOOL_MENU_CONTRACT = Object.freeze({
  primaryMenu: "tools",
  sectionOrder: Object.freeze([
    "analyze",
    "enzymes",
    "primers",
    "clone",
    "verify",
    "compare",
    "convert",
    "calculators",
  ]),
});

export const TOOL_SECTIONS = Object.freeze([
  { id: "analyze", label: "Analyze", rank: 10 },
  { id: "enzymes", label: "Enzymes", rank: 20 },
  { id: "primers", label: "Primers", rank: 30 },
  { id: "clone", label: "Clone", rank: 40 },
  { id: "verify", label: "Verify", rank: 50 },
  { id: "compare", label: "Compare", rank: 60 },
  { id: "convert", label: "Convert", rank: 70 },
  { id: "calculators", label: "Calculators", rank: 80 },
]);

const ready = ({
  id,
  section,
  label,
  description,
  rank,
  modulePath,
  exportName,
  biologicalClaim = true,
  requiresGolden = true,
  surface = "tool",
  dataPolicy = "local-only",
  ipPolicy = "independent-implementation",
  tags = [],
  inputs = ["sequence"],
  outputs = ["result"],
  allowedInputScopes = ["manual"],
  defaultInputScope = allowedInputScopes[0],
  outputKinds = outputs,
}) => ({
  id,
  section,
  label,
  description,
  status: "ready",
  rank,
  modulePath,
  exportName,
  deterministic: true,
  biologicalClaim,
  requiresGolden,
  surface,
  dataPolicy,
  ipPolicy,
  tags,
  inputs,
  outputs,
  allowedInputScopes,
  defaultInputScope,
  outputKinds,
});

const deepFreeze = (value) => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const item of Object.values(value)) deepFreeze(item);
  }
  return value;
};

const catalog = [
  ready({
    id: "analyze.sequence-stats",
    section: "analyze",
    label: "Sequence overview",
    description:
      "Review length, bases, GC, basic Tm, and DNA mass in one place.",
    rank: 10,
    modulePath: "src/features/analysis/sequenceStats.js",
    exportName: "sequenceStats",
    tags: ["sequence", "composition", "gc", "tm", "mass"],
    outputs: ["summary"],
    allowedInputScopes: ["whole_sequence", "selection", "manual"],
    defaultInputScope: "whole_sequence",
  }),
  ready({
    id: "analyze.base-composition",
    section: "analyze",
    label: "Base composition",
    description:
      "Internal sequence-statistics table for A/C/G/T/N counts and fractions.",
    rank: 20,
    modulePath: "src/features/analysis/baseComposition.js",
    exportName: "baseComposition",
    surface: "internal",
    tags: ["sequence", "composition", "counts"],
    outputs: ["counts", "fractions"],
  }),
  ready({
    id: "analyze.gc-track",
    section: "analyze",
    label: "GC content and skew",
    description: "Plot windowed GC content and cumulative GC skew.",
    rank: 30,
    modulePath: "src/features/analysis/gcTrack.js",
    exportName: "gcContentTrack",
    tags: ["sequence", "gc", "skew", "track"],
    outputs: ["track"],
    allowedInputScopes: ["whole_sequence", "selection", "manual"],
    defaultInputScope: "whole_sequence",
  }),
  ready({
    id: "analyze.orf-finder",
    section: "analyze",
    label: "ORF finder",
    description: "Forward, reverse, and circular-origin ORF discovery.",
    rank: 40,
    modulePath: "src/features/analysis/orfFinder.js",
    exportName: "findOrfs",
    tags: ["sequence", "orf", "translation", "protein"],
    outputs: ["features"],
    allowedInputScopes: ["whole_sequence", "selection", "manual"],
    defaultInputScope: "whole_sequence",
  }),
  ready({
    id: "analyze.common-feature-annotation",
    section: "analyze",
    label: "Auto-annotate common features",
    description:
      "Annotate self-curated common molecular-biology feature motifs.",
    rank: 45,
    modulePath: "src/features/annotation/commonFeatures.js",
    exportName: "buildCommonFeatureAnnotations",
    ipPolicy: "self-curated",
    tags: ["annotation", "feature", "motif"],
    outputs: ["annotations"],
    allowedInputScopes: ["whole_sequence", "manual"],
    defaultInputScope: "whole_sequence",
  }),
  ready({
    id: "analyze.translate-frames",
    section: "analyze",
    label: "Translate DNA",
    description:
      "Translate DNA in reading frames with explicit ambiguous codons.",
    rank: 50,
    modulePath: "src/features/analysis/translate.js",
    exportName: "translateFrames",
    tags: ["sequence", "translation", "protein"],
    outputs: ["frames"],
    allowedInputScopes: ["feature", "selection", "manual"],
    defaultInputScope: "feature",
  }),
  ready({
    id: "analyze.codon-usage",
    section: "analyze",
    label: "Codon usage",
    description:
      "Codon counts, amino-acid counts, synonymous fractions, and GC3.",
    rank: 60,
    modulePath: "src/features/analysis/codonUsage.js",
    exportName: "codonUsage",
    tags: ["sequence", "codon", "gc3", "translation"],
    outputs: ["table", "warnings"],
    allowedInputScopes: ["feature", "selection", "manual"],
    defaultInputScope: "feature",
  }),
  ready({
    id: "analyze.sequence-search",
    section: "analyze",
    label: "Find sequence or motif",
    description:
      "Forward/reverse and circular motif matching with IUPAC support.",
    rank: 70,
    modulePath: "src/features/analysis/sequenceSearch.js",
    exportName: "findMatches",
    tags: ["sequence", "search", "motif", "iupac"],
    outputs: ["matches"],
    allowedInputScopes: ["whole_sequence", "selection", "manual"],
    defaultInputScope: "whole_sequence",
  }),
  ready({
    id: "analyze.sequence-complexity",
    section: "analyze",
    label: "Sequence complexity",
    description:
      "Internal QC warning engine for homopolymers, repeats, and GC extremes.",
    rank: 80,
    modulePath: "src/features/analysis/sequenceComplexity.js",
    exportName: "sequenceComplexity",
    surface: "internal",
    tags: ["sequence", "complexity", "repeat", "quality"],
    outputs: ["warnings", "regions"],
  }),
  ready({
    id: "analyze.protein-stats",
    section: "analyze",
    label: "Protein properties",
    description: "Residue composition, molecular weight, pI, and GRAVY.",
    rank: 90,
    modulePath: "src/features/analysis/proteinStats.js",
    exportName: "proteinStats",
    tags: ["protein", "pi", "hydropathy", "mass"],
    inputs: ["protein"],
    outputs: ["summary"],
  }),
  ready({
    id: "analyze.nn-tm",
    section: "analyze",
    label: "Nearest-neighbor Tm",
    description: "Internal primer/oligo Tm engine with documented salt model.",
    rank: 100,
    modulePath: "src/features/analysis/nnTm.js",
    exportName: "nearestNeighborTm",
    ipPolicy: "public-literature",
    surface: "internal",
    tags: ["oligo", "primer", "tm", "thermodynamics"],
    inputs: ["oligo"],
    outputs: ["temperature"],
  }),

  ready({
    id: "enzymes.restriction-sites",
    section: "enzymes",
    label: "Restriction sites",
    description:
      "Find curated restriction-enzyme cut sites on linear or circular DNA.",
    rank: 10,
    modulePath: "src/features/enzymes/findCutSites.js",
    exportName: "findCutSites",
    ipPolicy: "self-curated",
    tags: ["restriction", "enzyme", "site"],
    outputs: ["cutSites"],
    allowedInputScopes: ["whole_sequence", "manual"],
    defaultInputScope: "whole_sequence",
  }),
  ready({
    id: "enzymes.digest-map",
    section: "enzymes",
    label: "Restriction digest map",
    description:
      "Summarize cut counts, unique cutters, non-cutters, and fragments.",
    rank: 20,
    modulePath: "src/features/analysis/restrictionMap.js",
    exportName: "digest",
    ipPolicy: "self-curated",
    tags: ["restriction", "digest", "fragment"],
    outputs: ["fragments", "summary"],
    allowedInputScopes: ["whole_sequence", "manual"],
    defaultInputScope: "whole_sequence",
  }),
  ready({
    id: "enzymes.compatible-ends",
    section: "enzymes",
    label: "Compatible ends",
    description:
      "Check blunt and cohesive-end compatibility with explicit reasons.",
    rank: 30,
    modulePath: "src/features/enzymes/compatibleEnds.js",
    exportName: "checkCompatibleEnds",
    ipPolicy: "self-curated",
    tags: ["restriction", "overhang", "sticky-end", "blunt", "ligation"],
    inputs: ["enzyme", "overhang"],
    outputs: ["compatibility"],
  }),
  ready({
    id: "enzymes.virtual-gel",
    section: "enzymes",
    label: "Virtual gel",
    description:
      "Convert digest fragments into deterministic gel-band positions.",
    rank: 40,
    modulePath: "src/features/enzymes/virtualGel.js",
    exportName: "virtualGel",
    tags: ["restriction", "digest", "gel", "fragment"],
    inputs: ["fragments"],
    outputs: ["bands"],
    allowedInputScopes: ["whole_sequence", "manual"],
    defaultInputScope: "whole_sequence",
  }),

  ready({
    id: "primers.properties",
    section: "primers",
    label: "Primer properties",
    description: "NN Tm, GC, reverse complement, ssDNA mass, and warnings.",
    rank: 10,
    modulePath: "src/features/primers/primerProperties.js",
    exportName: "primerProperties",
    tags: ["oligo", "primer", "tm", "qc"],
    inputs: ["oligo"],
    outputs: ["summary", "warnings"],
  }),
  ready({
    id: "primers.batch-qc",
    section: "primers",
    label: "Primer batch QC",
    description:
      "Batch primer properties, pair compatibility, and Tm-spread warnings.",
    rank: 20,
    modulePath: "src/features/primers/primerBatch.js",
    exportName: "analyzePrimerBatch",
    tags: ["oligo", "primer", "batch", "qc"],
    inputs: ["oligos"],
    outputs: ["summary", "warnings"],
  }),
  ready({
    id: "primers.design-pcr",
    section: "primers",
    label: "PCR primer design",
    description:
      "Design side-flanking primers with NN Tm and constraint warnings.",
    rank: 30,
    modulePath: "src/features/primers/designPrimers.js",
    exportName: "designPrimers",
    tags: ["primer", "design", "pcr", "amplicon"],
    outputs: ["primerPair", "warnings"],
    allowedInputScopes: ["feature", "selection", "manual"],
    defaultInputScope: "feature",
  }),
  ready({
    id: "primers.simulate-pcr",
    section: "primers",
    label: "Simulate PCR",
    description: "Predict exact PCR products and off-target warnings.",
    rank: 40,
    modulePath: "src/features/primers/simulatePcr.js",
    exportName: "simulatePcr",
    tags: ["primer", "pcr", "amplicon", "off-target"],
    inputs: ["template", "primers"],
    outputs: ["products", "warnings"],
    allowedInputScopes: ["whole_sequence", "manual"],
    defaultInputScope: "whole_sequence",
  }),
  ready({
    id: "primers.mutagenesis",
    section: "primers",
    label: "Mutagenesis primers",
    description:
      "Design SNV, insertion, deletion, and circular mutagenesis primers.",
    rank: 50,
    modulePath: "src/features/primers/designMutagenesisPrimers.js",
    exportName: "designMutagenesisPrimers",
    tags: ["primer", "design", "mutagenesis"],
    outputs: ["primerPair", "warnings"],
    allowedInputScopes: ["feature", "selection", "manual"],
    defaultInputScope: "selection",
  }),

  ready({
    id: "clone.plan",
    section: "clone",
    label: "Plan cloning",
    description:
      "Choose a cloning strategy, validate inputs, and preview the product.",
    rank: 10,
    modulePath: "src/features/cloning/clonePlan.js",
    exportName: "planClone",
    tags: ["planning", "validation", "construct"],
    inputs: ["constructs"],
    outputs: ["plan", "product"],
  }),
  ready({
    id: "clone.workflow",
    section: "clone",
    label: "Clone workflow graph",
    description:
      "Internal workflow graph builder for cloning plans and history entries.",
    rank: 20,
    modulePath: "src/features/cloning/cloneWorkflow.js",
    exportName: "buildCloneWorkflow",
    surface: "internal",
    tags: ["workflow", "history", "provenance"],
    inputs: ["plan", "history"],
    outputs: ["nodes", "edges", "checklist"],
  }),
  ready({
    id: "clone.history",
    section: "clone",
    label: "Clone history",
    description:
      "Internal provenance record builder for successful and failed cloning plans.",
    rank: 30,
    modulePath: "src/features/cloning/cloneHistory.js",
    exportName: "buildCloneHistoryEntry",
    surface: "internal",
    tags: ["history", "provenance", "audit"],
    inputs: ["plan"],
    outputs: ["historyEntry"],
  }),
  ready({
    id: "clone.restriction",
    section: "clone",
    label: "Restriction cloning",
    description:
      "Digest vector/insert, match compatible ends, and ligate products.",
    rank: 40,
    modulePath: "src/features/cloning/restrictionClone.js",
    exportName: "restrictionClone",
    ipPolicy: "self-curated",
    tags: ["restriction", "ligation", "junction"],
    inputs: ["vector", "insert", "enzymes"],
    outputs: ["product", "junctions"],
  }),
  ready({
    id: "clone.terminal-homology",
    section: "clone",
    label: "Homology assembly",
    description: "Assemble blunt fragments by exact terminal overlaps.",
    rank: 50,
    modulePath: "src/features/cloning/gibsonAssembly.js",
    exportName: "gibsonAssembly",
    // Common method names stay search-only aliases; the visible product label
    // remains vendor-neutral.
    tags: ["overlap", "homology", "assembly", "gibson", "in-fusion", "slic"],
    inputs: ["fragments"],
    outputs: ["product", "overlaps"],
  }),
  ready({
    id: "clone.type-iis",
    section: "clone",
    label: "Type IIS assembly",
    description:
      "Digest Type IIS parts, order compatible overhangs, and reject retained sites.",
    rank: 60,
    modulePath: "src/features/cloning/goldenGate.js",
    exportName: "goldenGate",
    ipPolicy: "self-curated",
    tags: ["type-iis", "overhang", "scarless", "golden-gate", "moclo"],
    inputs: ["parts", "enzyme"],
    outputs: ["product", "order"],
  }),

  ready({
    id: "verify.sequencing",
    section: "verify",
    label: "Sequencing verification",
    description:
      "Internal deterministic read-to-reference verification verdict engine.",
    rank: 10,
    modulePath: "src/features/sequencing/verifySequencing.js",
    exportName: "verifySequencing",
    surface: "internal",
    tags: ["sequencing", "verification", "alignment", "variant"],
    inputs: ["reference", "reads"],
    outputs: ["verdict", "variants"],
  }),
  ready({
    id: "verify.parse-and-verify",
    section: "verify",
    label: "Import results and verify",
    description:
      "Import local sequencing/reference files and run verification.",
    rank: 20,
    modulePath: "src/features/sequencing/parseSequencingFiles.js",
    exportName: "parseAndVerify",
    tags: ["sequencing", "sanger", "ab1", "file", "verification"],
    inputs: ["files"],
    outputs: ["verdict", "importReport"],
  }),
  ready({
    id: "verify.alignment-tracks",
    section: "verify",
    label: "Verification alignment tracks",
    description:
      "Internal adapter that converts verification verdicts into OVE-ready gapped tracks.",
    rank: 30,
    modulePath: "src/features/sequencing/sequencingToAlignmentTracks.js",
    exportName: "sequencingToAlignmentTracks",
    surface: "internal",
    tags: ["sequencing", "alignment", "track", "adapter"],
    inputs: ["verdict", "reference"],
    outputs: ["alignmentTracks"],
  }),
  ready({
    id: "verify.summary",
    section: "verify",
    label: "Verification summary",
    description:
      "Internal summary builder for coverage, variant, and warning result sections.",
    rank: 40,
    modulePath: "src/features/sequencing/verificationSummary.js",
    exportName: "summarizeVerification",
    surface: "internal",
    tags: ["sequencing", "summary", "coverage", "variant"],
    inputs: ["verdict"],
    outputs: ["summary"],
  }),

  ready({
    id: "compare.sequence-diff",
    section: "compare",
    label: "Sequence diff",
    description:
      "Pairwise diff with explicit SNV, insertion, and deletion rows.",
    rank: 10,
    modulePath: "src/features/compare/sequenceDiff.js",
    exportName: "sequenceDiff",
    tags: ["diff", "variant", "alignment"],
    inputs: ["reference", "query"],
    outputs: ["variants", "alignment"],
  }),
  ready({
    id: "compare.feature-diff",
    section: "compare",
    label: "Feature diff",
    description: "Classify unchanged, changed, added, and removed features.",
    rank: 20,
    modulePath: "src/features/compare/featureDiff.js",
    exportName: "featureDiff",
    tags: ["feature", "diff", "annotation"],
    inputs: ["features"],
    outputs: ["diff"],
  }),
  ready({
    id: "compare.sequence-set",
    section: "compare",
    label: "Sequence set comparison",
    description:
      "Group exact, reverse-complement, and circular-rotation duplicates.",
    rank: 30,
    modulePath: "src/features/compare/sequenceSet.js",
    exportName: "compareSequenceSet",
    tags: ["duplicate", "dedupe", "circular"],
    inputs: ["records"],
    outputs: ["groups"],
  }),

  ready({
    id: "convert.parse-fasta",
    section: "convert",
    label: "Clean / validate FASTA",
    description: "Validate multi-record FASTA and report cleanup warnings.",
    rank: 10,
    modulePath: "src/features/formats/fastaTools.js",
    exportName: "parseFasta",
    biologicalClaim: false,
    tags: ["format", "fasta", "parse", "import"],
    inputs: ["text"],
    outputs: ["records", "warnings"],
  }),
  ready({
    id: "convert.write-fasta",
    section: "convert",
    label: "FASTA formatter",
    description: "Normalize FASTA headers, records, and wrapped output.",
    rank: 20,
    modulePath: "src/features/formats/fastaTools.js",
    exportName: "writeFasta",
    biologicalClaim: false,
    tags: ["format", "fasta", "write", "export"],
    inputs: ["records"],
    outputs: ["text"],
  }),
  ready({
    id: "convert.split-fasta",
    section: "convert",
    label: "Split FASTA",
    description: "Split multi-record FASTA into safe deterministic file names.",
    rank: 30,
    modulePath: "src/features/formats/fastaTools.js",
    exportName: "splitFastaByRecord",
    biologicalClaim: false,
    tags: ["format", "fasta", "split"],
    inputs: ["text"],
    outputs: ["files"],
  }),
  ready({
    id: "convert.combine-fasta",
    section: "convert",
    label: "Combine FASTA",
    description:
      "Combine FASTA text and records into one deterministic FASTA string.",
    rank: 40,
    modulePath: "src/features/formats/fastaTools.js",
    exportName: "combineFasta",
    biologicalClaim: false,
    tags: ["format", "fasta", "combine"],
    inputs: ["records", "text"],
    outputs: ["text"],
  }),
  ready({
    id: "convert.reverse-complement-fasta",
    section: "convert",
    label: "Reverse-complement FASTA",
    description:
      "Reverse-complement every DNA FASTA record with normalized output.",
    rank: 50,
    modulePath: "src/features/formats/fastaTools.js",
    exportName: "reverseComplementFasta",
    tags: ["sequence", "format", "fasta", "reverse-complement"],
    inputs: ["records", "text"],
    outputs: ["records", "text"],
  }),
  ready({
    id: "convert.format-warnings",
    section: "convert",
    label: "Format safety warnings",
    description:
      "Internal classifier for lossy import/export warnings before confirmation.",
    rank: 60,
    modulePath: "src/features/formats/formatWarnings.js",
    exportName: "classifyImportMessage",
    biologicalClaim: false,
    surface: "internal",
    tags: ["format", "safety", "lossy"],
    inputs: ["messages"],
    outputs: ["warnings"],
  }),
  ready({
    id: "convert.sequence-format-io",
    section: "convert",
    label: "GenBank and FASTA conversion",
    description:
      "Import and export common sequence formats with explicit loss warnings.",
    rank: 65,
    modulePath: "src/features/formats/sequenceFormatIo.js",
    exportName: "parseSequenceInput",
    biologicalClaim: false,
    requiresGolden: true,
    tags: ["format", "genbank", "fasta", "import", "export", "lossy"],
    inputs: ["file", "record", "format"],
    outputs: ["records", "text", "warnings"],
  }),
  ready({
    id: "convert.format-fidelity-audit",
    section: "convert",
    label: "Format fidelity audit",
    description:
      "Internal regression audit for format round-trips and lossy paths.",
    rank: 70,
    modulePath: "src/features/formats/formatFidelityAudit.js",
    exportName: "formatFidelityAudit",
    biologicalClaim: false,
    requiresGolden: true,
    surface: "internal",
    tags: ["format", "roundtrip", "fidelity", "audit"],
    inputs: ["record", "format"],
    outputs: ["audit"],
  }),

  ready({
    id: "calculators.mass-to-moles",
    section: "calculators",
    label: "Mass to amount",
    description: "Convert mass and molecular weight to molar amount.",
    rank: 10,
    modulePath: "src/features/calculators/solutionCalculators.js",
    exportName: "massToMoles",
    biologicalClaim: false,
    requiresGolden: true,
    tags: ["calculator", "solution", "mass", "moles"],
    inputs: ["mass", "molecularWeight"],
    outputs: ["amount"],
  }),
  ready({
    id: "calculators.moles-to-mass",
    section: "calculators",
    label: "Amount to mass",
    description: "Convert molar amount and molecular weight to mass.",
    rank: 20,
    modulePath: "src/features/calculators/solutionCalculators.js",
    exportName: "molesToMass",
    biologicalClaim: false,
    tags: ["calculator", "solution", "mass", "moles"],
    inputs: ["amount", "molecularWeight"],
    outputs: ["mass"],
  }),
  ready({
    id: "calculators.mass-concentration",
    section: "calculators",
    label: "Mass concentration to molarity",
    description: "Convert mass concentration to molarity with explicit units.",
    rank: 30,
    modulePath: "src/features/calculators/solutionCalculators.js",
    exportName: "massConcentrationToMolarity",
    biologicalClaim: false,
    tags: ["calculator", "solution", "concentration", "molarity"],
    inputs: ["massConcentration", "molecularWeight"],
    outputs: ["molarity"],
  }),
  ready({
    id: "calculators.molarity",
    section: "calculators",
    label: "Molarity to mass concentration",
    description: "Convert molarity to mass concentration with explicit units.",
    rank: 40,
    modulePath: "src/features/calculators/solutionCalculators.js",
    exportName: "molarityToMassConcentration",
    biologicalClaim: false,
    tags: ["calculator", "solution", "concentration", "molarity"],
    inputs: ["molarity", "molecularWeight"],
    outputs: ["massConcentration"],
  }),
  ready({
    id: "calculators.dilution",
    section: "calculators",
    label: "Dilution solver",
    description: "Solve C1V1=C2V2 style dilutions with unit checks.",
    rank: 50,
    modulePath: "src/features/calculators/solutionCalculators.js",
    exportName: "solveDilution",
    biologicalClaim: false,
    tags: ["calculator", "solution", "dilution"],
    inputs: ["concentration", "volume"],
    outputs: ["concentration", "volume", "warnings"],
  }),
  ready({
    id: "calculators.serial-dilution",
    section: "calculators",
    label: "Serial dilution",
    description: "Generate deterministic serial dilution step tables.",
    rank: 60,
    modulePath: "src/features/calculators/solutionCalculators.js",
    exportName: "serialDilution",
    biologicalClaim: false,
    tags: ["calculator", "solution", "dilution", "series"],
    inputs: ["concentration", "dilutionFactor"],
    outputs: ["table"],
  }),

  ready({
    id: "analyze.local-similarity-search",
    section: "analyze",
    label: "Local similarity search",
    description:
      "Internal local-library search engine pending polished library UX.",
    rank: 900,
    modulePath: "src/features/analysis/localSimilaritySearch.js",
    exportName: "localSimilaritySearch",
    surface: "internal",
    tags: ["sequence", "similarity", "search", "library"],
    inputs: ["query", "localLibrary"],
    outputs: ["matches"],
  }),
  ready({
    id: "analyze.protein-domain-motifs",
    section: "analyze",
    label: "Protein domain motifs",
    description:
      "Internal protein motif scanner pending curated/user motif-set UX.",
    rank: 910,
    modulePath: "src/features/analysis/proteinMotifScan.js",
    exportName: "scanProteinMotifs",
    ipPolicy: "self-curated",
    surface: "internal",
    tags: ["protein", "domain", "motif", "scan"],
    inputs: ["protein", "motifs"],
    outputs: ["matches"],
  }),
  ready({
    id: "enzymes.custom-library",
    section: "enzymes",
    label: "Custom enzyme library",
    description:
      "Internal enzyme-library settings engine for custom entries and panels.",
    rank: 900,
    modulePath: "src/features/enzymes/customEnzymeLibrary.js",
    exportName: "customEnzymeLibrary",
    ipPolicy: "self-curated",
    surface: "internal",
    tags: ["restriction", "enzyme", "custom", "library"],
    inputs: ["enzymeEntries"],
    outputs: ["enzymePanel"],
  }),
  ready({
    id: "enzymes.methylation-rules",
    section: "enzymes",
    label: "Methylation-aware restriction scan",
    description:
      "Internal advanced restriction-scan filter for user-supplied methylation rules.",
    rank: 910,
    modulePath: "src/features/enzymes/methylationRules.js",
    exportName: "methylationAwareRestrictionScan",
    ipPolicy: "self-curated",
    surface: "internal",
    tags: ["restriction", "methylation", "filter"],
    inputs: ["sequence", "enzymes", "rules"],
    outputs: ["filteredCutSites"],
  }),
  ready({
    id: "primers.sequencing-primer-picker",
    section: "primers",
    label: "Sequencing primer picker",
    description:
      "Choose verification primers for a target region with coverage and Tm constraints.",
    rank: 900,
    modulePath: "src/features/primers/sequencingPrimerPicker.js",
    exportName: "sequencingPrimerPicker",
    tags: ["primer", "sequencing", "coverage", "sanger"],
    inputs: ["sequence", "targetRegion"],
    outputs: ["primers", "coverage"],
    allowedInputScopes: ["feature", "selection", "manual"],
    defaultInputScope: "feature",
  }),
  ready({
    id: "clone.overhang-ta",
    section: "clone",
    label: "A/T overhang cloning",
    description:
      "Model single-base A/T overhang vector-insert compatibility with explicit failure reasons.",
    rank: 900,
    modulePath: "src/features/cloning/taOverhangClone.js",
    exportName: "taOverhangClone",
    tags: ["overhang", "ligation", "ta"],
    inputs: ["vector", "insert"],
    outputs: ["product", "junctions"],
  }),
  ready({
    id: "clone.recombination-assembly",
    section: "clone",
    label: "Site-specific recombination assembly",
    description:
      "Assemble parts by caller-supplied terminal recombination sites.",
    rank: 910,
    modulePath: "src/features/cloning/recombinationAssembly.js",
    exportName: "recombinationAssembly",
    ipPolicy: "self-curated",
    tags: ["recombination", "assembly", "terminal-site"],
    inputs: ["parts", "recombinationSites"],
    outputs: ["product", "junctions"],
  }),
  ready({
    id: "clone.mutagenesis-workflow",
    section: "clone",
    label: "Mutagenesis workflow",
    description:
      "Design mutagenic primers and open the edited product with pinned construction history.",
    rank: 920,
    modulePath: "src/features/cloning/mutagenesisWorkflow.js",
    exportName: "mutagenesisWorkflow",
    tags: ["mutagenesis", "workflow", "primer"],
    inputs: ["template", "mutation"],
    outputs: ["plan", "primers", "product"],
  }),
  ready({
    id: "verify.chromatogram-qc",
    section: "verify",
    label: "Chromatogram QC",
    description:
      "Internal Sanger-read QC section for parsed chromatogram peaks.",
    rank: 900,
    modulePath: "src/features/sequencing/chromatogramQc.js",
    exportName: "chromatogramQc",
    surface: "internal",
    tags: ["sequencing", "sanger", "ab1", "chromatogram", "quality"],
    inputs: ["chromatogram"],
    outputs: ["quality", "warnings"],
  }),
  ready({
    id: "compare.map-diff-report",
    section: "compare",
    label: "Map diff report",
    description:
      "Combine sequence and feature diffs into a review-ready plasmid map change report.",
    rank: 900,
    modulePath: "src/features/compare/mapDiffReport.js",
    exportName: "mapDiffReport",
    tags: ["map", "diff", "report"],
    inputs: ["reference", "query"],
    outputs: ["report"],
  }),
  ready({
    id: "convert.genbank-roundtrip-audit",
    section: "convert",
    label: "GenBank round-trip audit",
    description:
      "Internal regression audit for GenBank record, feature, and topology fidelity.",
    rank: 900,
    modulePath: "src/features/formats/genbankRoundTripAudit.js",
    exportName: "genbankRoundTripAudit",
    biologicalClaim: false,
    requiresGolden: true,
    surface: "internal",
    tags: ["format", "genbank", "roundtrip", "audit"],
    inputs: ["record"],
    outputs: ["audit"],
  }),
  ready({
    id: "calculators.od260-nucleic-acid",
    section: "calculators",
    label: "OD260 nucleic-acid concentration",
    description:
      "Calculate nucleic-acid concentration from absorbance with documented assumptions.",
    rank: 70,
    modulePath: "src/features/calculators/solutionCalculators.js",
    exportName: "od260NucleicAcidConcentration",
    biologicalClaim: false,
    requiresGolden: true,
    tags: ["calculator", "concentration", "absorbance", "od260"],
    inputs: ["absorbance", "factor"],
    outputs: ["concentration"],
  }),
  ready({
    id: "calculators.copy-number",
    section: "calculators",
    label: "DNA copy number",
    description:
      "Convert DNA mass and length into molecule count with explicit unit handling.",
    rank: 80,
    modulePath: "src/features/calculators/solutionCalculators.js",
    exportName: "dnaCopyNumber",
    biologicalClaim: false,
    requiresGolden: true,
    tags: ["calculator", "dna", "copy-number", "mass"],
    inputs: ["mass", "length"],
    outputs: ["copies"],
  }),
  ready({
    id: "calculators.ligation-ratio",
    section: "calculators",
    label: "Ligation insert mass",
    description:
      "Insert mass to add for a target insert:vector molar ratio, from vector amount and both lengths.",
    rank: 85,
    modulePath: "src/features/calculators/solutionCalculators.js",
    exportName: "ligationInsertMass",
    biologicalClaim: false,
    requiresGolden: true,
    tags: ["calculator", "ligation", "cloning", "molar-ratio"],
    inputs: ["mass", "length"],
    outputs: ["mass"],
  }),
];

export const TOOL_CATALOG = deepFreeze(catalog);

const cloneTool = (tool) => ({
  ...tool,
  tags: [...tool.tags],
  inputs: [...tool.inputs],
  outputs: [...tool.outputs],
  allowedInputScopes: [...tool.allowedInputScopes],
  outputKinds: [...tool.outputKinds],
});

const sectionIds = new Set(TOOL_MENU_CONTRACT.sectionOrder);
const validStatuses = new Set(STATUSES);
const validDataPolicies = new Set(DATA_POLICIES);
const validIpPolicies = new Set(IP_POLICIES);
const validSurfaces = new Set(SURFACES);
const validInputScopes = new Set(TOOL_INPUT_SCOPES);

const validateStringListField = (tool, field, errors) => {
  const values = tool[field];
  if (!Array.isArray(values) || values.length === 0) {
    errors.push(`${tool.id}: ${field} must be a nonempty string array`);
    return;
  }
  for (const value of values) {
    if (typeof value !== "string" || value.trim() === "") {
      errors.push(`${tool.id}: ${field} contains an invalid value`);
      return;
    }
  }
};

const TOOL_SEARCH_ALIASES = Object.freeze({
  "clone.terminal-homology": ["gibson", "in-fusion", "slic"],
  "clone.type-iis": ["golden gate", "goldengate", "moclo"],
  "clone.recombination-assembly": ["gateway"],
});

export const listTools = ({
  section,
  status,
  includePlanned = false,
  includeInternal = false,
  query = "",
} = {}) => {
  const needle = String(query ?? "")
    .trim()
    .toLowerCase();
  return TOOL_CATALOG.filter((tool) => {
    if (section && tool.section !== section) return false;
    if (status && tool.status !== status) return false;
    if (!includePlanned && tool.status !== "ready") return false;
    if (!includeInternal && tool.surface === "internal") return false;
    if (!needle) return true;
    return [
      tool.id,
      tool.label,
      tool.description,
      ...tool.tags,
      ...(TOOL_SEARCH_ALIASES[tool.id] ?? []),
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  })
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
    .map(cloneTool);
};

export const listToolSections = (opts = {}) =>
  TOOL_SECTIONS.map((section) => ({
    ...section,
    tools: listTools({ ...opts, section: section.id }),
  }));

export const findTool = (id) => {
  const tool = TOOL_CATALOG.find((entry) => entry.id === id);
  return tool ? cloneTool(tool) : null;
};

export const validateToolCatalog = (tools = TOOL_CATALOG) => {
  const errors = [];
  const warnings = [];
  const seen = new Set();
  const perSection = Object.fromEntries(
    TOOL_MENU_CONTRACT.sectionOrder.map((section) => [section, 0]),
  );

  for (const [index, tool] of tools.entries()) {
    if (!tool || typeof tool !== "object") {
      errors.push(`tool ${index} is not an object`);
      continue;
    }
    if (!tool.id || typeof tool.id !== "string") {
      errors.push(`tool ${index} is missing id`);
    } else if (seen.has(tool.id)) {
      errors.push(`duplicate tool id: ${tool.id}`);
    } else {
      seen.add(tool.id);
    }
    if (!sectionIds.has(tool.section)) {
      errors.push(`${tool.id}: unknown section ${tool.section}`);
    } else {
      perSection[tool.section] += 1;
    }
    if (!validStatuses.has(tool.status)) {
      errors.push(`${tool.id}: invalid status ${tool.status}`);
    }
    if (!validSurfaces.has(tool.surface)) {
      errors.push(`${tool.id}: invalid surface ${tool.surface}`);
    }
    if (!Number.isInteger(tool.rank) || tool.rank <= 0) {
      errors.push(`${tool.id}: rank must be a positive integer`);
    }
    if (tool.deterministic !== true) {
      errors.push(`${tool.id}: deterministic must be true`);
    }
    if (tool.biologicalClaim && tool.requiresGolden !== true) {
      errors.push(`${tool.id}: biological tools must require golden tests`);
    }
    if (!validDataPolicies.has(tool.dataPolicy)) {
      errors.push(`${tool.id}: invalid dataPolicy ${tool.dataPolicy}`);
    }
    if (!validIpPolicies.has(tool.ipPolicy)) {
      errors.push(`${tool.id}: invalid ipPolicy ${tool.ipPolicy}`);
    }
    if (tool.status === "ready") {
      if (!tool.modulePath || !tool.exportName) {
        errors.push(
          `${tool.id}: ready tools must declare modulePath/exportName`,
        );
      }
      if (
        typeof tool.modulePath === "string" &&
        !tool.modulePath.startsWith("src/features/")
      ) {
        errors.push(`${tool.id}: modulePath must stay under src/features/`);
      }
      if (
        typeof tool.modulePath === "string" &&
        (/\/ui\//.test(tool.modulePath) ||
          tool.modulePath.startsWith("src/pages/") ||
          tool.modulePath.startsWith("src/view/"))
      ) {
        errors.push(`${tool.id}: modulePath must not point to UI/pages/OVE`);
      }
    }
    if (!Array.isArray(tool.tags) || tool.tags.length === 0) {
      warnings.push(`${tool.id}: tags are empty`);
    }
    validateStringListField(tool, "inputs", errors);
    validateStringListField(tool, "outputs", errors);
    validateStringListField(tool, "allowedInputScopes", errors);
    validateStringListField(tool, "outputKinds", errors);
    if (
      Array.isArray(tool.allowedInputScopes) &&
      tool.allowedInputScopes.some((scope) => !validInputScopes.has(scope))
    ) {
      errors.push(`${tool.id}: allowedInputScopes contains an unknown scope`);
    }
    if (!tool.allowedInputScopes?.includes(tool.defaultInputScope)) {
      errors.push(
        `${tool.id}: defaultInputScope must be included in allowedInputScopes`,
      );
    }
  }

  for (const [section, count] of Object.entries(perSection)) {
    if (count === 0) errors.push(`section ${section} has no tools`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    summary: {
      total: tools.length,
      ready: tools.filter((tool) => tool?.status === "ready").length,
      planned: tools.filter((tool) => tool?.status === "planned").length,
      blocked: tools.filter((tool) => tool?.status === "blocked").length,
      perSection,
    },
  };
};

export default TOOL_CATALOG;
