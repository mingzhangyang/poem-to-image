import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createStructuredPoemLayout } from '../../src/poemContent';
import { DEFAULT_POEM_STYLE } from '../../src/poemStyle';
import { createTextLayout, type TextLayoutInput, type TextLayoutMeasurer, type VerticalTextLayoutItem } from '../../src/textLayout';
import { classifyVerticalPunctuation, splitVerticalColumnsByLength } from '../../src/verticalPunctuation';

function fakeMeasurer(charWidth = 10): TextLayoutMeasurer {
  return {
    measureText: (text: string) => {
      const width = charWidth * Array.from(text || ' ').length;
      return {
        width,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        actualBoundingBoxAscent: 8,
        actualBoundingBoxDescent: 2,
      };
    },
  };
}

/** Column texts, right to left, reconstructed from painted items. */
function columnTexts(items: ReturnType<typeof createTextLayout>['items']) {
  const byX = new Map<number, string>();
  for (const item of items as VerticalTextLayoutItem[]) byX.set(item.x, (byX.get(item.x) ?? '') + item.text);
  return [...byX.entries()].sort((a, b) => b[0] - a[0]).map(([, text]) => text);
}

const PROSE = '崇祯五年十二月，余住西湖。大雪三日，湖中人鸟声俱绝。是日更定矣，余拏一小舟，拥毳衣炉火，独往湖心亭看雪。雾凇沆砀，天与云与山与水，上下一白。';
// fontSize 30 × lineHeight 1.5 = 45px per character; letterSpacing 0.
const base = { writingMode: 'vertical-rl' as const, fontSize: 30, lineHeight: 1.5, letterSpacing: 0, columnGap: 12 };

test('max-length split fills each column and keeps the remainder', () => {
  assert.deepEqual(splitVerticalColumnsByLength('湖心亭看雪崇祯五年十二月', 5), ['湖心亭看雪', '崇祯五年十', '二月']);
  assert.deepEqual(splitVerticalColumnsByLength('湖心亭', 5), ['湖心亭']);
  assert.deepEqual(splitVerticalColumnsByLength('', 5), ['']);
});

test('max-length split hangs one pause or closing mark instead of starting a column with it', () => {
  assert.deepEqual(splitVerticalColumnsByLength('一二三四，五六七八', 4), ['一二三四，', '五六七八']);
  assert.deepEqual(splitVerticalColumnsByLength('一二三「四五」六', 3), ['一二三', '「四五」', '六']);
});

test('max-length split pushes a character out when hanging would exceed one mark', () => {
  // 」。 is two marks: neither may start the next column, so 三 moves with them.
  assert.deepEqual(splitVerticalColumnsByLength('一二「三」。四五', 4), ['一二', '「三」。', '四五']);
});

test('max-length split never ends a column with opening punctuation', () => {
  assert.deepEqual(splitVerticalColumnsByLength('一二「三四五', 3), ['一二', '「三四', '五']);
});

test('max-length split keeps Latin and number runs and ellipsis pairs whole', () => {
  assert.deepEqual(splitVerticalColumnsByLength('春ABCDEF秋', 3), ['春', 'ABCDEF', '秋']);
  assert.deepEqual(splitVerticalColumnsByLength('一二……三', 3), ['一二', '……三']);
});

test('max-length split honours a custom measure and at least one character per column', () => {
  assert.deepEqual(splitVerticalColumnsByLength('一二三', 0), ['一', '二', '三']);
  const weighted = (text: string) => Array.from(text).reduce((sum, char) => sum + (char === '长' ? 3 : 1), 0);
  assert.deepEqual(splitVerticalColumnsByLength('一长二三四', 4), ['一长二三', '四']);
  assert.deepEqual(splitVerticalColumnsByLength('一长二三四', 4, weighted), ['一长', '二三四']);
});

test('wrapHeight sets the characters per column and obeys punctuation rules', () => {
  const layout = createTextLayout({ ...base, text: PROSE, wrapHeight: 45 * 10 }, fakeMeasurer());
  const columns = columnTexts(layout.items);
  assert.equal(columns.join(''), PROSE);
  for (const column of columns) {
    const characters = Array.from(column);
    const overflow = characters.length - 10;
    assert.ok(overflow <= 0 || (overflow === 1 && classifyVerticalPunctuation(characters.at(-1)!) !== 'other'), column);
    assert.ok(!['pause', 'closing'].includes(classifyVerticalPunctuation(characters[0])), column);
    assert.notEqual(classifyVerticalPunctuation(characters.at(-1)!), 'opening', column);
  }
  assert.ok(layout.height <= 45 * 11);

  const taller = columnTexts(createTextLayout({ ...base, text: PROSE, wrapHeight: 45 * 20 }, fakeMeasurer()).items);
  assert.ok(taller.length < columns.length, 'a taller box holds more characters per column');
  assert.ok(Math.max(...taller.map((c) => Array.from(c).length)) > 10);
});

test('wrapHeight keeps paragraphs, folds long ones and ignores wrapWidth', () => {
  const text = '湖心亭看雪\n\n崇祯五年十二月，余住西湖。';
  const columns = columnTexts(createTextLayout({ ...base, text, wrapHeight: 45 * 6, wrapWidth: 40 }, fakeMeasurer()).items);
  assert.deepEqual(columns, ['湖心亭看雪', ' ', '崇祯五年十二', '月，余住西湖。']);
  // The blank paragraph remains a blank column between the two.
  const layout = createTextLayout({ ...base, text, wrapHeight: 45 * 6 }, fakeMeasurer());
  assert.equal(layout.width, 4 * 30 + 3 * 12);
});

test('wrapHeight respects letter spacing, explicit character gap and sideways runs', () => {
  const spaced = columnTexts(createTextLayout({ ...base, letterSpacing: 5, text: '一二三四五六七八九十', wrapHeight: 45 * 5 }, fakeMeasurer()).items);
  // Five characters need 5 × 45 + 4 × 5 px, which no longer fits.
  assert.deepEqual(spaced.map((c) => Array.from(c).length), [4, 4, 2]);
  const tight = columnTexts(createTextLayout({ ...base, verticalCharacterGap: 0, text: '一二三四五六七八九十', wrapHeight: 30 * 5 }, fakeMeasurer()).items);
  assert.deepEqual(tight.map((c) => Array.from(c).length), [5, 5]);
  const latin = columnTexts(createTextLayout({ ...base, text: '春ABCDEFGHIJ秋', wrapHeight: 45 * 2 }, fakeMeasurer(10)).items);
  assert.deepEqual(latin, ['春', 'ABCDEFGHIJ', '秋']);
});

test('wrapHeight folds first, then column groups and blocks arrange the columns', () => {
  const folded = createTextLayout({ ...base, text: PROSE, wrapHeight: 45 * 8 }, fakeMeasurer());
  const grouped = createTextLayout({ ...base, text: PROSE, wrapHeight: 45 * 8, columns: 2 }, fakeMeasurer());
  assert.deepEqual(columnTexts(grouped.items).join(''), PROSE);
  assert.deepEqual(columnTexts(grouped.items), columnTexts(folded.items));

  const blocks = createTextLayout({ ...base, text: PROSE, wrapHeight: 45 * 8, verticalBlocks: 2, verticalBlockGap: 20 }, fakeMeasurer());
  const items = blocks.items as VerticalTextLayoutItem[];
  assert.ok(blocks.height > 45 * 8 * 2, 'two blocks stack vertically');
  assert.equal(items.map((item) => item.text).join(''), PROSE);
  // Blocks share columns' x positions; each column in each block still fits.
  const perColumn = new Map<string, number>();
  for (const item of items) {
    const key = `${item.x}:${item.y > blocks.height / 2 ? 1 : 0}`;
    perColumn.set(key, (perColumn.get(key) ?? 0) + 1);
  }
  for (const count of perColumn.values()) assert.ok(count <= 9);
});

test('legacy wrapWidth-only vertical layout is unchanged', () => {
  const golden = JSON.parse(readFileSync(new URL('./fixtures/vertical-legacy-wrap-width.json', import.meta.url), 'utf8')) as Array<{
    name: string; width: number; height: number; items: Array<[string, number, number]>;
  }>;
  const base2 = { writingMode: 'vertical-rl' as const, fontSize: 30, lineHeight: 1.5, letterSpacing: 2, columnGap: 12 };
  const inputs: Record<string, TextLayoutInput> = {
    'wrapWidth prose': { ...base2, text: PROSE, wrapWidth: 300 },
    'wrapWidth narrow': { ...base2, text: PROSE, wrapWidth: 90 },
    'wrapWidth manual lines': { ...base2, text: '床前明月光，\n疑是地上霜。\n\n举头望明月，\n低头思故乡。', wrapWidth: 60 },
    'wrapWidth columns 2': { ...base2, text: PROSE, wrapWidth: 400, columns: 2 },
    'wrapWidth blocks 2': { ...base2, text: PROSE, wrapWidth: 200, verticalBlocks: 2, verticalBlockGap: 20 },
    'wrapWidth explicit gap': { ...base2, text: 'ABC 2024年，「湖心亭」看雪……', wrapWidth: 120, verticalCharacterGap: -10 },
    'no wrap': { ...base2, text: PROSE },
  };
  assert.equal(golden.length, Object.keys(inputs).length);
  for (const expected of golden) {
    const layout = createTextLayout(inputs[expected.name], fakeMeasurer());
    assert.deepEqual({
      name: expected.name, width: layout.width, height: layout.height,
      items: layout.items.map((item) => [item.text, item.x, item.y]),
    }, expected, expected.name);
  }
});

test('structured poem folds title, author and source by the same height limit', () => {
  const poem = { title: '湖心亭看雪湖心亭看雪', author: '明代张岱陶庵老人', body: PROSE, sourceNote: '陶庵梦忆卷三' };
  const params = {
    poem, poemStyle: DEFAULT_POEM_STYLE, placeholder: '', writingMode: 'vertical-rl' as const,
    fontFamily: 'serif', fontSize: 30, columns: 1, columnGap: 12,
    measurerFactory: () => fakeMeasurer(),
  };
  const auto = createStructuredPoemLayout(params);
  const limited = createStructuredPoemLayout({ ...params, wrapHeight: 200, wrapWidth: 50 });
  for (const section of limited.sections) {
    const columns = columnTexts(section.layout.items);
    assert.equal(columns.join(''), section.layout.items.map((item) => item.text).join(''));
    const original = auto.sections.find((candidate) => candidate.key === section.key)!;
    assert.ok(section.layout.height <= Math.max(original.layout.height, 200 + section.fontSize * 2), section.key);
    if (original.layout.height > 260) assert.ok(columns.length > 1, `${section.key} folds`);
  }
  // Horizontal layouts ignore the vertical limit.
  const horizontal = { ...params, writingMode: 'horizontal-tb' as const, wrapWidth: 600 };
  assert.deepEqual(createStructuredPoemLayout({ ...horizontal, wrapHeight: 100 }), createStructuredPoemLayout(horizontal));
});
