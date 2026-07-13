# CloneBench visual system

CloneBench uses a quiet laboratory-workbench palette: neutral application
chrome, mineral teal for primary interaction, and semantic colors only where
the biological data or application state needs them.

## Color hierarchy

| Role | Light | Dark | Usage |
| --- | --- | --- | --- |
| Canvas | `#f3f5f3` | `#19211f` | Page background |
| Surface | `#ffffff` | `#242d2b` | Headers, cards, dialogs |
| Raised surface | `#fbfcfb` | `#293330` | Secondary panels and hover layers |
| Ink | `#1e2725` | `#eef3f1` | Primary text |
| Muted | `#68746f` | `#a6b3ae` | Supporting text |
| Border | `#d9e0dc` | `#3a4944` | Dividers and controls |
| Accent | `#245e63` | `#82c7be` | Links, selection, focus, icon emphasis |
| CTA fill | `#245e63` | `#2b7774` | Primary filled actions |
| Linear topology | `#946324` | `#d6a563` | Linear plasmid glyphs only |

The canonical values live in `src/theme.css` as `--ibf-palette-*` tokens.
Feature pages must consume those tokens instead of redefining their own hex
palette. Existing `--ibf-accent`, `--ibf-surface`, and related names are
compatibility aliases.

## Usage rules

- Keep navigation, tool cards, and editor chrome neutral. Accent color is for
  current navigation, focus, selection, and the primary action—not decoration.
- Preserve scientific color semantics. Feature annotations, bases, variants,
  digest fragments, coverage, and verdict states do not inherit topology or
  brand colors.
- Circular library glyphs use the accent; linear glyphs use topology ochre.
- Filled actions with white text must meet WCAG AA contrast in both themes.
- New dark surfaces use graphite/jade neutrals, not blue-gray or lavender.
- Do not add a page-local theme unless it represents a real semantic domain.

## Reference direction

The restraint follows the established scientific-desktop pattern visible in
SnapGene, Benchling, and Geneious: application chrome stays mostly neutral and
the sequence/map content carries the richer color. CloneBench keeps its own
identity through mineral teal, the plasmid topology pair, and the app icon.
