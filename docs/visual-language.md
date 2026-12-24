# InkPoem visual language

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
- On coarse pointers every text field, select and textarea (Clerk's sign-in
  fields included) renders at 16px, so Mobile Safari does not zoom the page
  on focus; desktop keeps the compact `text-sm` size. Do not fix focus zoom
  with `maximum-scale` or `user-scalable=no`, which block pinch zoom. The
  viewport uses `interactive-widget=resizes-content` so the mobile drawer
  shrinks above the on-screen keyboard instead of being covered by it.
- Give text fields the keyboard hints that fit them: `inputMode` for numbers,
  `enterKeyHint` (`done`, `search`), and `autoComplete="off"` /
  `autoCorrect="off"` / `spellCheck={false}` for names, seal text and keys.
  Fields that commit on blur also commit on Enter, leaving IME composition
  keystrokes alone (`handleTemplateNameKey`).
- Focus uses a visible 2px outline, including in forced-colors mode; disabled
  controls have muted appearance, no hover treatment, and retain their native
  disabled semantics. State transitions use 160ms and honor reduced motion.
- The UI font stack and existing display-heading serif stack are tokenized; no
  new font resources or artwork font changes are introduced.
- Layout sizing, responsive display, padding and labels remain local to the
  component. Prefer existing 44px touch targets for major actions. Never
  replace native inputs or add new hard-coded colors for ordinary controls.

## Surface language (V3)

`src/styles/surfaces.css` defines the material hierarchy. Prefer opaque paper
surfaces and thin borders to colored gradients, glass blur and deep shadows.

| Surface | Treatment |
| --- | --- |
| Editor stage | Neutral `--app-stage` background |
| Panel / card | Paper surface, 12px radius, fine border; minimal or no shadow |
| Inset group | Quiet inset paper, 12px radius, no elevation |
| Toolbar / dock | Opaque paper, low floating shadow; pill toolbar / 16px dock |
| Desktop rail | Flat paper column, 10px navigation items |
| Navigation selection | Solid brand fill, no shadow, inset focus outline |
| Dialog / drawer | Opaque paper, 20px radius, soft neutral elevation |
| Fullscreen dialog | Opaque paper, no radius or shadow |
| Modal backdrop | One neutral 38% scrim, no blur |
| Tooltip | Ink background, paper text, 6px radius |

Keep all responsive sizing, overflow, sticky headers, focus management,
safe-area padding and document gestures in their existing components. Do not
add glass effects or new decorative gradients to chrome. Exceptions such as
the gallery's horizontal scroll-edge fade are functional, not surface paint.
The stage background belongs to the editor UI; canvas contents, transparency
grid, artwork thumbnails, selection/drag overlays and export geometry are
unchanged. Status/danger colors and seal-specific artwork controls remain
distinct.

### Editor work actions

Desktop places New, cloud Save and Export & Share together in one quiet paper
surface centered over the available canvas, separate from undo/redo and zoom.
The save control reserves space for every localized state, so saving, saved and
retry do not move adjacent actions. Saved means an acknowledged, unchanged
cloud revision; local draft protection must never be presented as cloud success.
The surface has a fine border, a small radius and minimal elevation. Save uses
text emphasis rather than a filled block. At narrower **stage** widths, compact
the secondary actions and zoom control without wrapping into a second row;
icon-only actions retain their full accessible names and titles.

On mobile, keep the canvas free of a persistent work-action surface. Tapping
Content in the five-item dock opens the full-screen poem editor directly rather
than an intermediate drawer. Tapping Works opens the Works drawer, which places
Export & Share first — with Save Image as the primary action and Copy/Share as
framed secondary actions — above a clearly labeled Cloud work section containing
cloud save (with a cloud icon and secondary emphasis), New, and My Works.
The mobile toolbar beside undo/redo has one unfilled output icon: Share Image
where the browser can share image files (the share sheet can also save), else
Save Image. It shows a spinner while the image is being prepared.
The desktop and mobile presentations share one cloud controller, including
in-flight operations, retry and confirmation state, even while the drawer is
closed or the viewport changes. On short landscape screens, fit the artwork
above the existing dock and its safe area. Preserve dialog focus, live status,
and all existing draft, library, sharing and export behavior.

`tests/e2e/visual-work-actions.spec.ts` captures English and Simplified Chinese
review images and checks stage-width layouts, all interface languages, the
mobile drawer and focus. CI uploads these as `visual-*.png` artifacts for human
comparison with the previously approved run; they are not pixel baselines.

## Standalone page language (V4)

Gallery, Library (collection and detail), Account, About, Privacy, Terms and the
public artwork viewer share `PageHeader` and `src/styles/pages.css`. Use the
existing Logo and one paper header, with the same type scale, text colors,
content spacing, links and 44px header actions. Narrow reading/account
pages use 42rem; artwork viewer uses 64rem; collections use 72rem. Keep
the appropriate width, not an identical layout for every route. Header
actions wrap rather than overflowing on narrow screens. Existing sticky
versus non-sticky behavior and public document links versus private router
links are preserved. Page chrome must not import editor, draft or auth code.

Gallery and Library cards share the 12px paper material and quiet hover
treatment; thumbnails keep their original aspect and object-contain behavior.
Artwork image pixels, share URL and report/delete controls, metadata, privacy
text, pagination, auth and collection scroll restoration are unchanged.

### Regression checks

`tests/e2e/visual-pages.spec.ts` exercises the six standalone routes with
deterministic English fixtures on the existing Chromium desktop and mobile
projects, including the empty and populated library and artwork detail. It checks the shared header, Logo, title typography, geometry,
palette, no horizontal overflow and artwork containment. Existing V1–V3
computed-style and interaction tests remain in the normal browser-smoke gate.

The spec also captures named viewport screenshots, uploaded as
`visual-pages-<shard>` CI artifacts. Use them for human comparison with the
last approved run. These are review images, not automatically approved pixel
baselines. Do not add screenshot assertions against unreviewed images;
establish platform-specific goldens only after reviewing the first successful
CI captures. Manual Safari/Firefox/iOS visual checks are still required.

## Acceptance and follow-up

- Browser smoke verifies both desktop and mobile computed styles, scrolling in
  the background library, the poem editor/textarea, and forced-colors fallback.
- Manually review desktop Chromium/Firefox/Safari, iOS Safari and Android Chrome,
  including long dialogs, nested and horizontal scroll areas, keyboard focus,
  high contrast, and scrollbar dragging.
- V2: browser smoke verifies shared input/button geometry, focus visibility,
  native range keyboard changes, and selected/forced-colors states.
- V3: browser smoke verifies opaque toolbar/dock, mobile and desktop control
  surfaces, shared dialogs and preserved navigation/scroll behavior.
- V4: shared page chrome, cross-route computed-style/geometry checks and
  CI screenshot review artifacts. Reviewed pixel-diff baselines are follow-up.
- Avoid adding new independent UI color palettes or touching artwork rendering to
  implement chrome changes.

### Localized standalone page acceptance

The About and Account document titles follow the selected interface language.
Privacy and Terms use separate lazy public routes with complete route-local
copy in all eight interface languages and an accessible language selector.
Reuse the narrow page shell, localized metadata, support link and navigation.
The proposed update date and owner-approved effective date are distinct;
until approval the revision is visibly marked as a draft. Keep translated
sections, contact information and raw HTML metadata aligned. Review desktop
and mobile screenshot artifacts, not unapproved golden images.

Account and Library share `PageSignInAction`: the same primary paint, 44px
minimum height and 14px text. On narrow screens the sign-in banner can wrap.
Do not show a loaded-count label for an empty collection; use the existing
empty state instead. Keep nonzero loaded counts because a paginated
collection is not necessarily complete.

The visual pages specs assert the interface document language and the policy
body language independently, including the English fallback, and capture
Simplified Chinese review screenshots in the desktop and mobile CI projects.
A dev-only signed-out fixture renders the actual Account and Library sign-in
triggers without Clerk and checks their typography, height and containment at
both the project viewport and 320px. The fixture does not authenticate or open
Clerk; manually verify the real sign-in modal on a Clerk-configured deployment.
