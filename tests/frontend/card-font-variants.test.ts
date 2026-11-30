import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { hasCardFontCoverage, loadCardFontCoverage, planCardFontVariants } from '../../src/cardFontVariants';
import { parseSealVariantTable } from '../../src/sealVariantChoices';
import { CNS_SEAL_FONT_STACK } from '../../src/sealTypography';
import { MASA_FONT, BAKUDAI_FONT } from '../../src/fontOptions';
import { inspectWoff2Cmap, buildTraditionalCalligraphyCoverage } from '../../scripts/card-font-cmap.mjs';
import { TRADITIONAL_CALLIGRAPHY_FACES } from '../../src/traditionalCalligraphySources';

const variants = parseSealVariantTable('诗詩\n发發髮\n后後后\n云雲云\n宁寧甯\n龙龍\n');
function coverage(characters: string) {
  const points = new Set(Array.from(characters, char => char.codePointAt(0)));
  return { hasCodePoint: (point: number) => points.has(point) };
}

test('suggestions cover the whole poem, deduplicate, and only include verified alternatives', () => {
  const text = '一二三四五六七八九十诗诗发后云龙';
  assert.deepEqual(planCardFontVariants(text, coverage('詩發髮后雲'), variants), [
    { original: '诗', candidates: ['詩'] },
    { original: '发', candidates: ['發', '髮'] },
    { original: '云', candidates: ['雲'] },
  ]);
  assert.equal(text, '一二三四五六七八九十诗诗发后云龙');
  assert.deepEqual(planCardFontVariants('诗\uFE00', coverage('詩'), variants), []);
  assert.deepEqual(planCardFontVariants('诗', coverage('诗詩'), variants), []);
});

test('CNS semantic exception is confined to that font, and unknown fonts are not inspected', async () => {
  assert.deepEqual(planCardFontVariants('宁', coverage('宁寧'), variants), []);
  assert.deepEqual(planCardFontVariants('宁', coverage('宁寧'), variants, CNS_SEAL_FONT_STACK), [{ original: '宁', candidates: ['寧'] }]);
  assert.equal(hasCardFontCoverage(MASA_FONT), true);
  assert.equal(hasCardFontCoverage(BAKUDAI_FONT), true);
  assert.equal(hasCardFontCoverage('system-ui, sans-serif'), false);
  assert.equal(await loadCardFontCoverage('system-ui, sans-serif'), null);
});

test('actual shipped WOFF2 files expose their cmap without changing fonts or requiring a browser decompressor', () => {
  const directory = 'public/fonts/traditional-calligraphy';
  const data = buildTraditionalCalligraphyCoverage(directory);
  for (const { family, file } of TRADITIONAL_CALLIGRAPHY_FACES) {
    const bytes = readFileSync(path.join(directory, file));
    const cmap = inspectWoff2Cmap(bytes);
    for (const char of '詩歸風雲') assert.equal(cmap.hasCodePoint(char.codePointAt(0)!), true, family + ' ' + char);
    assert.equal(cmap.hasCodePoint(0x10ffff), false);
    assert.ok(data[family].includes('詩'));
    for (const char of data[family]) assert.equal(cmap.hasCodePoint(char.codePointAt(0)!), true);
    assert.throws(() => inspectWoff2Cmap(bytes.subarray(0, 47)), /WOFF2/);
  }
});
