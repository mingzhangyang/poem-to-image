# 手写 mode (personal brush handwriting)

"个性手写 · 楷书" in the font pickers is not a font. In this mode every Chinese
character of the poem is written stroke by stroke with a brush by the
[hanzi](https://github.com/mingzhangyang/hanzi) module, so the same character
looks slightly different wherever it appears. The shapes stay Kaiti; the
variation follows calligraphy rules (a leading main stroke, a tight centre,
horizontals neither equal nor parallel, pressing and lifting).

## Where it applies

- The card font and the title, body and author fonts offer it in their own
  group, above the fonts. Custom text boxes do not list it, but a box that
  inherits the card font is written by hand too.
- The stored value is a font-family string, `HANDWRITING_FONT` in
  `src/handwritingFont.ts`, so drafts, cloud projects and shared links need
  no new fields. Only 章法 (below) has a field of its own.

## How it draws

- Without 章法 the layout is unchanged: it measures with the fallback face (LXGW WenKai), so a
  character cell is the same as in LXGW mode.
- `src/handwriting.ts` paints a layout: each Chinese character with data is
  written into its em box; anything else (punctuation, Latin letters,
  characters missing from the data) is drawn with the fallback face, as
  `fillText` would.
- The preview (`HandwritingLayoutCanvas`) and the export
  (`renderCanvasExport`) call the same `paintHandwrittenLayout`, so they
  match. Each character's seed comes from its section and position, and one
  fixed writer is used, so the preview, exports and shared links show the
  same writing.
- The writer's style (书风) is fixed to `junyi` (俊逸, running-regular
  script). Without it, the writer number would pick `shoujin` (瘦金).
- Long strokes may pass the em box, by up to about a quarter of its side.
  `draw` and the preview canvas both leave a 25% margin. With no character
  spacing and a line height of 1, neighbouring characters can touch.
- `handwriting.ts` and the hanzi module are loaded only when the mode is
  used.

## 章法 (composing the body)

"Compose as calligraphy" in the Typography panel writes the poem body
as one piece instead of an even grid: characters differ in size, weight and
ink, and columns sway and interlock. It is `poemStyle.bodyCalligraphyLayout`,
off by default, so existing drafts, templates and shared links look the same.

- It is offered when writing is vertical and the body is in 手写 mode, and
  takes effect when the body has only Chinese characters and punctuation.
  Otherwise the body keeps the even layout and the panel says why
  (`usesCalligraphyLayout` in `src/poemContent.ts`, `isComposableText` in
  `src/handwritingFont.ts`).
- The card decides the lines, the font size, the text colour and the text
  box. Each line is a column; a line too long for the box is folded, at the
  end of a phrase when one is near; a blank line leaves half a column.
  Columns (for unbroken text), blocks and block gap still apply.
- Character and line spacing come from the composition, so their sliders are
  hidden. Punctuation is not written, but stays in the accessible label.
- Title, author and source keep their ordinary layout and place. hanzi's
  paper, signature and seals are not used.
- `src/handwritingComposition.ts` calls hanzi's `composeColumns` and returns
  a `TextLayoutResult` with a `composition` to paint, so placing, selecting
  and resizing work as for any layout. `createStructuredPoemLayout` receives
  it as `composeBody`, from the preview (`useCalligraphyComposer`) and the
  export alike.
- A piece is written once, at a fixed size, and scaled. It is cached by text,
  weight and seed, and written again only when the height of the box changes
  the columns. In the preview, typing waits for a short pause.
- While the stroke data loads, the preview shows the even layout and does not
  adjust the saved position to that provisional size.

## Stroke data

- The `hanzi` dependency is pinned to a commit in `package.json`.
- `scripts/sync-hanzi-data.mjs` copies its 64 data chunks (about 9.7 MB in
  all) into `public/hanzi-data/`, which is git-ignored. `npm run dev` and
  `npm run build` run it first; it only copies local files, so local dev
  stays offline. The browser fetches only the chunks a
  poem needs; `public/_headers` caches them for a week.
- The data comes from Make Me a Hanzi (via hanzi-writer-data) and is under
  the Arphic Public License: `docs/licenses/HanziStrokeData-ARPHICPL.txt`,
  also served as `/hanzi-data/ARPHICPL.txt`. The hanzi code is MIT.

## Updating

Change the commit in `package.json`, run `npm install`, then `npm run dev` or
`npm run build` to copy the new data.

- Keep the `resolved` URL in `package-lock.json` as `git+https://`; npm may
  rewrite it to `git+ssh://`, which fails without an SSH key.
- Restart a running dev server with `--force` (`npm run dev -- --force`), or
  Vite keeps serving the previously pre-bundled engine.
- A new engine version can change how saved drafts and shared links look in
  手写 mode, because the same seeds write differently. Compare preview and
  export before and after.
