import assert from 'node:assert/strict';
import test from 'node:test';
import { createTextLayout, type TextLayoutInput } from '../../src/textLayout';
import { createStructuredPoemLayout } from '../../src/poemContent';
import { DEFAULT_POEM_STYLE, isSamePoemLayerStyle, normalizePoemLayerStyle } from '../../src/poemStyle';
import { getVerticalCharacterGap, resolveCustomTextSpacing, resolvePoemColumns, resolvePoemSectionSpacing } from '../../src/typographySpacing';
import type { CustomText, PoemLayerStyle } from '../../src/types';

const measurer = (size: number) => ({
  measureText: (text: string) => ({ width: Array.from(text).length * size,
    actualBoundingBoxLeft: 0, actualBoundingBoxRight: Array.from(text).length * size,
    actualBoundingBoxAscent: size * .8, actualBoundingBoxDescent: size * .2 }),
});
const base: TextLayoutInput = { text: '甲乙\n丙丁', writingMode: 'vertical-rl',
  fontSize: 20, lineHeight: 1.5, letterSpacing: 4, columnGap: 10 };
test('explicit vertical character spacing controls advance without changing line distance', () => {
  const legacy = createTextLayout(base, measurer(20));
  assert.equal(getVerticalCharacterGap(20, 1.5, 4), 70);
  assert.equal(legacy.items[1].y - legacy.items[0].y, 34);
  const tight = createTextLayout({ ...base, verticalCharacterGap: 0 }, measurer(20));
  const loose = createTextLayout({ ...base, verticalCharacterGap: 50 }, measurer(20));
  assert.equal(tight.items[1].y - tight.items[0].y, 20);
  assert.equal(loose.items[1].y - loose.items[0].y, 30);
  assert.equal(tight.width, loose.width);
  const wide = createTextLayout({ ...base, verticalCharacterGap: 50, columnGap: 30 }, measurer(20));
  assert.equal(wide.items[1].y - wide.items[0].y, 30);
  assert.equal(wide.width - loose.width, 20);
});

test('body line gap does not change the title/author boundary; each section gap is independent', () => {
  const layout = (overrides: Partial<PoemLayerStyle>) => createStructuredPoemLayout({
    poem: { title: '山居', author: '李白', body: '甲乙\n丙丁', sourceNote: '' },
    poemStyle: { ...DEFAULT_POEM_STYLE, ...overrides }, placeholder: '',
    writingMode: 'vertical-rl', fontFamily: 'serif', fontSize: 32, columns: 1, columnGap: 12,
    measurerFactory: (_, size) => measurer(size),
  });
  const gaps = (value: ReturnType<typeof layout>) => {
    const [title, author, body] = value.sections;
    return [title.x - author.x - author.layout.width, author.x - body.x - body.layout.width];
  };
  const original = layout({});
  const wider = layout({ bodyVerticalLineGap: 50 });
  assert.deepEqual(gaps(original), gaps(wider));
  assert.equal(wider.sections[2].layout.width - original.sections[2].layout.width, 38);
  assert.deepEqual(gaps(layout({ titleSectionGap: 7, authorSectionGap: 19 })), [7, 19]);
});
test('optional overrides preserve fallback and participate in template equality', () => {
  const legacy = normalizePoemLayerStyle(DEFAULT_POEM_STYLE);
  assert.equal(legacy.bodyVerticalCharacterGap, undefined);
  const changed = normalizePoemLayerStyle({ ...legacy, bodyVerticalCharacterGap: 0, bodyHorizontalColumns: 3 });
  assert.equal(changed.bodyVerticalCharacterGap, 0);
  assert.equal(isSamePoemLayerStyle(legacy, changed), false);
  assert.equal(resolvePoemColumns(changed, 'horizontal-tb', 1), 3);
  assert.equal(resolvePoemColumns(changed, 'vertical-rl', 1), 1);
});
test('custom text spacing overrides are independent and legacy boxes keep shared defaults', () => {
  const a: CustomText = { id: 'a', text: '甲乙', fontSize: 20, color: '#000', writingMode: 'vertical-rl', rotation: 0, positionX: 50, positionY: 50 };
  const legacy = { lineHeight: 1.5, letterSpacing: 4 };
  assert.deepEqual(resolveCustomTextSpacing(a, legacy), { ...legacy, verticalCharacterGap: undefined, columnGap: 0 });
  assert.deepEqual(resolveCustomTextSpacing({ ...a, verticalCharacterGap: 0, verticalLineGap: 14 }, legacy),
    { ...legacy, verticalCharacterGap: 0, columnGap: 14 });
});


test('horizontal section overrides preserve vertical geometry, including sideways runs and explicit gaps', () => {
  const poem = { title: '甲AB乙', author: '丙2026丁', body: '戊CD己', sourceNote: '庚EF辛' };
  const layout = (poemStyle: PoemLayerStyle, writingMode: 'horizontal-tb' | 'vertical-rl') =>
    createStructuredPoemLayout({ poem, poemStyle, placeholder: '', writingMode, fontFamily: 'serif',
      fontSize: 20, columns: 1, columnGap: 12, measurerFactory: (_, size) => measurer(size) });
  for (const explicit of [false, true]) {
    const legacy = normalizePoemLayerStyle({ ...DEFAULT_POEM_STYLE,
      ...(explicit ? { titleVerticalCharacterGap: -20, authorVerticalCharacterGap: 0,
        bodyVerticalCharacterGap: 50, sourceVerticalCharacterGap: 15 } : {}) });
    const edited = normalizePoemLayerStyle({ ...legacy,
      titleHorizontalLineHeight: 2, titleHorizontalLetterSpacing: 8,
      authorHorizontalLineHeight: 2, authorHorizontalLetterSpacing: 8,
      bodyHorizontalLineHeight: 2, bodyHorizontalLetterSpacing: 8,
      sourceHorizontalLineHeight: 2, sourceHorizontalLetterSpacing: 8 });
    assert.deepEqual(layout(edited, 'vertical-rl'), layout(legacy, 'vertical-rl'));
    for (const scope of ['title', 'author', 'body', 'source'] as const) {
      assert.deepEqual(resolvePoemSectionSpacing(edited, scope, 'horizontal-tb'), { lineHeight: 2, letterSpacing: 8 });
      assert.deepEqual(resolvePoemSectionSpacing(edited, scope, 'vertical-rl'),
        resolvePoemSectionSpacing(legacy, scope, 'vertical-rl'));
    }
    assert.notDeepEqual(layout(edited, 'horizontal-tb'), layout(legacy, 'horizontal-tb'));
    assert.equal(isSamePoemLayerStyle(legacy, edited), false);
  }
});

test('custom horizontal spacing does not alter legacy or explicit vertical pitch and rotated ink', () => {
  const legacy = { lineHeight: 1.5, letterSpacing: 4 };
  const box: CustomText = { id: 'a', text: '甲AB乙', fontSize: 20, color: '#000',
    writingMode: 'vertical-rl', rotation: 0, positionX: 50, positionY: 50 };
  const layout = (text: CustomText) => createTextLayout({
    text: text.text, fontSize: text.fontSize, writingMode: text.writingMode,
    ...resolveCustomTextSpacing(text, legacy),
  }, measurer(20));
  for (const verticalCharacterGap of [undefined, -50, 40]) {
    const vertical = { ...box, verticalCharacterGap };
    const edited: CustomText = { ...vertical, writingMode: 'horizontal-tb', lineHeight: 2, letterSpacing: 12 };
    assert.deepEqual(layout({ ...edited, writingMode: 'vertical-rl' }), layout(vertical));
    assert.deepEqual(resolveCustomTextSpacing(edited, legacy), {
      lineHeight: 2, letterSpacing: 12, verticalCharacterGap, columnGap: 0,
    });
    assert.notDeepEqual(layout(edited), layout({ ...vertical, writingMode: 'horizontal-tb' }));
  }
});

test('explicit negative gap includes painted ink in a single-block canvas-edge box', () => {
  const legacy = { lineHeight: 1.5, letterSpacing: 4 };
  const box: CustomText = { id: 'a', text: '甲乙', fontSize: 20, color: '#000',
    writingMode: 'vertical-rl', rotation: 0, positionX: 50, positionY: 0,
    verticalCharacterGap: -50 };
  const layouts = [
    createTextLayout({ ...base, text: '甲乙', verticalCharacterGap: -50 }, measurer(20)),
    createTextLayout({ text: box.text, fontSize: box.fontSize, writingMode: box.writingMode,
      ...resolveCustomTextSpacing(box, legacy) }, measurer(20)),
    createTextLayout({ ...base, text: '甲乙\n丙AB', columns: 2, verticalCharacterGap: -50 }, measurer(20)),
  ];
  for (const layout of layouts) {
    assert.equal(layout.items[1].y - layout.items[0].y, 10);
    // At the top or bottom canvas edge, center the reported box as export does.
    for (const center of [layout.height / 2, 200 - layout.height / 2]) {
      for (const item of layout.items) {
        assert.equal(item.kind, 'vertical-segment');
        if (item.kind !== 'vertical-segment') continue;
        const y = center - layout.height / 2 + item.y;
        assert.ok(y + item.inkTopY >= -1e-8);
        assert.ok(y + item.inkBottomY <= 200 + 1e-8);
      }
    }
  }
  assert.equal(layouts[0].height, 30);
  assert.equal(layouts[1].height, 30);
  assert.equal(layouts[2].items[0].y, layouts[2].items[2].y);
});
