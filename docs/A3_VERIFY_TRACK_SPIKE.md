# A3 Spike — retire `/verify`, host sequencing alignment as an editor track

> Feasibility spike for ROADMAP §3 A3 / §4 decision #1 (owner-approved 2026-06-25):
> retire the standalone `/verify` page and surface sequencing verification **inside the
> editor**, reusing the T8/T9 engine + the 16-scenario corpus. Read-only investigation;
> no code changed by this spike.

## Recommendation: **GO** (Option A — feed the T9 result into OVE's `AlignmentView`)

The pure engine is reusable as-is; only the standalone-page UI is retired. The cleanest
in-editor host already exists in the OVE port. No OVE core rewrite is required (adapter +
Redux dispatch only), so the work stays inside the project's hard boundary.

## What we have

| Piece | File | Disposition |
|---|---|---|
| Circular-aware aligner (T8) | `src/features/sequencing/circularAlign.js` | **keep** (pure) |
| Verdict engine (T9) | `src/features/sequencing/verifySequencing.js` | **keep** (pure) |
| File parse + adapters | `src/features/sequencing/parseSequencingFiles.js`, `verifyFromParsedFiles.js` | **keep** (pure) |
| Verdict corpus (16 scenarios) | `tests/corpus/sequencing-verdicts.json` | **keep** (regression) |
| Standalone page UI | `src/pages/Verify/`, `src/features/sequencing/ui/*` | **retire** (page-specific) |
| Route | `src/router/index.tsx` (`/verify`) | **retire** (only importer of the page) |
| `verify.*` lang keys | `src/lang/{en-US,zh-CN}/index.js` | **migrate** verdict/variant keys to editor scope; drop nav-only keys |

## OVE host

- `src/view/AlignmentTool/index.jsx` is a **stub** (placeholder text only) — not a usable host.
- `src/view/AlignmentView/index.jsx` (+ `src/view/redux/alignments.jsx`) is the real,
  full-featured multi-track host: pairwise/MSA tracks, mismatch ranges, selection layers.
  Alignment runs live in Redux as `alignments[alignmentId]`; dispatch via
  `upsertAlignmentRun()` (`src/view/redux/alignments.jsx`).

### Data shape `AlignmentView` expects (per track)
```
{ sequenceData: { name, id, sequence /* ungapped */, circular, ... },
  alignmentData: { name, sequence /* GAPPED, equal length across tracks */, sourceIndex },
  additionalSelectionLayers?, matchHighlightRanges?, mismatches? }
```
Track 0 is the template/reference; mismatches are computed from the gapped strings.

## Integration seam (Option A)

New pure adapter `src/features/sequencing/sequencingToAlignmentTracks.js`:
T9 output (per-read `variants` in **reference coordinates**, `refStart/refEnd`,
`crossesOrigin`, `strand`) → `alignmentTracks[]` (reference track + one **gapped** track
per aligned read; variants → `additionalSelectionLayers`/`mismatches`).

Editor wiring in `src/pages/Editor/`: a "Load sequencing reads" action → parse → verify →
build tracks → `upsertAlignmentRun()` → show `AlignmentView` as a panel/tab. Verdict
(PASS / PASS_WITH_WARNINGS / FAIL) shown as a small banner on top of the track view.

## Key transformations (the hard part — must be golden-tested)

1. **variants → gapped sequence**: T9 returns a variant list, not a gapped pairwise
   string. Reconstruct the gapped read deterministically from reference + refStart/refEnd
   + variants (insertions extend, deletions become `-`).
2. **circular origin-crossing**: reuse T8's "double the reference, fold coordinates back"
   so origin-spanning reads land at correct track coordinates.
3. **track length parity**: all `alignmentData.sequence` strings must be equal length
   (pad with gaps).

## Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Coordinate-mapping errors in the adapter | HIGH | Run all 16 corpus scenarios through the adapter; assert hand-traced gapped coords. |
| Origin-crossing edge cases | MED | T8 already handles; adapter must preserve `refStart/refEnd` semantics. |
| Equal-length track requirement | MED | Explicit gap-padding step with a unit test. |
| Stale `/verify` bookmarks | LOW | Redirect `/verify` → `/library` (or editor) in the router. |

## Effort

~L (≈ adapter 3d + editor wiring 2d + router/lang cleanup 1d + corpus regression 2d +
Chrome manual pass 1d). Independent of A1 (i18n) and the enzyme foundation; can run
alongside A2 (reskin) but both touch the editor shell, so sequence them.

## Suggested next steps

1. Build the pure `sequencingToAlignmentTracks` adapter + golden test over the 16 corpus
   scenarios (engine-level, verifiable without a browser).
2. Then wire the editor action + `upsertAlignmentRun()` dispatch and a verdict banner.
3. Retire the `/verify` page/route, migrate the reusable `verify.*` keys, redirect old URL.
4. Sync ROADMAP/NORTH_STAR/MILESTONE once landed.
