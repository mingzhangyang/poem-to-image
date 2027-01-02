import assert from 'node:assert/strict';
import test from 'node:test';
import type { CheckoutOutcome } from '../../src/hooks/useCheckoutReturn';
import { checkoutReturnCopy } from '../../src/pages/checkoutReturnCopy';
import { LANGUAGES } from '../../src/translations';

const OUTCOMES: CheckoutOutcome[] = ['confirming', 'fulfilled', 'pending', 'review', 'canceled'];

test('every checkout outcome has its own message in all eight languages', () => {
  assert.equal(LANGUAGES.length, 8);
  for (const language of LANGUAGES) {
    const copy = checkoutReturnCopy[language];
    assert.ok(copy.reference.trim(), language);
    const titles = OUTCOMES.map((outcome) => {
      assert.ok(copy[outcome].title.trim() && copy[outcome].body.trim(), `${language} ${outcome}`);
      return copy[outcome].title;
    });
    assert.equal(new Set(titles).size, OUTCOMES.length, language);
  }
});
