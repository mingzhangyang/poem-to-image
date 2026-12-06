# Layout, preview interaction and type modules (R7)

The shared text engine, structured poem layout and export geometry remain
the single source of truth. This is a module-boundary refactor, not a new
layout algorithm, renderer or serialized format.

## Shared text engine

`src/textLayout.ts` retains its public type/function exports and writing-mode
dispatcher. Implementation modules under `src/textLayout/`:

- `contracts.ts`: layout input, result, item and measurer contracts.
- `measure.ts`: Canvas text measurement, caching, glyph coverage and ink bounds.
- `lineGroups.ts`: shared line splitting and balanced grouping.
- `horizontal.ts`: paragraph wrapping, alignment and column geometry.
- `vertical.ts`: vertical column/block geometry, spacing and ink extents.
- `verticalGlyphs.ts`: mixed-script runs, upright/rotated ink positioning.

Horizontal and vertical layout use the same measurement primitives. Existing
`poemContent.ts`, canvas rendering and DOM rendering continue to import the
same shared entry point. Keep punctuation fallback, negative spacing,
legacy single-block geometry and per-section font weight behavior intact.

## Preview interaction

`components/preview/PoemContent.tsx` composes the frame, border, poem box
and other decorations. `usePoemBoxInteraction.ts` owns the transient
position/width/height, one pointer lifecycle, drag, resize (width for
horizontal, column height for vertical), keyboard movement and measured
export-anchor invalidation. It calls `usePoemPreviewLayout.ts` for the
existing font-aware structured layout and frame-relative wrap width and
height. `PoemBox.tsx` renders the original box and its direction-dependent
`BoxResizeHandle`s, without adding DOM wrappers. The selection context, existing pointer cancellation
registry, unscaled measurements and R1 scene-settlement contract are unchanged.

## Type domains

`src/types.ts` remains the compatibility entry point. Types under
`src/types/` are grouped into typography/poems, decorations/placement,
background, templates, billing, editor panels, and editor views. Internal
domain modules import each other directly, using type-only imports except
for the existing runtime `CREDIT_COST` export. No persisted fields,
unions or interface signatures change.

## Verification

Run `npm run verify` and targeted browser regressions:

```sh
npx playwright test tests/e2e/preview-geometry.spec.ts tests/e2e/preview-pinch.spec.ts tests/e2e/vertical-author-placement.spec.ts tests/e2e/vertical-blocks.spec.ts tests/e2e/vertical-punctuation-parity.spec.ts tests/e2e/vertical-punctuation.spec.ts tests/e2e/shared-editor-commands.spec.ts tests/e2e/editor-draft-safety.spec.ts
```

The existing text layout, vertical punctuation/blocks, poem font scopes,
positioning and export-canvas tests retain their original public imports.
Additional tests verify the dispatcher and runtime-export identity.
See [Shared geometry and preview/export parity](shared-geometry-preview-export-parity.md).
