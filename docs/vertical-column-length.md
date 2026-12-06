# Vertical column length

In vertical (`vertical-rl`) layouts the poem box's **height** sets how many
characters fit in each column. Dragging the box taller makes columns longer
and the box narrower; its width follows the content.

## Layout rule

- Column limit = poem frame height × `boxHeight` / 100, in canvas pixels.
  The poem frame is the same positioning area that `boxWidth` is measured
  against.
- A column's length is the sum of its character advances, using the
  existing rules (font size, line height, letter spacing, vertical
  character gap, sideways Latin/number runs). A column fits when that
  length is at most the limit (plus 0.5 px rounding slack).
- The text is processed paragraph by paragraph (user newlines). A paragraph
  longer than the limit folds into further columns; a shorter one keeps its
  own column, so paragraph breaks stay visible. Blank lines remain blank
  columns.
- Breaks follow the vertical punctuation rules: no pause or closing mark at
  a column start, no opening mark at a column end, Latin/number runs and
  six-dot ellipsis pairs stay whole. A single pause/closing mark that no
  longer fits hangs at the column end. See
  [Vertical Chinese punctuation](vertical-chinese-punctuation.md).
- The height limit folds columns first. The **Columns** grouping and
  `bodyVerticalBlocks` then arrange the folded columns as they arrange
  manual lines.
- Title, author and source note fold by the same limit.

`splitVerticalColumnsByLength` (`src/verticalPunctuation.ts`) implements the
fill-to-limit split next to the existing even split, `splitVerticalColumns`.
`createVerticalTextLayout` takes the limit as `wrapHeight`; when it is set,
`wrapWidth` is ignored.

## Compatibility

- Vertical with `boxHeight`: the height rule above.
- Vertical with only `boxWidth` (drafts and templates saved before this
  change): the legacy rule, where the width decides the number of columns
  and a single paragraph is spread evenly across them. Its output is pinned
  by `tests/frontend/fixtures/vertical-legacy-wrap-width.json`.
- Horizontal layouts ignore `boxHeight`.

## Data

`PositionedElement.boxHeight` (`src/types/decorations.ts`) stores the limit as
a percentage of the poem frame height; `undefined` means no limit. Only the
poem uses it; custom text boxes keep `boxWidth` only.

- Drafts (`src/editorDraft/validation.ts`) and the custom template cache
  (`src/customTemplateCache.ts`) accept it as an optional number and reject
  any other type.
- Cloud projects are validated by the same draft check
  (`parseProjectBundle`), and the Worker stores project bundles and custom
  template JSON byte for byte, so the field survives save and load. Share
  links store rendered images only.
- Export (`src/export/renderCanvasExport.ts`) and preview
  (`usePoemPreviewLayout.ts`) compute the same `wrapHeight` from the frame
  height.
- The AI background prompt describes a vertical box by its column height
  instead of a stored width.
- Changing `boxHeight` invalidates measured export anchors, like `boxWidth`
  (`mergePositionUpdate`).
