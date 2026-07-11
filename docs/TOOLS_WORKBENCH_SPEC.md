# Tools Workbench Spec

> Owner decision: the top-level menu is `Tools`. Its second level is
> `Analyze / Enzymes / Primers / Clone / Verify / Compare / Convert /
> Calculators`. This document defines ibioflow's own tool taxonomy, API
> contracts, Rust/JS split, and compliance guardrails. It uses public,
> commonplace bioinformatics task categories as a feature radar, but does not
> copy OmicsTools, SnapGene, REBASE, pLannotate, or other proprietary/GPL data.

## 1. Product Model

Tools are not a pile of one-off dialogs. A tool can appear in three surfaces:

- **Menu command**: discoverable entry under `Tools`.
- **Right dock tab**: persistent, map-aware workbench for common tasks.
- **Track or artifact**: deterministic result rendered on the map/sequence view
  or exported as a sequence/report.

Every biological conclusion must come from a deterministic engine with golden
tests. UI and AI may explain or propose, but they cannot be the source of truth.

## 2. Menu Taxonomy

```text
Tools
  Analyze
    Sequence Statistics
    ORFs and Translation
    GC Content / GC Skew
    Protein Properties
    Motif / Pattern Search
  Enzymes
    Restriction Sites
    Simulate Digest
    Virtual Gel
    Compatible Ends
    Custom Enzyme Check
  Primers
    Design Primers
    PCR Products
    Primer Properties
    Mutagenesis Primers
    Sequencing Primers
  Clone
    Restriction Cloning
    Gibson / In-Fusion / SLIC
    Golden Gate / MoClo
    Clone Plan Validator
    Clone History
  Verify
    Sequencing Tracks
    Variant Table
    Coverage Summary
    Design-vs-Result Verdict
  Compare
    Sequence Diff
    Feature Diff
    Version Diff
    Alignment Summary
  Convert
    Reverse Complement
    Extract Region / Feature / CDS
    Batch FASTA Split / Combine
    GenBank / FASTA Conversion
    Clean DNA / Protein Sequence
    Inline Import / Export Loss Warnings
  Calculators
    DNA / RNA / Protein MW
    Oligo Tm / GC
    Dilution / Moles / Mass
    OD260 Estimate
```

## 3. Priority Ladder

### P0: ship next, high user value

1. **PCR Products** under `Primers`
   - Deterministic product simulation from template plus forward/reverse primers.
   - Handles circular templates, off-target/multiple products, exact product
     sequence, and primer Tm/GC metadata.

2. **Virtual Gel** under `Enzymes`
   - Consumes existing digest fragments.
   - Outputs band sizes, approximate relative migration, intensity, and
     unresolved-band warnings.

3. **Clone Plan Validator** under `Clone`
   - Normalizes restriction/Gibson/Golden Gate outputs into one product,
     junction, step, primer, warning, and failure-reason shape.

### P1: next differentiated workbench

4. **Sequence Diff** under `Compare`
   - Circular-aware SNV/indel and feature diff.
   - Reused by verify, version history, and clone validation.

5. **Mutagenesis Primers** under `Primers`
   - SNV/insertion/deletion primer design using `nearestNeighborTm`.
   - Mutation centered when possible; no valid pair means no product.

6. **Codon Usage** under `Analyze`
   - First pass computes usage from the current CDS only.
   - Organism-specific CAI/optimization requires registered public data sources.

### P2: later, data-source or network gated

7. **Codon Optimization**
   - Requires approved codon usage tables and clear provenance.

8. **CRISPR / gRNA**
   - PAM scanning can be local and deterministic.
   - Genome off-target requires user-provided genome or explicit public fetch.

9. **Database Connectors**
   - Public accession fetch is explicit user action.
   - Private sequence upload is never implicit.

## 4. Unified Result Shape

All tools should converge on this shape, even when some fields are empty:

```js
{
  ok: boolean,
  toolId: string,
  summary: object,
  tables: [{ id, columns, rows }],
  tracks: [],              // OVE-compatible or adapter-ready tracks
  sequenceArtifacts: [],   // products, amplicons, extracted sequences
  warnings: string[],
  reason?: string,
  provenance: {
    engine: string,
    version?: string,
    inputs: object,
    assumptions: string[],
  },
}
```

Failure paths must be explicit: return `ok:false` or a domain-specific
`product:null` with `reason`; never silently emit a plausible-looking biological
result.

## 5. Rust / JS Split

Use JavaScript for UI orchestration, small pure engines, and adapter payloads.
Move computation to Rust when any of these are true:

- The algorithm scans whole plasmids or batches repeatedly.
- A k-mer index, banded alignment, or dynamic programming matrix is needed.
- The same operation must remain responsive on large records.
- The result feeds a biological conclusion and benefits from a single, typed
  core shared by UI and future automation.

Initial Rust candidates:

- primer binding search and PCR specificity;
- all-enzyme scans and batch digest;
- circular-aware sequence diff/alignment;
- codon optimization with constraint search;
- large FASTA/GenBank batch parsing.

Rust commands should mirror stable domain APIs, not UI wording:

```text
run_pcr_products(params)
run_digest(params)
run_sequence_diff(params)
run_codon_usage(params)
```

The JS engine can remain the golden-tested reference for small cases while Rust
is introduced behind the same contract.

## 6. Compliance Rules

- Do not bundle REBASE-derived enzyme databases, pLannotate GPL code/data,
  SnapGene private content, Apple fonts, or scraped third-party tool text.
- Public biological constants and published algorithms must be recorded in
  `docs/compliance/DATA_SOURCES.md` when they introduce a new parameter table or
  dataset.
- Synthetic fixtures must state that they are project-authored and hand-derived.
- Network tools are off by default and require explicit user action.
- Private sequence content is local-only unless a feature requires upload and
  the user gives a second explicit confirmation.

## 7. First Implementation Slice

The first concrete tool is `Primers > PCR Products`.

Engine contract:

```js
simulatePcr(template, { forward, reverse }, opts) -> {
  products: [{
    sequence,
    start,
    end,
    length,
    circular,
    forwardBinding,
    reverseBinding,
    warnings,
  }],
  bindings: {
    forward: Binding[],
    reverse: Binding[],
  },
  warnings: string[],
  reason?: string,
}
```

Geometry:

- Coordinates are 0-based half-open on the forward template.
- The forward primer binds the forward strand and extends toward increasing
  coordinates.
- The reverse primer is provided 5'->3' as an oligo; it binds where its reverse
  complement matches the forward template and extends toward decreasing
  coordinates.
- A valid linear product starts at the forward binding start and ends at the
  reverse binding end.
- A valid circular product follows the clockwise path from the forward binding
  start through the reverse binding interval and may wrap the origin.
