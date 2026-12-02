# Vertical poem blocks

The body in vertical-rl mode may be divided into 1–4 **stacked** blocks.
Within each block, explicit lines run top to bottom and right to left; the
next block begins below the previous one, sharing its right edge. Distribute
contiguous lines as evenly as possible, without reordering or duplicating
characters or creating empty blocks. The existing punctuation-aware splitter
provides boundaries for a single unbroken line. Existing explicit newlines
are retained. A requested count can exceed the number of legal groups; in
that case only nonempty groups are rendered.

## Controls

Controls are now in Typography → Body, not Global. Character spacing
(up/down) and line spacing (left/right) are independent. Custom text has its
own spacing in Elements. Old stored values remain fallbacks; editing an
explicit spacing does not change the other writing mode or section gaps.
Horizontal section overrides leave legacy line-height and letter-spacing
metrics intact for vertical cells and sideways runs. Custom text lineHeight
and letterSpacing are horizontal-only; vertical text retains the card's
legacy defaults unless an explicit vertical gap is set. Single-block layouts
with an explicit vertical character gap include actual painted ink extents
in their reported height, including negative gaps.

- Vertical blocks: 1–4, default 1.
- Block gap: 0–200 canvas pixels, default 32; independent of the vertical line
  gap. The gap is measured between logical/painted block bounds so a compact
  vertical pitch cannot cause adjacent blocks to overlap.
- Vertical line gap: the existing column gap controls horizontal distance
  between neighboring vertical lines.
- Single-line splits: the legacy column count remains available for unbroken
  text; explicit line breaks take precedence. If the text box is resized,
  its width determines single-line splits as before.
- Horizontal columns and horizontal layout are unchanged.

The optional bodyVerticalBlocks and bodyVerticalBlockGap fields live in
PoemLayerStyle. Old documents and templates default to one block and keep
their exact existing text geometry; no storage schema migration is required.
The shared structured layout powers SVG editor preview and Canvas export.
Title, author, source note and free text remain single-block elements.
Built-in gallery sample thumbnails remain illustrative rather than full
editor renders. Existing canvas fitting and explicit text-box width behavior
for multi-line content are not changed.

## Verification

Unit tests cover geometry, legacy compatibility, horizontal isolation,
punctuation boundaries, compact ink bounds, persistence and the Canvas draw
trace. A browser regression exercises the controls, body reflow and reload.
