import assert from 'node:assert/strict';
import test from 'node:test';
import { getPrivacyCopy } from '../../src/pages/privacyCopy';
import { getTermsCopy } from '../../src/pages/termsCopy';
import { LEGAL_EFFECTIVE_DATE, LEGAL_UPDATED_DATE, PRIVACY_SECTION_IDS, TERMS_SECTION_IDS } from '../../src/pages/legalCopy';
import { LANGUAGES, loadTranslations } from '../../src/translations';

test('all eight languages contain full parallel privacy and terms sections, without English fallback', async () => {
  for (const [getCopy, ids] of [[getPrivacyCopy, PRIVACY_SECTION_IDS], [getTermsCopy, TERMS_SECTION_IDS]] as const) {
    const english = getCopy('en');
    for (const locale of LANGUAGES) {
      const copy = getCopy(locale);
      assert.equal(copy.locale, locale);
      assert.deepEqual(copy.sections.map(section => section.id), [...ids]);
      assert.deepEqual(copy.sections.map(section => section.paragraphs.length), english.sections.map(section => section.paragraphs.length));
      assert.ok(copy.updatedLabel && copy.effectiveLabel && copy.pending && copy.draft && copy.contactBefore);
      if (locale === 'en') continue;
      assert.notEqual(copy.title, english.title);
      for (const [index, section] of copy.sections.entries()) {
        assert.notEqual(section.title, english.sections[index].title, locale);
        for (const [i, text] of section.paragraphs.entries()) {
          assert.ok(text.length > 30);
          assert.notEqual(text, english.sections[index].paragraphs[i], locale);
        }
      }
    }
  }
  for (const language of LANGUAGES) {
    const messages = await loadTranslations(language);
    assert.equal(messages.termsOfService, getTermsCopy(language).title);
    assert.equal(messages.privacyPolicy, getPrivacyCopy(language).title);
  }
});

test('legal revision date is separate from formal approval; unapproved dates stay null', () => {
  assert.match(LEGAL_UPDATED_DATE, /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(LEGAL_UPDATED_DATE, '2026-10-28');
  assert.deepEqual(LEGAL_EFFECTIVE_DATE, { privacy: null, terms: null });
});

test('policy describes explicit private saves, public links, local storage and actual providers in every language', () => {
  for (const language of LANGUAGES) {
    const text = getPrivacyCopy(language).sections.flatMap(section => section.paragraphs).join('\n');
    for (const term of ['Cloudflare R2/D1', 'Clerk', 'Stripe', 'Gemini', 'OpenAI', 'IndexedDB', '90', 'Creator', 'D1/R2']) {
      assert.ok(text.includes(term), language + ' missing ' + term);
    }
    const terms = getTermsCopy(language).sections.flatMap(section => section.paragraphs).join('\n');
    for (const term of ['Stripe', 'Creator']) assert.ok(terms.includes(term), language);
  }
});
