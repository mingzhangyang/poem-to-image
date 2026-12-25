import assert from 'node:assert/strict';
import test from 'node:test';
import { STYLES } from 'hanzi';
import { HANDWRITING_FALLBACK_FONT, HANDWRITING_FONT, HANDWRITING_STYLES, handwritingFont, handwritingStyleOf, isHandwritingFont } from '../../src/handwritingFont';
import { HANDWRITING_OPTIONS, getAllFontOptions, getUnlistedFontOption } from '../../src/fontOptions';

test('handwriting mode is recognised by its first family only', () => {
  assert.equal(isHandwritingFont(HANDWRITING_FONT), true);
  assert.equal(isHandwritingFont('"InkPoem Handwriting", serif'), true);
  assert.equal(isHandwritingFont('"LXGW WenKai Screen", "InkPoem Handwriting", serif'), false);
  assert.equal(isHandwritingFont(undefined), false);
  assert.equal(isHandwritingFont(''), false);
});

test('handwriting mode is offered apart from the curated font list', () => {
  assert.equal(HANDWRITING_OPTIONS[0].value, HANDWRITING_FONT);
  for (const { value } of HANDWRITING_OPTIONS) {
    assert.ok(!getAllFontOptions().some((option) => option.value === value));
    // The picker lists it in its own group, so it must not also appear as an unlisted font.
    assert.equal(getUnlistedFontOption(value), null);
  }
});

test('every 书风 is offered once and is kept in the font value', () => {
  assert.deepEqual([...HANDWRITING_STYLES].sort(), Object.keys(STYLES).sort());
  assert.deepEqual(HANDWRITING_OPTIONS.map((option) => option.style), [...HANDWRITING_STYLES]);
  assert.equal(new Set(HANDWRITING_OPTIONS.map((option) => option.value)).size, HANDWRITING_STYLES.length);
  for (const style of HANDWRITING_STYLES) {
    const value = handwritingFont(style);
    assert.equal(isHandwritingFont(value), true, style);
    assert.equal(handwritingStyleOf(value), style);
    assert.ok(value.endsWith(HANDWRITING_FALLBACK_FONT));
  }
});

test('works saved before the choice, and unknown 书风, are written as 俊逸', () => {
  assert.equal(handwritingFont('junyi'), '"InkPoem Handwriting", "LXGW WenKai Screen", "Noto Serif SC", serif');
  assert.equal(handwritingStyleOf('"InkPoem Handwriting", "LXGW WenKai Screen", "Noto Serif SC", serif'), 'junyi');
  assert.equal(handwritingStyleOf('"InkPoem Handwriting", "InkPoem Style later", serif'), 'junyi');
  assert.equal(handwritingStyleOf('"InkPoem Handwriting"'), 'junyi');
});
