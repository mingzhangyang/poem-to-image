# Template gallery navigation

The gallery's broad navigation categories are configured in `src/templates/gallery.ts`, with curated illustrated subjects (Chinese Landscapes, Flowers & Birds, Manuscripts & Art) presented before minimal paper materials. Categories are separate from the existing `seriesKey`: the original series remains searchable without being overlaid on the background image. Each gallery card frames its thumbnail with a fine `--app-line` border (so light papers stay legible on the cream surface), displays a single-line localized title below the artwork, and retains its accessible name, `title` attribute, and selected-state indicator. Template IDs, definitions and saved drafts do not change when a template is recategorized.

Postcards are one navigation category (three SVG and four premium WebP designs). Their original series metadata remains distinct for search.

When adding a featured template:

1. Register it as usual in the template definitions and curated gallery list.
2. Add its ID to one category in `TEMPLATE_GALLERY_CATEGORIES`. Add a category only when the existing subjects are not a good fit; give the new category a translated label in every locale.
3. Run `tests/frontend/template-gallery-navigation.test.ts` to check that every featured ID is present exactly once.

Unclassified templates are still shown under “Other” at runtime, so an incomplete category update does not hide content. The test catches the missing assignment before release. Empty categories are omitted and all displayed counts are derived from the current catalog and search.

Search uses the current language's template name, description, original series and broad category; custom templates are searchable by name. Filtering never changes the underlying template or the user's saved custom templates.
