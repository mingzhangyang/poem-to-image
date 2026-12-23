import assert from 'node:assert/strict';
import test from 'node:test';
import { HANDWRITING_FONT, isHandwritingFont } from '../../src/handwritingFont';
import { HANDWRITING_OPTION, getAllFontOptions, getUnlistedFontOption } from '../../src/fontOptions';

test('handwriting mode is recognised by its first family only', () => {
  assert.equal(isHandwritingFont(HANDWRITING_FONT), true);
  assert.equal(isHandwritingFont('"InkPoem Handwriting", serif'), true);
  assert.equal(isHandwritingFont('"LXGW WenKai Screen", "InkPoem Handwriting", serif'), false);
  assert.equal(isHandwritingFont(undefined), false);
  assert.equal(isHandwritingFont(''), false);
});

test('handwriting mode is offered apart from the curated font list', () => {
  assert.equal(HANDWRITING_OPTION.value, HANDWRITING_FONT);
  assert.ok(!getAllFontOptions().some((option) => option.value === HANDWRITING_FONT));
  // The picker lists it in its own group, so it must not also appear as an unlisted font.
  assert.equal(getUnlistedFontOption(HANDWRITING_FONT), null);
});
