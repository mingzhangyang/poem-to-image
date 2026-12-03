import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAllFontOptions, getDefaultFontForLanguage, getOtherFontOptions, getRecommendedFontOptions,
  getTemplateFontForLanguage, getUnlistedFontOption, getUnlistedStampFontOption, DEFAULT_STAMP_FONT,
  LEGACY_TEMPLATE_STAMP_FONT, STAMP_FONT_OPTIONS,
} from '../../src/fontOptions';
import { ALL_EDITOR_TEMPLATES } from '../../src/templates';
import { LANGUAGES } from '../../src/translations';
import type { EditorTemplateId } from '../../src/types';

const listed = () => new Set(getAllFontOptions().map((option) => option.value));

test('the card font picker is a short curated list without duplicates', () => {
  const values = getAllFontOptions().map((option) => option.value);
  assert.equal(new Set(values).size, values.length);
  assert.ok(values.length <= 25, `picker lists ${values.length} fonts`);
  for (const removed of ['"Long Cang", cursive', '"ZCOOL QingKe HuangYou", cursive', '"Noto Serif JP", serif', 'monospace', 'system-ui, sans-serif']) {
    assert.ok(!values.includes(removed), removed);
  }
});

test('each language recommends its default first and every font appears exactly once', () => {
  for (const language of LANGUAGES) {
    const recommended = getRecommendedFontOptions(language).map((option) => option.value);
    const other = getOtherFontOptions(language).map((option) => option.value);
    assert.equal(recommended[0], getDefaultFontForLanguage(language), language);
    assert.deepEqual(new Set([...recommended, ...other]), listed(), language);
    assert.equal(recommended.length + other.length, listed().size, language);
  }
});

test('every built-in template default font stays selectable', () => {
  for (const template of ALL_EDITOR_TEMPLATES) {
    for (const language of LANGUAGES) {
      const font = getTemplateFontForLanguage(template.id as EditorTemplateId, language);
      assert.ok(listed().has(font), `${template.id} / ${language}: ${font}`);
    }
  }
});

test('a removed font a saved work still uses is shown by name, listed fonts are not duplicated', () => {
  assert.equal(getUnlistedFontOption('"Noto Serif SC", serif'), null);
  assert.equal(getUnlistedFontOption(undefined), null);
  assert.equal(getUnlistedFontOption('"Long Cang", cursive')?.label, 'Long Cang · 行草');
  assert.deepEqual(getUnlistedFontOption('"Some Future Face", serif'), { value: '"Some Future Face", serif', label: 'Some Future Face' });
});

test('the stamp picker is curated and keeps the default, preset and legacy template faces', () => {
  const values = STAMP_FONT_OPTIONS.map((option) => option.value);
  assert.equal(new Set(values).size, values.length);
  assert.ok(values.length <= 6, `stamp picker lists ${values.length} fonts`);
  assert.equal(values[0], DEFAULT_STAMP_FONT);
  assert.ok(values.includes(LEGACY_TEMPLATE_STAMP_FONT));
  for (const template of ALL_EDITOR_TEMPLATES) {
    if (template.decorations.showStamp) assert.ok(values.includes(template.decorations.stamp.fontFamily), template.id);
  }
});

test('a retired stamp face a saved seal uses is shown by name and keeps its CJK warning', () => {
  assert.equal(getUnlistedStampFontOption(DEFAULT_STAMP_FONT), null);
  const zhongshan = getUnlistedStampFontOption('"InkPoem Zhongshan Seal", "Noto Serif SC", serif');
  assert.match(zhongshan?.label ?? '', /中山王篆/);
  assert.equal(zhongshan?.cjkOnly, true);
});
