# Poem typography: one base size, four independent layer sizes

InkPoem has two intentionally different font-size controls:

| Location | Label | Stored value | Affects |
| --- | --- | --- | --- |
| Typography panel | Base Font Size (px) | `typography.fontSize` | The shared baseline for the title, body, author and source |
| Typography panel: Title / Body / Author / Source | Relative Font Size (%) | `poemStyle.titleScale / bodyScale / authorScale / sourceScale` | Only the selected poem section |

The relative controls do **not** overwrite the global baseline or each other.
Custom text items and signatures already have their own independent font sizes,
and are not scaled by this poem-specific baseline.

## Effective font sizes

Both the browser preview and exported Canvas call the same
`createStructuredPoemLayout` function. It computes each section in logical
pixels, with no separate DOM/export sizing rules.

- Body = round(base size × `bodyScale`).
- Title = round(base size × 1.18 (horizontal) / 1.12 (vertical) × `titleScale`).
- Author = round(base size × 0.72 (horizontal) / 0.74 (vertical) × `authorScale`).
- Source = round(base size × 0.68 (horizontal) / 0.70 (vertical) × `sourceScale`).
- All section font sizes retain the existing 12 px minimum.

The pre-existing title / author / source multipliers and line gaps are unchanged.
The Typography panel uses a common 70–160% range for all four sections. At 100%,
a layer retains its historical default relationship with the base font size.

## Persistence and compatibility

`bodyScale` is an additive optional-on-disk field. Existing drafts, custom
templates and undo/redo snapshots without it resolve to 100% when mounted or
applied. Old drafts still validate; a present non-finite value is rejected.
Changing only the body size does not rewrite the other three relative values.
Templates, the canonical editor document, export, history and draft persistence
share the same `PoemLayerStyle`.

## Manual regression checklist (local only; no Actions)

1. Change the **Base Font Size** and confirm title, body, author and source all
   grow or shrink while their relative controls stay unchanged.
2. In Typography, change only **Body → Relative Font Size**: title, author and
   source retain their sizes. Check all 70/100/160% endpoints.
3. Repeat for horizontal and vertical Chinese, English and long wrapped text;
   inspect letter spacing, line height, section gaps, and circular clipping.
4. Apply built-in / custom templates, switch interface language, Undo/Redo,
   refresh the editor, and restore a pre-change IndexedDB draft.
5. Compare on-screen layout and PNG/JPEG/WebP exports at 1×/2×/3×. Verify
   independent custom-text and signature sizing.
6. Repeat in the mobile Typography panel and real iPhone Safari.

Recommended local commands: `npm ci`, `npm run typecheck`, `npm run lint`,
`npm run test:unit`, `npm run build`, and `npm run test:e2e`.
None should manually dispatch GitHub Actions.

## Vertical author placement

New artwork uses **Automatic** author placement. Horizontal writing keeps the
author between the title and body. Vertical right-to-left writing with a title
now groups **title → author → body** (right to left), putting the smaller
attribution in the column beside the title, closer to the title than to the
body. Its painted-glyph vertical center aligns with the title's painted-glyph
center, rather than the end of the body. The screenshot reference is
**静夜思 / 唐·李白**. A title-less vertical poem retains its earlier
after-body attribution position.

The editor still lets users choose explicit **Before body** or **After body**
placement. Both explicit choices keep their previous reading order and lower
alignment to the body, as do legacy saved documents with explicit settings.
Source notes continue to obey their own placement control. Very long authors
and short titles shift the entire layout down if needed to maintain center
alignment without clipping.

Browser preview and Canvas export share the same structured layout function.
Local regression: horizontal/vertical, title-less poems, long author / short
title, explicit positions, after-author source notes, mobile preview/export,
and the app's original 2×/3× output scales. Do not manually start CI.
