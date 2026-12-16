# Template Background Image Sources

These are the active raster backgrounds used by curated templates. Earlier Pexels JPGs and classic-template SVGs were removed after the templates moved to generated or user-provided replacements.

## Active images

The built-in templates use optimized WebP images. Their original PNG files have been removed; saved drafts and custom templates that still reference the old `.png` URLs are rewritten to the WebP files by `migrateLegacyTemplateBackground` in `src/backgroundImageSource.ts`.

`xunyang-autumn-moon.webp` is a user-provided 1672 × 941 landscape artwork.
Its maple leaves, moon, boat and silvergrass are part of the background image;
they are not separate editable layers. The gallery uses a smaller WebP derived
from the same image, and visitors can still add ornaments independently.

`moonlit-toast.webp` (a poet under a pine raising a cup to the moon),
`qingming-rain.webp` (a herd boy on an ox pointing to a blossoming village in
spring rain) and `lake-pavilion-snow.webp` (a snowy lake pavilion and small
boat) are user-provided 1672 × 941 landscape artworks defined in
`src/templates/landscape-scenes.ts`. Like Xunyang, they default to Fill on selection.
Fit preserves the whole scene. Their 480 × 270 gallery thumbnails are shown
uncropped (`src/templates/landscape-artwork-ids.ts`).

1. `mountain-waterfall-generated.webp`
- Used by `mountain-mist-photo`.
- Generated on 2026-05-27 with the built-in image generation workflow.
- Prompt summary: portrait misty mountain valley with an off-center waterfall, muted ink-wash photographic mood, pale negative space for vertical poem text; no buildings, roads, poles, wires, people, signs, or text.

2. `sunrise-sea.webp`
- User-provided replacement for `ocean-dawn-photo`.

3. `neon-city.webp`
- User-provided replacement for `city-night-photo`.

4. `ink-pine-mist-generated.webp`
- Used by `ink-pine-mist-photo`.
- Generated on 2026-05-27 with the built-in image generation workflow.
- Prompt summary: portrait misty pine-covered mountain ridges at dawn, muted ink-wash photographic mood, pale central negative space for vertical poem text; no buildings, roads, poles, wires, people, signs, or text.

5. `parchment-scroll-generated.webp`
- Used by `parchment-scroll`.
- Generated on 2026-05-27 with the built-in image generation workflow.
- Prompt summary: realistic flat aged vellum/parchment poem sheet with irregular deckled edges, warm ivory paper texture, broad clean central writing area; no wooden rods, text, letters, symbols, logos, or watermark.

6. `wax-sealed-letter-generated.webp`
- Used by `wax-sealed-letter`.
- Generated on 2026-05-27 with the built-in image generation workflow.
- Prompt summary: realistic aged handmade-paper family letter with peripheral folded envelope flap and muted red wax seal, broad clean central writing area; no text, monograms, symbols, logos, or watermark.

7. `illuminated-manuscript-generated.webp`
- Used by `illuminated-manuscript`.
- Generated on 2026-05-27 with the built-in image generation workflow.
- Prompt summary: restrained antique vellum manuscript page with fine gold-leaf border and light jewel-tone corner ornaments, broad clean central writing area; no large panels, text, letters, figures, logos, or watermark.

8. `bamboo-scroll-generated.webp`
- Used by `bamboo-scroll`.
- Generated on 2026-05-27 with the built-in image generation workflow.
- Prompt summary: realistic ancient Chinese bamboo slip book with 9-12 wide flat bamboo slips, uneven ends, dark binding cords through small holes, readable central area for vertical poem text; no round bamboo poles, text, calligraphy, symbols, logos, or watermark.


## Illustrated stationery collection (2026-11-04)

Original artwork was generated using the built-in image generation tool for InkPoem. Each full-resolution background is an optimized WebP (1024 × 1536); the gallery uses a separate smaller WebP. All artwork was requested with a quiet area for editable text and without embedded writing, seals, signatures, or watermarks.

### Blue botanical manuscripts (2026-11-06)

Three original illustrations were generated with the built-in image generator, using the supplied blue-and-white botanical artwork and illustrated book pages as visual references. Each design has a clear writing area, an optimized 1024 × 1536 WebP background, and a separate smaller WebP gallery preview.

| Background file | Generation brief |
|---|---|
| `bluebird-manuscript.webp` | Cobalt songbird on a flowering branch, with botanical ornaments around the page. |
| `blue-meadow-manuscript.webp` | Blue cornflowers, daisies and meadow grasses frame a quiet page. |
| `blue-butterfly-manuscript.webp` | Blue butterflies and flowering vines trace the page margins. |

### Other illustrated stationery

| Background file | Generation brief |
|---|---|
| `song-floral.webp` | Warm xuan paper, delicate Song-inspired plum blossoms at the corners, pale ink and gold. |
| `blue-green-landscape.webp` | Traditional blue-green mountains in mineral pigments along the lower margin, fading into mist. |
| `art-nouveau.webp` | Art Nouveau irises and bronze-green flowing botanical ornaments around ivory paper. |
| `midnight-star-chart.webp` | Fine gold stars and celestial arcs around a quiet midnight-blue writing area. |
| `botanical-specimen.webp` | A fine pressed botanical specimen along the edge of warm ivory cotton paper. |
| `indigo-washi.webp` | Indigo leaves and waves along the margins of textured pale washi. |
| `lone-fisherman.webp` | A tiny solitary angler in straw cape and hat on a snowy river, in Chinese ink wash. |
| `milky-way.webp` | A luminous indigo, violet, and silver-blue Milky Way around a dark quiet center. |
| `tower-reaching-stars.webp` | A distant Chinese pavilion and tiny figure reaching toward stars in a misty blue sky. |
| `chrysanthemum-south-mountain.webp` | Golden chrysanthemums and a bamboo fence in front of distant autumn mountains. |
| `great-river-east.webp` | A grand river flowing between misty mountains, rendered in ink and pale mineral colors. |
| `willow-breeze.webp` | Delicate spring-green willow boughs above a misty river, on warm xuan paper. |
| `grassland-breeze.webp` | Rolling sage-green grassland under an open misty sky, painted in ink and light watercolor on xuan paper. |
| `pine-snow.webp` | Snow-laden pine boughs drooping gracefully above a bright, quiet winter landscape. |
| `sunset-afterglow.webp` | Warm golden and rose sunset light over distant mountains and rolling meadow. |
| `moonlit-landscape.webp` | A luminous moon above misty mountains and still water, painted in restrained ink wash. |
| `daffodil-lake.webp` | Golden daffodils by a lake and distant fells, in English romantic watercolor. |
| `autumn-forked-path.webp` | Two paths diverge beneath golden trees on warm textured paper. |
| `dover-beach.webp` | Moonlight, white chalk cliffs and gentle surf in muted coastal watercolor. |
| `tudor-rose.webp` | Tudor roses and antique gold vines frame a quiet vellum page. |
| `feathered-hope.webp` | A songbird, feather and fine botanical details on ivory cotton paper. |
| `midnight-tyger.webp` | A gold engraved tiger and branches surround a quiet midnight-blue center. |
| `gothic-rose-window.webp` | A jewel-toned stained-glass rose window and Gothic tracery around luminous vellum. |
| `greek-laurel.webp` | Ionic columns and laurel framing a quiet Mediterranean shore. |
| `old-library.webp` | Antique books, carved oak shelves and a warm parchment writing area. |
| `olive-branch.webp` | Delicate olive leaves and fruit on warm ivory paper. |
| `lavender-sprigs.webp` | Pressed lavender sprigs arranged along the edge of ivory paper. |
| `ivy-vines.webp` | Fine engraved ivy vines on a pale parchment page. |
| `oak-leaves.webp` | Golden oak leaves and acorns in a naturalist engraving. |
| `scottish-moor.webp` | Heather, mist and rolling Scottish Highland hills. |
| `coastal-lighthouse.webp` | A white lighthouse above a calm Atlantic shoreline. |
| `provence-fields.webp` | Lavender fields and sunlit golden hills in Provence. |
| `new-england-autumn.webp` | Autumn maples, a still lake and a small covered bridge. |
| `cross-at-dawn.webp` | A small cross on a quiet hillside under warm sunrise light. |
| `good-shepherd.webp` | A distant shepherd and sheep beside still water in a green meadow. |
| `dove-and-olive.webp` | A white dove carrying an olive branch over light handmade paper. |
| `bethlehem-star.webp` | A gold star and a distant manger under a quiet dark-blue sky. |
| `vine-and-branches.webp` | Grapevines and restrained gold illumination on warm vellum. |
| `resurrection-morning.webp` | An open garden tomb in the gentle light of dawn. |
| `auspicious-clouds.webp` | Chinese ruyi cloud motifs in jade, blue and fine gold along the edges of warm xuan paper. |
| `pastoral-homestead.webp` | A quiet Chinese village and fields under distant misty mountains. |
| `peach-blossom.webp` | Delicate pink peach blossoms at the margins of warm xuan paper. |
| `plum-blossom.webp` | A graceful plum branch painted in ink and restrained red. |
| `orchid-grace.webp` | Fine orchid leaves and pale flowers on quiet xuan paper. |
| `bamboo-brush.webp` | Slender bamboo stems and leaves painted in ink. |
| `chrysanthemum-brush.webp` | Golden chrysanthemums in a traditional botanical composition. |
| `western-pass.webp` | An ancient frontier gate and departing traveler on a hazy western desert road. |
