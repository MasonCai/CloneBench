# CloneBench visual system

CloneBench uses a titanium-silver scientific workspace with restrained indigo
interaction. Sequence features, bases, variants, coverage, and verdicts retain
their own semantic colors instead of inheriting brand color.

## Research basis

The palette follows three recurring patterns in current official product
screenshots:

- [SnapGene](https://www.snapgene.com/guides/introduction-to-snapgene) gives
  most of the window to white map/sequence space. Blue marks the current file
  or view, while annotations carry the vivid color.
- [Benchling](https://help.benchling.com/hc/en-us/articles/39110680274189-DNA-and-RNA-sequence-overview)
  confines its saturated brand blue to a narrow rail and leaves the working
  canvas almost white.
- [Geneious Prime](https://manual.geneious.com/en/latest/GeneiousInterface.html)
  builds hierarchy primarily with cool gray surfaces, pale blue selection,
  borders, and compact functional icons.

CloneBench therefore uses a cool silver canvas, pure-white work surfaces, and a
deep indigo interaction color. It avoids decorative gradients and bright AI-like
purple; biological content remains the most colorful part of the product.

## Color hierarchy

| Role | Light | Dark | Usage |
| --- | --- | --- | --- |
| Canvas | `#f3f4f8` | `#101820` | Page background |
| Surface | `#ffffff` | `#18232d` | Headers, cards, dialogs |
| Raised surface | `#f8f9fc` | `#202c37` | Secondary panels and hover layers |
| Ink | `#20263a` | `#edf3f7` | Primary text |
| Muted | `#6a7085` | `#a7b4bf` | Supporting text |
| Border | `#d9dde8` | `#344451` | Dividers and controls |
| Accent | `#3d5a9a` | `#68c3e4` | Current item, links, focus, icon emphasis |
| CTA fill | `#3d5a9a` | `#14779d` | Primary filled actions |
| Linear topology | `#7182a6` | `#93b2c4` | Subtle map-glyph distinction |

The canonical values live in `src/theme.css` as `--ibf-palette-*` tokens.
Feature pages must consume those tokens instead of redefining their own hex
palette. Existing `--ibf-accent`, `--ibf-surface`, and related names are
compatibility aliases.

## Usage rules

- Canvas and surface colors provide the hierarchy. Do not tint whole pages or
  card grids with the accent.
- Accent color is limited to current navigation, focus, selection, links, and
  the primary action.
- Preserve scientific color semantics. Annotation, base, variant, digest,
  coverage, and verdict colors never inherit the brand palette.
- Circular and linear library glyphs differ primarily by shape; their two blues
  are deliberately close and must not become competing brand colors.
- Filled actions with white text must meet WCAG AA contrast in both themes.
- Dark mode uses neutral navy-charcoal surfaces, with no green, purple, or
  decorative surface gradients.
- Do not add a page-local theme unless it represents a real semantic domain.
