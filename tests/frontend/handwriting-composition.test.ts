import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { before } from 'node:test';
import { composeHandwrittenText, loadHandwritingGlyphs } from '../../src/handwriting';
import { inkTone } from '../../src/handwritingComposition';
import { HANDWRITING_FONT, HANDWRITING_STYLES, handwritingFont, isComposableText } from '../../src/handwritingFont';
import { createStructuredPoemLayout } from '../../src/poemContent';
import { DEFAULT_POEM_STYLE, isSamePoemLayerStyle, normalizePoemLayerStyle } from '../../src/poemStyle';
import type { ComposeTextInput, TextLayoutResult } from '../../src/textLayout';

const POEM = '床前明月光，\n疑是地上霜。\n举头望明月，\n低头思故乡。';
const LONG = '春江潮水连海平，海上明月共潮生。';

before(async () => {
  const data = new URL('../../node_modules/hanzi/public/data/', import.meta.url);
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => new Response(await readFile(new URL(url.split('/').at(-1)!, data)))) as typeof fetch;
  await loadHandwritingGlyphs(POEM + LONG);
  globalThis.fetch = original;
});

const compose = (overrides: Partial<ComposeTextInput> = {}) =>
  composeHandwrittenText({ text: POEM, fontFamily: HANDWRITING_FONT, fontSize: 40, fontWeight: 400, seedKey: 'body', ...overrides });
/** Characters column by column: a new column starts wherever the writing goes back up. */
const columns = (layout: TextLayoutResult) => {
  const result: string[] = [];
  let previousY = Infinity;
  for (const item of layout.items) {
    if (item.kind !== 'vertical-segment') throw new Error('horizontal item');
    if (item.y < previousY) result.push('');
    result[result.length - 1] += item.renderText;
    previousY = item.y;
  }
  return result;
};

test('only Chinese text is composed; punctuation does not count', () => {
  for (const text of ['明月几时有', '「明月」几时有？\n把酒问青天……', '〇一二']) assert.equal(isComposableText(text), true, text);
  for (const text of ['', ' ，。', 'Moon 明月', '2026年', 'ひかり', '달빛']) assert.equal(isComposableText(text), false, text);
  assert.equal(compose({ text: '写 A 字' }), null);
});

test('each line of the poem is a column, without punctuation but still read aloud with it', () => {
  const layout = compose()!;
  assert.deepEqual(columns(layout), ['床前明月光', '疑是地上霜', '举头望明月', '低头思故乡']);
  assert.equal(layout.items.map((item) => item.text).join(''), POEM.replaceAll('\n', ''));
  for (const item of layout.items) assert.ok(item.x > 0 && item.x < layout.width && item.y > 0 && item.y < layout.height);
  // Sizes differ: this is not the even grid.
  assert.ok(new Set(layout.items.map((item) => Math.round((item as { height: number }).height))).size > 5);
});

test('font size scales the same writing instead of writing it again', () => {
  const small = compose()!, large = compose({ fontSize: 80, maxHeight: 4000 })!;
  assert.equal(large.composition![0].piece, small.composition![0].piece);
  assert.ok(Math.abs(large.width - small.width * 2) < 1e-6);
  assert.ok(Math.abs(large.height - small.height * 2) < 1e-6);
  assert.notEqual(compose({ fontWeight: 700 })!.composition![0].piece, small.composition![0].piece);
});

test('a height that changes no column gives back the same layout', () => {
  const layout = compose({ maxHeight: 400 })!;
  assert.equal(compose({ maxHeight: 420 }), layout);
  assert.notEqual(compose({ maxHeight: 420, verticalBlocks: 2 }), layout);
  assert.ok(columns(compose({ maxHeight: 120 })!).length > 4);
});

test('each 书风 writes its own piece, and coming back to one gives back its piece', () => {
  const pieces = HANDWRITING_STYLES.map((style) => compose({ fontFamily: handwritingFont(style) })!);
  assert.equal(new Set(pieces.map((layout) => layout.composition![0].piece)).size, HANDWRITING_STYLES.length);
  for (const layout of pieces) assert.deepEqual(columns(layout), ['床前明月光', '疑是地上霜', '举头望明月', '低头思故乡']);
  assert.equal(compose()!.composition![0].piece, pieces[0].composition![0].piece);
});

test('long lines fold at a phrase, and blocks stack at the right edge', () => {
  assert.deepEqual(columns(compose({ text: LONG })!), ['春江潮水连海平海上明月共潮生']);
  const folded = compose({ text: LONG, maxHeight: 420 })!;
  assert.deepEqual(columns(folded), ['春江潮水连海平', '海上明月共潮生']);
  assert.ok(folded.height <= 430, `${folded.height}`);
  // An unbroken line follows the column setting of the even layout.
  assert.deepEqual(columns(compose({ text: LONG, columns: 2 })!), ['春江潮水连海平', '海上明月共潮生']);

  const blocks = compose({ verticalBlocks: 2, verticalBlockGap: 30 })!;
  const [first, second] = blocks.composition!;
  assert.equal(blocks.composition!.length, 2);
  assert.ok(Math.abs(second.y - (first.piece.h * first.scale + 30)) < 1e-6);
  for (const { x, piece, scale } of [first, second]) assert.ok(Math.abs(x + piece.w * scale - blocks.width) < 1e-6);
});

test('a blank line between stanzas leaves a little air, a line of punctuation does not', () => {
  const width = (text: string) => compose({ text })!.width;
  const plain = width('床前明月光\n疑是地上霜');
  assert.ok(width('床前明月光\n\n疑是地上霜') > plain + 10);
  assert.ok(Math.abs(width('床前明月光\n……\n疑是地上霜') - plain) < 10);
});

test('the poem uses it only for a vertical handwritten body that asks for it', () => {
  const measurerFactory = (_family: string, size: number) => ({
    measureText: (value: string) => ({
      width: Array.from(value).length * size, actualBoundingBoxLeft: 0, actualBoundingBoxRight: Array.from(value).length * size,
      actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.2,
    }),
  });
  const layout = (overrides = {}, style = {}) => createStructuredPoemLayout({
    poem: { title: '静夜思', author: '李白', body: POEM, sourceNote: '' },
    poemStyle: { ...DEFAULT_POEM_STYLE, bodyCalligraphyLayout: true, ...style },
    placeholder: ' ', writingMode: 'vertical-rl', fontFamily: HANDWRITING_FONT, fontSize: 40, columns: 1, columnGap: 20,
    measurerFactory, composeBody: composeHandwrittenText, ...overrides,
  });
  const composed = (result: ReturnType<typeof layout>) => result.sections.filter((section) => section.layout.composition).map((section) => section.key);
  assert.deepEqual(composed(layout()), ['body']);
  assert.deepEqual(composed(layout({ fontFamily: 'serif' }, { bodyFontFamily: HANDWRITING_FONT })), ['body']);
  assert.deepEqual(composed(layout({}, { bodyCalligraphyLayout: false })), []);
  assert.deepEqual(composed(layout({}, { bodyFontFamily: 'serif' })), []);
  assert.deepEqual(composed(layout({ writingMode: 'horizontal-tb' })), []);
  assert.deepEqual(layout({ composeBody: undefined }), layout({}, { bodyCalligraphyLayout: false }));
  // The body starts at the top of the box, level with the title's ink.
  const body = layout().sections.find((section) => section.key === 'body')!;
  assert.ok(body.y >= 0 && body.y < 40);
});

test('old documents keep the even layout, and the setting is compared and cleaned up', () => {
  assert.equal(normalizePoemLayerStyle({}).bodyCalligraphyLayout, false);
  assert.equal(normalizePoemLayerStyle({ bodyCalligraphyLayout: 'yes' as unknown as boolean }).bodyCalligraphyLayout, false);
  const { bodyCalligraphyLayout: _omitted, ...legacy } = DEFAULT_POEM_STYLE;
  assert.equal(isSamePoemLayerStyle(legacy, DEFAULT_POEM_STYLE), true);
  assert.equal(isSamePoemLayerStyle({ ...DEFAULT_POEM_STYLE, bodyCalligraphyLayout: true }, DEFAULT_POEM_STYLE), false);
});

test('a drying brush moves dark text lighter and light text darker, never far', () => {
  const dark = inkTone('#243d42') as (ink: number) => string, light = inkTone('#f3e6c0') as (ink: number) => string;
  assert.equal(dark(1), 'rgb(36,61,66)');
  assert.equal(dark(0), 'rgb(71,92,96)');
  assert.equal(light(0), 'rgb(204,193,161)');
  assert.equal(inkTone('rebeccapurple'), 'rebeccapurple');
});
