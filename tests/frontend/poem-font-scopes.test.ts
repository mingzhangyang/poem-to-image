import assert from 'node:assert/strict';
import test from 'node:test';
import { createStructuredPoemLayout } from '../../src/poemContent';
import { DEFAULT_POEM_STYLE, isSamePoemLayerStyle, normalizePoemLayerStyle } from '../../src/poemStyle';
import type { PoemLayerStyle, WritingMode } from '../../src/types';

const poem = { title: '春光', author: '诗人', body: '山川明月', sourceNote: '诗集' };

function calculateSizes(base: number, style: PoemLayerStyle, mode: WritingMode = 'horizontal-tb') {
  const layout = createStructuredPoemLayout({
    poem, poemStyle: style, placeholder: '', writingMode: mode,
    fontFamily: 'serif', fontSize: base, columns: 1, columnGap: 0, wrapWidth: 500,
    measurerFactory: (_, px) => ({
      measureText: (text: string) => ({
        width: Array.from(text).length * px * 0.6,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: px * 0.6,
        actualBoundingBoxAscent: px * 0.8,
        actualBoundingBoxDescent: px * 0.2,
      }),
    }),
  });
  assert.ok(Number.isFinite(layout.width) && layout.width > 0);
  assert.ok(Number.isFinite(layout.height) && layout.height > 0);
  assert.equal(layout.sections.length, 4);
  return Object.fromEntries(layout.sections.map(section => [section.key, section.fontSize]));
}

test('body scale at 100% preserves the previous base font size in both layouts', () => {
  for (const mode of ['horizontal-tb', 'vertical-rl'] as const) {
    const baseline = calculateSizes(32, DEFAULT_POEM_STYLE, mode);
    assert.equal(baseline.body, 32);
    const legacy = { ...DEFAULT_POEM_STYLE } as Partial<PoemLayerStyle>;
    delete legacy.bodyScale;
    assert.deepEqual(calculateSizes(32, legacy as PoemLayerStyle, mode), baseline);
    assert.equal(normalizePoemLayerStyle(legacy).bodyScale, 1);
    assert.equal(isSamePoemLayerStyle(legacy as PoemLayerStyle, DEFAULT_POEM_STYLE), true);
  }
});

test('relative body size affects only body; base font size affects every poem layer', () => {
  for (const mode of ['horizontal-tb', 'vertical-rl'] as const) {
    const original = calculateSizes(32, DEFAULT_POEM_STYLE, mode);
    const changedBody = calculateSizes(32, { ...DEFAULT_POEM_STYLE, bodyScale: 1.5 }, mode);
    assert.equal(changedBody.body, 48);
    for (const key of ['title', 'author', 'sourceNote'] as const) {
      assert.equal(changedBody[key], original[key], key + ' should stay fixed');
    }
    const largerBase = calculateSizes(48, DEFAULT_POEM_STYLE, mode);
    for (const key of ['title', 'body', 'author', 'sourceNote'] as const) {
      assert.ok(largerBase[key] > original[key], key + ' responds to base font');
    }
  }
});

test('body size persists in layer style projection and can be reset', () => {
  const updated = normalizePoemLayerStyle({ bodyScale: 0.7 });
  assert.equal(updated.bodyScale, 0.7);
  assert.equal(calculateSizes(32, updated).body, 22);
  assert.equal(normalizePoemLayerStyle().bodyScale, 1);
  assert.equal(normalizePoemLayerStyle({ bodyScale: Number.NaN }).bodyScale, 1);
  assert.equal(normalizePoemLayerStyle({ bodyScale: Number.POSITIVE_INFINITY }).bodyScale, 1);
  assert.equal(normalizePoemLayerStyle({ bodyScale: 20 }).bodyScale, 1.6);
  assert.equal(normalizePoemLayerStyle({ bodyScale: -20 }).bodyScale, 0.7);
  assert.equal(calculateSizes(32, { ...DEFAULT_POEM_STYLE, bodyScale: Number.NaN }).body, 32);
});

test('global font weight and per-section overrides are used in text measurements', () => {
  for (const mode of ['horizontal-tb', 'vertical-rl'] as const) {
    const measured: number[] = [];
    const style = normalizePoemLayerStyle({
      titleFontWeight: 700,
      authorFontWeight: 400,
      bodyFontWeight: 'inherit',
    });
    const layout = createStructuredPoemLayout({
      poem, poemStyle: style, placeholder: '', writingMode: mode,
      fontFamily: 'serif', fontSize: 32, fontWeight: 500,
      columns: 1, columnGap: 0, wrapWidth: 500,
      measurerFactory: (_, px, weight) => {
        measured.push(weight);
        return {
          measureText: (text) => {
            const width = Array.from(text).length * px * (weight === 700 ? 0.75 : 0.6);
            return {
              width,
              actualBoundingBoxLeft: 0,
              actualBoundingBoxRight: width,
              actualBoundingBoxAscent: px * 0.8,
              actualBoundingBoxDescent: px * 0.2,
            };
          },
        };
      },
    });
    const weights = Object.fromEntries(layout.sections.map((section) => [section.key, section.fontWeight]));
    assert.deepEqual(weights, { title: 700, author: 400, body: 500, sourceNote: 500 });
    assert.deepEqual(measured, layout.sections.map((section) => section.fontWeight));
  }
  assert.equal(isSamePoemLayerStyle(DEFAULT_POEM_STYLE, { ...DEFAULT_POEM_STYLE, titleFontWeight: 700 }), false);
  assert.equal(normalizePoemLayerStyle({ titleFontWeight: 900 as never }).titleFontWeight, 'inherit');
  const legacy: Partial<PoemLayerStyle> = { ...DEFAULT_POEM_STYLE };
  delete legacy.titleFontWeight;
  assert.equal(normalizePoemLayerStyle(legacy).titleFontWeight, 'inherit');
});

test('section font overrides control measurement and layout in both writing directions', () => {
  const style = normalizePoemLayerStyle({ titleFontFamily: 'Masa', bodyFontFamily: 'Bakudai', authorFontFamily: 'Masa' });
  for (const writingMode of ['horizontal-tb', 'vertical-rl'] as const) {
    const measured: string[] = [];
    const layout = createStructuredPoemLayout({
      poem, poemStyle: style, placeholder: '', writingMode, fontFamily: 'serif', fontSize: 32,
      columns: 2, columnGap: 12, wrapWidth: 500,
      measurerFactory: (family, px) => {
        measured.push(family);
        return { measureText: (text) => ({ width: text.length * px, actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: px, actualBoundingBoxAscent: px * 0.8, actualBoundingBoxDescent: px * 0.2 }) };
      },
    });
    assert.deepEqual(Object.fromEntries(layout.sections.map(s => [s.key, s.fontFamily])),
      { title: 'Masa', author: 'Masa', body: 'Bakudai', sourceNote: 'serif' });
    assert.deepEqual(measured, layout.sections.map(s => s.fontFamily));
    assert.equal(isSamePoemLayerStyle(style, DEFAULT_POEM_STYLE), false);
  }
});
