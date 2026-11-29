import assert from 'node:assert/strict';
import test from 'node:test';
import { createTextLayout, type TextLayoutInput } from '../../src/textLayout';
import { createStructuredPoemLayout } from '../../src/poemContent';
import { DEFAULT_POEM_STYLE, isSamePoemLayerStyle, normalizePoemLayerStyle } from '../../src/poemStyle';

const lines = ['甲乙', '丙丁', '戊己', '庚辛', '壬癸', '子丑', '寅卯', '辰巳'];
const measure = (size: number) => ({
  measureText: (value: string) => ({
    width: Array.from(value).length * size,
    actualBoundingBoxLeft: 0,
    actualBoundingBoxRight: Array.from(value).length * size,
    actualBoundingBoxAscent: size * 0.8,
    actualBoundingBoxDescent: size * 0.2,
  }),
});
const base: TextLayoutInput = {
  text: lines.join('\n'), writingMode: 'vertical-rl', fontSize: 20,
  lineHeight: 1.5, letterSpacing: 0, columns: 1, columnGap: 5,
};
const layout = (overrides: Partial<TextLayoutInput> = {}) =>
  createTextLayout({ ...base, ...overrides }, measure(20));

test('one, two and four vertical blocks keep source order and share a right edge', () => {
  const single = layout();
  assert.equal(single.width, 195);
  assert.equal(single.height, 60);
  assert.deepEqual(layout({ verticalBlocks: 1, verticalBlockGap: 120 }), single);
  for (const blocks of [2, 4]) {
    const result = layout({ verticalBlocks: blocks, verticalBlockGap: 32 });
    const perBlock = lines.length / blocks;
    assert.equal(result.width, perBlock * 20 + (perBlock - 1) * 5);
    assert.equal(result.height, blocks * 60 + (blocks - 1) * 32);
    assert.equal(result.items.map(item => item.text).join(''), lines.join(''));
    for (let block = 0; block < blocks; block += 1) {
      const first = result.items[block * perBlock * 2];
      const secondLine = result.items[block * perBlock * 2 + 2];
      assert.equal(first.x, result.width - 10);
      assert.equal(first.y, 15 + block * 92);
      assert.equal(first.x - secondLine.x, 25);
      assert.equal(first.y, secondLine.y);
    }
  }
});

test('block gap only changes vertical placement; line gap only changes horizontal placement', () => {
  const a = layout({ verticalBlocks: 2, verticalBlockGap: 10 });
  const b = layout({ verticalBlocks: 2, verticalBlockGap: 50 });
  assert.deepEqual(a.items.map(i => i.x), b.items.map(i => i.x));
  assert.equal(b.height - a.height, 40);
  assert.equal(b.items[8].y - a.items[8].y, 40);
  const c = layout({ verticalBlocks: 2, verticalBlockGap: 10, columnGap: 15 });
  assert.deepEqual(a.items.map(i => i.y), c.items.map(i => i.y));
  assert.equal(c.width - a.width, 30);
});

test('uneven blocks remain right-aligned and never allocate empty blocks', () => {
  const uneven = layout({ text: '甲\n乙\n丙', verticalBlocks: 2, verticalBlockGap: 5 });
  assert.equal(uneven.items[0].x, uneven.items[2].x);
  assert.ok(uneven.items[1].x < uneven.items[0].x);
  assert.ok(uneven.items[2].y > uneven.items[0].y);
  const short = layout({ text: '甲', verticalBlocks: 4, verticalBlockGap: 100 });
  assert.equal(short.width, 20);
  assert.equal(short.height, 30);
  assert.equal(short.items.length, 1);
});

test('single-line blocks reuse punctuation-safe boundaries and retain legacy splitting', () => {
  const text = '山川，草木。明月，清风。';
  const legacy = layout({ text, columns: 2 });
  assert.deepEqual(layout({ text, columns: 2, verticalBlocks: 1 }), legacy);
  const result = layout({ text, verticalBlocks: 2 });
  assert.equal(result.items.map(i => i.text).join(''), text);
  const second = result.items.find(i => i.y > result.items[0].y && i.x === result.items[0].x);
  assert.ok(second);
  const split = result.items.findIndex((i, index) => index > 0 && i.y - result.items[index - 1].y > 30);
  assert.ok(split > 0);
  assert.doesNotMatch(result.items[split].text, /^[，。]/);
  const wrapped = layout({ text, wrapWidth: 45, verticalBlocks: 2 });
  assert.ok(wrapped.width <= 45);
});

test('compact glyph ink cannot overlap adjacent blocks at zero block gap', () => {
  const result = layout({ text: '甲乙\n丙丁', lineHeight: 0.85, letterSpacing: -4, verticalBlocks: 2, verticalBlockGap: 0 });
  const items = result.items.filter(item => item.kind === 'vertical-segment');
  const bottom = Math.max(...items.slice(0, 2).map(item => item.y + item.inkBottomY));
  const top = Math.min(...items.slice(2).map(item => item.y + item.inkTopY));
  assert.ok(top >= bottom - 0.00001);
});

test('horizontal columns ignore vertical settings, including their gap', () => {
  const horizontal = layout({ writingMode: 'horizontal-tb', columns: 2 });
  assert.deepEqual(layout({ writingMode: 'horizontal-tb', columns: 2, verticalBlocks: 4, verticalBlockGap: 200 }), horizontal);
});

test('structured layout applies blocks only to the body and normalizes old styles', () => {
  const legacy = { ...DEFAULT_POEM_STYLE };
  delete legacy.bodyVerticalBlocks;
  delete legacy.bodyVerticalBlockGap;
  assert.equal(isSamePoemLayerStyle(legacy, DEFAULT_POEM_STYLE), true);
  assert.equal(normalizePoemLayerStyle(legacy).bodyVerticalBlocks, 1);
  assert.equal(normalizePoemLayerStyle(legacy).bodyVerticalBlockGap, 32);
  assert.equal(normalizePoemLayerStyle({ bodyVerticalBlocks: 99 }).bodyVerticalBlocks, 4);
  assert.equal(normalizePoemLayerStyle({ bodyVerticalBlocks: Number.NaN }).bodyVerticalBlocks, 1);
  assert.equal(normalizePoemLayerStyle({ bodyVerticalBlockGap: -5 }).bodyVerticalBlockGap, 0);
  assert.equal(normalizePoemLayerStyle({ bodyVerticalBlockGap: 999 }).bodyVerticalBlockGap, 200);

  const structured = (style: typeof DEFAULT_POEM_STYLE) => createStructuredPoemLayout({
    poem: { title: '诗题', author: '诗人', body: base.text, sourceNote: '诗集' },
    poemStyle: style, placeholder: '', writingMode: 'vertical-rl', fontFamily: 'serif',
    fontSize: 20, columns: 1, columnGap: 5, measurerFactory: (_, size) => measure(size),
  });
  const before = structured(legacy);
  const after = structured({ ...DEFAULT_POEM_STYLE, bodyVerticalBlocks: 2, bodyVerticalBlockGap: 32 });
  assert.deepEqual(before, structured(DEFAULT_POEM_STYLE));
  const section = (scene: typeof before, key: 'title' | 'author' | 'body' | 'sourceNote') =>
    scene.sections.find(s => s.key === key)!.layout;
  for (const key of ['title', 'author', 'sourceNote'] as const) {
    assert.deepEqual(section(after, key), section(before, key));
  }
  assert.ok(section(after, 'body').width < section(before, 'body').width);
  assert.ok(section(after, 'body').height > section(before, 'body').height);
  assert.ok(after.height >= section(after, 'body').height);
});
