# C — Cloning Engine: design & acceptance (先设计后实现)

> ROADMAP §3 C / §8 / §4 decision #2 (cloning moved before v0.3). This is the
> **design + acceptance contract**; implementation follows it. Iron law: anything
> that yields a biological conclusion (a construct sequence, a junction, a primer)
> is **deterministic + golden-tested**; no UI-"looks-right", no guessing. Engine
> first, UI later (a thin cloning panel is out of scope for this pass).

## 0. Scope this pass (minimal closed loops)

Deliver a deterministic, traceable, golden-tested engine for the core methods, each
as a **minimal closed loop** (correct happy path + the obvious failure modes), not
full parameterization:

1. **dsDNA model + digest** (foundation) — restriction digest → fragments with typed ends.
2. **Restriction cloning** — digest vector+insert, ligate compatible ends → circular product.
3. **Overlap assembly** (Gibson / In-Fusion / SLIC — same algorithm) — join fragments by terminal homology → circular product.
4. **Golden Gate / MoClo** (Type IIS) — digest with a Type IIS enzyme, assemble by 4-nt overhang matching, scarless → circular product.
5. **Site-directed mutagenesis** — apply a substitution/insertion/deletion edit → mutated product.
6. **Gateway (BP/LR)** and **TA/TOPO** — minimal loops if clean; otherwise design-only with explicit `unverified` scoping.

Plus **primer design** for overlap assembly and mutagenesis (Tm via the existing
`src/features/analysis/sequenceStats.js`). Every product carries a **provenance log**.

All new code lives under `src/features/cloning/`; tests under `tests/cloning/`. Pure
JS (no OVE/Redux/React/I/O), matching the style of `src/features/enzymes/`.

## 1. Data model (`src/features/cloning/dseq.js`)

A double-stranded DNA molecule is represented compactly (pydna-style `Dseq`; this is
a data structure / standard representation, implemented independently — no code copied):

```
Dseq = {
  watson: string,   // top strand, 5'->3'
  crick:  string,   // bottom strand, 5'->3' (i.e. the reverse-complement strand, written 5'->3')
  ovhg:   number,   // left-end stagger: watson 5'-end position minus crick 3'-end position
  circular: boolean // circular molecules have no ends; ovhg is 0 and watson is the full top strand
}
```

**Left-end overhang** is `ovhg`: `ovhg > 0` ⇒ 5' overhang (crick protrudes on the left),
`ovhg < 0` ⇒ 3' overhang (watson protrudes), `ovhg == 0` ⇒ blunt left end.
**Right-end overhang** is derived: `rightOvhg = len(watson) - len(crick) + ovhg`
(positive ⇒ 5' overhang where watson protrudes on the right).

Helpers (all golden-tested): `fromBlunt(seq)` (blunt linear), `fromOverhangs(...)`,
`reverseComplement(dseq)`, `leftEnd(dseq)`/`rightEnd(dseq)` → `{kind:"blunt"|"5'"|"3'", seq}`
(ss overhang 5'→3'), `toString()` (a fixed ASCII duplex render for test readability),
`circularize(dseq)` (requires self-compatible ends), `length(dseq)`.

### Worked example — EcoRI G^AATTC
Cutting blunt `...G AATTC...` yields a left fragment ending `...G` (top) with a
4-nt 5' overhang `AATT` on the **right** end (watson recessed), and a right fragment
beginning with a 4-nt 5' overhang `AATT` on its **left** end. Two EcoRI ends are
compatible because each has a 5' overhang `AATT` whose complement matches.
The golden test must render and assert these exact ends.

## 2. Digest engine (`src/features/cloning/digest.js`)

`digest(dseq | {sequence, circular}, enzymes, opts) -> Fragment[]`

- Uses `findCutSites` (`src/features/enzymes/findCutSites.js`) for top-strand cut
  positions, and the enzyme entry's `cutBottom` for the bottom-strand nick, to build
  each fragment's two ends. Handles **linear** (n+1 fragments for n cuts, with the
  two terminal ends inherited from the input) and **circular** (n fragments for n
  cuts; a single cut linearizes; zero cuts ⇒ uncut, returned as-is).
- **Origin-crossing** cuts on circular templates produce a fragment that spans the
  origin — coordinates handled mod length (reuse the modulo logic already in
  `findCutSites`).
- Each fragment is a `Dseq` plus `{ sourceCut: {enzyme, pos}, ... }` for provenance.
- Returns fragments sorted by start; deterministic order.

**Acceptance / golden** (`tests/cloning/digest.test.mjs`): single-cutter linearizes a
circle; double digest of a circle → 2 fragments with the right ends; blunt vs 5' vs 3'
overhang ends asserted via `toString()`; origin-crossing cut; no-site ⇒ uncut. Every
expected fragment/end hand-derived in comments.

## 3. Ligation primitive (`src/features/cloning/ligate.js`)

`endsCompatible(endA, endB) -> boolean`: blunt+blunt always; sticky+sticky iff the
overhangs are complementary, same length, and same kind (5'/5' or 3'/3'). `ligate`
joins two fragments at compatible ends, fusing the overhang once (no duplication),
returning a new `Dseq`. `circularize` ligates a fragment's own two ends if compatible.

**Acceptance**: EcoRI+EcoRI ligate; EcoRI+BamHI do NOT (incompatible overhangs);
blunt+blunt ligate; SalI(GTCGAC, 5' TCGA)+XhoI(CTCGAG, 5' TCGA) **are** compatible
(known compatible-cohesive pair — a deliberate golden case); junction sequence exact.

## 4. Method engines

Each: pure function, returns `{ products: Dseq[], steps: ProvenanceStep[], warnings: [] }`
or `{ products: [], error }`. Ambiguity (multiple possible products) is reported, never
silently resolved.

### 4.1 Restriction cloning (`restrictionCloning.js`)
Inputs: vector dseq, insert dseq, enzyme(s). Digest both, pick the vector backbone
fragment and the insert fragment, ligate compatible ends into a circular product.
Directional (two different cut ends) vs non-directional (same end both sides → two
orientations reported). Golden: classic directional EcoRI/BamHI insert into a MCS;
non-directional single-enzyme (2 orientations); incompatible-ends ⇒ error.

### 4.2 Overlap assembly (`overlapAssembly.js`) — Gibson/In-Fusion/SLIC
Inputs: ordered or unordered linear fragments, `minOverlap` (default 15–20).
Find terminal homology between fragment ends (exact match of length ≥ minOverlap),
chain them, fuse overlaps once, close into a circle. Order-independent search;
report the assembly order found. Golden: 3-fragment Gibson into a circle (junctions
exact, overlaps fused once); ambiguous/insufficient overlap ⇒ warning/error.

### 4.3 Golden Gate (`goldenGate.js`) — Type IIS
Inputs: backbone + part fragments, a Type IIS enzyme (BsaI/BsmBI/BbsI/SapI).
Digest each with the Type IIS enzyme (cuts **outside** its recognition site, dropping
the recognition site into the cut-away piece → **scarless**), assemble by unique 4-nt
(SapI: 3-nt) overhang matching into a circle. Golden: 2-part + backbone BsaI assembly
with defined fusion sites → exact scarless circular product; duplicate/incompatible
overhangs ⇒ error.

### 4.4 Site-directed mutagenesis (`mutagenesis.js`)
Inputs: template dseq, edit `{kind:"sub"|"ins"|"del", pos, ...}`. Apply deterministically
(circular-aware), return mutated product + the changed region. Golden: point substitution;
small insertion; deletion; edit spanning the origin on a circle.

### 4.5 Gateway / TA-TOPO (`gateway.js`, `taTopo.js`)
Gateway: attB×attP→attL+attR (BP), attL×attR→attB+attP (LR) via self-built att site
defs (record provenance). TA/TOPO: insert with single 3'-A overhang into a 3'-T vector
(special case of §3). Deliver as minimal loops if clean; else design-only, mark
`unverified` and defer with a TODO entry. Do not fake correctness.

## 5. Primer design (`primers.js`)
- Overlap-assembly primers: for each junction, a primer = homology arm (from neighbor)
  + annealing region (template), annealing region grown to a target Tm.
- Mutagenesis primers: QuikChange-style, mutation centered, flanks grown to target Tm.
- Tm via `meltingTemp` in `src/features/analysis/sequenceStats.js` (reuse; document
  the formula already used there). Report each primer's seq, length, Tm, GC.
Golden: deterministic primer for a fixed junction/mutation at a fixed Tm target.

## 6. Enzyme dataset additions (foundation)
Add **Type IIS** entries to `src/features/enzymes/restrictionEnzymes.js` (self-built,
same provenance rules; the `cutTop`/`cutBottom` model already expresses cut-outside-site):
- BsaI `GGTCTC(1/5)` → 4-nt 5' overhang, 1 nt downstream.
- BsmBI/Esp3I `CGTCTC(1/5)`; BbsI/BpiI `GAAGAC(2/6)`; SapI `GCTCTTC(1/4)` (3-nt overhang).
Hand-verify geometry; keep `tests/enzymes/enzymes.test.mjs` green; extend it for the new
Type IIS cut positions (forward + reverse strand, since these are non-palindromic).

## 7. Provenance / traceability
Every product returns `steps: [{op, inputs, enzyme?, junction?, note}]` so a product is
fully reconstructible — the ROADMAP requirement that "产物、引物、步骤和失败原因必须可追溯".

## 8. Non-goals this pass
No cloning UI panel, no AI suggestions, no codon optimization, no CRISPR (P4/P5). No
network. Products are plain `Dseq`; converting a product to OVE `sequenceData` for the
editor is a thin follow-up, not part of the engine.
