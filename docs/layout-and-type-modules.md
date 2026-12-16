# Layout, preview interaction and type modules (R7)

The shared text engine, structured poem layout and export geometry remain
the single source of truth. The two-dimensional text-box extension builds
on these module boundaries without introducing a second renderer.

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
position and dimensions, one pointer lifecycle, drag, resize, keyboard movement and
measured export-anchor invalidation. It calls `usePoemPreviewLayout.ts`
for the existing font-aware structured layout and frame-relative bounds.
`TextBoxResizeHandles.tsx` renders the same four edge handles for poem and
custom text. `textBoxGeometry.ts` converts normalized dimensions to layout
pixels for both preview and Canvas and anchors the opposite edge to the
actual reflowed size. Horizontal width wraps text; vertical height wraps
columns at legal boundaries using both logical advance and painted ink extents.
Without an explicit height, vertical poems wrap at the frame height. Automatically
sized vertical poems scale uniformly when the full composition exceeds the frame.
For manually sized boxes the cross-axis constraint reserves space and grows
when indivisible content requires more room. Pointer reflow clamps the
orthogonal center to the actual box bounds, or centers an oversized box on
that axis when fitting is impossible. Double-click resets only the selected dimension; Alt+arrows
adjust width or height. Pointer cancellation restores both dimensions.
`PoemBox.tsx` renders the original box and shared handles, without
adding DOM wrappers. The selection context, existing pointer cancellation
registry, unscaled measurements and R1 scene-settlement contract are unchanged.

## Type domains

`src/types.ts` remains the compatibility entry point. Types under
`src/types/` are grouped into typography/poems, decorations/placement,
background, templates, billing, editor panels, and editor views. Internal
domain modules import each other directly, using type-only imports except
for the existing runtime `CREDIT_COST` export. `PositionedElement` and
`CustomText` now carry optional `boxHeight` alongside `boxWidth`, each a
percentage of the corresponding frame dimension. Absent dimensions retain
automatic sizing (the horizontal poem still defaults to full frame width).
An explicit vertical width now reserves box space instead of forcing column count.

## Verification

Run `npm run verify` and targeted browser regressions:

```sh
npx playwright test tests/e2e/preview-geometry.spec.ts tests/e2e/preview-pinch.spec.ts tests/e2e/vertical-author-placement.spec.ts tests/e2e/vertical-blocks.spec.ts tests/e2e/vertical-punctuation-parity.spec.ts tests/e2e/vertical-punctuation.spec.ts tests/e2e/shared-editor-commands.spec.ts tests/e2e/editor-draft-safety.spec.ts
```

The existing text layout, vertical punctuation/blocks, poem font scopes,
positioning and export-canvas tests retain their original public imports.
Additional tests verify the dispatcher and runtime-export identity.
See [Shared geometry and preview/export parity](shared-geometry-preview-export-parity.md).
