# InkPoem visual language — V1 / V2

InkPoem uses a restrained modern ink aesthetic. The application chrome should
frame the artwork, not compete with it. This is a UI-only foundation; saved
documents, templates, artwork colors, seal rendering and exported images retain
their existing behavior.

## Palette and tokens

| Role | Value |
| --- | --- |
| Primary action / selection | `#0c726b` (ink teal) |
| Primary hover | `#0b5a55` |
| Soft accent | `#e9faf7` |
| Paper / page | `#f7f4ed` |
| Strong surface | `#fffdf8` |
| Text | `#243532` |
| Secondary text | `#626f69` |
| Seal / restrained decorative accent | `#b94336` |
| Scroll thumb | `#688d83` |

The source of truth is `src/styles/tokens.css`, imported once by
`src/index.css`. Existing `--app-accent-*` variables use the same tonal family;
`--app-brand` and `--app-brand-hover` name its primary action colors. Legacy
magenta aliases are migration-only and must not be used for new chrome. Category
icons use one accent family; icon shape and accessible labels distinguish them.
Semantic error, warning and success states remain distinct, and seal-specific
controls and actual artwork colors are not recolored.

Gallery, share viewer and Library use the same paper, text and action tokens.
The existing Logo/favicon artwork is intentionally preserved, not redesigned.
The browser theme-color mirrors the paper token (HTML meta values cannot use CSS
custom properties).

## Slim & Soft scrollbars

`src/styles/scrollbar.css` applies a soft, single-color thumb and transparent
track to all app scroll containers, including native textareas, on fine-pointer
desktop environments. Both axes use the same treatment. Standard
`scrollbar-width: thin` is preferred; the actual width is browser/OS-defined.
Older WebKit/Blink uses a 10px slot with 2px transparent borders (6px visible
thumb) and a darker hover/active thumb. The standard API cannot style thumb
hover separately. The existing sidebar gutter is retained. Touch/coarse pointer
and forced-colors environments retain native scrollbars. Never hide scrollbars,
change overflow, or capture wheel/touch events just to achieve this appearance.

## Control language (V2)

`src/styles/controls.css` is the source of truth for shared control paint,
geometry and interaction states; `tokens.css` holds the values.

- Primary actions use a solid ink-teal fill; secondary actions use a paper
  surface and a readable neutral border. Both use a 10px radius and restrained
  elevation. Icon-only controls remain circular; filter and preset chips remain
  pills, so they read as choices rather than primary actions.
- Use `.app-choice` / `.app-chip` on ordinary pressed-state buttons,
  `.app-segment` for grouped controls and `aria-selected` or `aria-pressed`
  to drive the selected style. Artwork swatches, gallery thumbnail cards and
  seal-specific preview controls retain their own visual identity.
- Use `.app-input`, `.app-select`, `.app-textarea`, `.app-range`,
  `.app-checkbox` for forms; keep native appearance and semantics. Native
  slider track and thumb geometry remains browser-controlled. Warm seal
  sliders preserve their distinct accent.
- Focus uses a visible 2px outline, including in forced-colors mode; disabled
  controls have muted appearance, no hover treatment, and retain their native
  disabled semantics. State transitions use 160ms and honor reduced motion.
- The UI font stack and existing display-heading serif stack are tokenized; no
  new font resources or artwork font changes are introduced.
- Layout sizing, responsive display, padding and labels remain local to the
  component. Prefer existing 44px touch targets for major actions. Never
  replace native inputs or add new hard-coded colors for ordinary controls.

## Acceptance and follow-up

- Browser smoke verifies both desktop and mobile computed styles, scrolling in
  the background library, the poem editor/textarea, and forced-colors fallback.
- Manually review desktop Chromium/Firefox/Safari, iOS Safari and Android Chrome,
  including long dialogs, nested and horizontal scroll areas, keyboard focus,
  high contrast, and scrollbar dragging.
- V2: browser smoke verifies shared input/button geometry, focus visibility,
  native range keyboard changes, and selected/forced-colors states.
- V3: refine panel/elevation/dialog surfaces without layout regressions.
  V4: shared page chrome and visual regression baselines.
- Avoid adding new independent UI color palettes or touching artwork rendering to
  implement chrome changes.
