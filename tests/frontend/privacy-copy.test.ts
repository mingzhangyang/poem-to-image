import assert from 'node:assert/strict';
import test from 'node:test';
import { getPrivacyCopy } from '../../src/pages/privacyCopy';
import { LANGUAGES } from '../../src/translations';

test('Chinese privacy policies preserve the complete English section and item structure', () => {
  const english = getPrivacyCopy('en');
  const structure = (language: 'en' | 'zh-CN' | 'zh-TW') => getPrivacyCopy(language).sections.map(section => ({
    paragraphs: section.paragraphs.map(item => Boolean(item.label)),
    bullets: section.bullets?.map(item => Boolean(item.label)) ?? [],
  }));
  assert.equal(english.sections.length, 7);
  for (const language of ['zh-CN', 'zh-TW'] as const) {
    const copy = getPrivacyCopy(language);
    assert.equal(copy.locale, language);
    assert.deepEqual(structure(language), structure('en'));
    assert.notEqual(copy.title, english.title);
    assert.notEqual(copy.contactTitle, english.contactTitle);
    assert.match(copy.effectiveDate, /2026.*10.*28/);
    for (const [index, section] of copy.sections.entries()) {
      assert.notEqual(section.title, english.sections[index].title);
      const englishSection = english.sections[index];
      for (const [i, item] of section.paragraphs.entries()) {
        assert.match(item.text, /\p{Script=Han}/u);
        assert.notEqual(item.text, englishSection.paragraphs[i].text);
      }
      for (const [i, item] of (section.bullets ?? []).entries()) {
        assert.match(item.text, /\p{Script=Han}/u);
        assert.notEqual(item.text, englishSection.bullets?.[i].text);
      }
    }
  }
});

test('untranslated policy languages use one complete English policy', () => {
  for (const language of LANGUAGES) {
    if (language === 'zh-CN' || language === 'zh-TW') continue;
    assert.equal(getPrivacyCopy(language), getPrivacyCopy('en'));
  }
});

test('all policy translations distinguish explicit private cloud saves from publication and local drafts', () => {
  for (const [language, label] of [
    ['en', 'Private cloud projects'], ['zh-CN', '私人云端作品'], ['zh-TW', '私人雲端作品'],
  ] as const) {
    const item = getPrivacyCopy(language).sections.flatMap(section => section.paragraphs).find(item => item.label === label);
    assert.ok(item, language);
    assert.match(item.text, /Cloudflare R2\/D1/);
  }
});
