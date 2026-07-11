# UX Layout Strategy — SnapGene-familiar, IP-safe, differentiated

> Goal: lower the learning curve by mirroring SnapGene's **information architecture
> and interaction conventions** (so users' muscle memory transfers), while keeping
> a **distinct visual identity** to avoid IP/trade-dress risk and build our own brand.

## IP principle (NOT legal advice — get a real IP review before public launch)

Copyright protects **expression**, not **ideas or function**.

- **Safe to mirror (functional, not protectable):** the information architecture
  and industry-standard interaction conventions. A plasmid editor with a menu bar
  + toolbar + circular/linear/sequence map tabs + side panels for enzymes/features
  + a status bar is a *functional convention* shared by SnapGene, Benchling,
  Geneious, ApE, and the open-source OVE we already build on. Where the function
  dictates the form ("merger doctrine" / "scènes à faire"), the form isn't
  copyrightable. Apple v. Microsoft established that generic GUI conventions aren't
  protectable "look and feel."
- **Must NOT copy (protectable expression):** icon artwork, the exact color
  palette, proprietary fonts (already a hard boundary), specific copy/help text,
  bundled data (enzyme/feature data — we self-built and verified), and the
  distinctive **overall look ("trade dress")** if reproduced wholesale. Trade dress
  is the real risk — do not recreate SnapGene's cohesive visual impression.
- **Our position is strong:** we render via OVE (MIT-licensed). Structural
  similarity comes from a *licensed open editor* following shared functional
  conventions, not from copying SnapGene.

## Mirror — familiarity (functional, safe)

| Element | Status |
|---|---|
| Menu bar File/Edit/View/Tools/Help | ✅ OVE |
| Toolbar of common actions | ✅ OVE (reskinned to our theme) |
| Circular / Linear / Sequence map tabs | ✅ OVE |
| Bottom status bar (position / selection / Tm) | ✅ OVE |
| **Right-side dockable panel: Analysis / Enzymes / Features / Primers / History** | 🟡 Analysis + Enzymes + Features shipped in our chrome, OUTSIDE OVE; Primers/History pending |
| Library / collection browser | ✅ SnapGene-familiar collection grid/list, in our visual system |

## Differentiate — expression (our brand, IP-safe + goes beyond SnapGene)

- **Own icon set** — Blueprint / Lucide / Phosphor (MIT); never trace SnapGene icons.
- **Own design system** — indigo accent, modern airy cards, soft shadows (shipped);
  deliberately distinct from SnapGene's denser, flatter look.
- **Own DNA/feature palette** — keep OVE's semantic colors; do not copy SnapGene's hues.
- **AI-native + verification-first surfaces** (North Star) — an AI-assist affordance
  and sequencing-verification-as-map-overlay are first-class. SnapGene has neither;
  this is where we go *beyond*, not alongside.
- **Unified, exportable Analysis panel** — one rich surface (shipped: stats,
  composition, GC skew, ORF protein table, restriction sites, selection primer
  inspector, copy-report). SnapGene scatters these across dialogs.
- **Own copy/naming**, fully bilingual.

## Phased plan

1. **Right-side dockable panel scaffold** — a collapsible rail in `.ibf-editor`,
   outside OVE, with tabs; talks to OVE only via the Redux store/adapter. **Shipped.**
2. **Enzymes tab** — move the just-built restriction analysis here (the most iconic
   SnapGene panel); later, click an enzyme to highlight its sites on the map. **List shipped; map highlight pending.**
3. **Features tab** (annotation list). **Shipped.**
4. **Primers tab** + **History tab** in the same dock.
5. **Verification overlay / track** surfaces (North Star differentiator): retire standalone `/verify` as the main workflow and show read tracks, coverage, variants, and verdicts on the editor map/sequence view.
6. **AI-assist** surfaces only after deterministic engines can verify any biological suggestion.
7. **Library/home** polished toward a familiar collection view. **Grid/list shipped; density and real feature thumbnails pending.**

**Hard constraint:** never rewrite OVE. The side rail lives in our chrome and
communicates with OVE through the store/adapter only.
