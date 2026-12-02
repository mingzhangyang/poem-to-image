import assert from 'node:assert/strict';
import test from 'node:test';
import { createTextLayout, type TextLayoutInput } from '../../src/textLayout';
import { createStructuredPoemLayout } from '../../src/poemContent';
import { DEFAULT_POEM_STYLE, isSamePoemLayerStyle, normalizePoemLayerStyle } from '../../src/poemStyle';
import { getVerticalCharacterGap, resolveCustomTextSpacing, resolvePoemColumns } from '../../src/typographySpacing';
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
