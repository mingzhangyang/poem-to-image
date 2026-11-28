import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { editorTemplates, resolveTemplateForLanguage } from '../../src/templates';
import { groupGalleryTemplates } from '../../src/templates/gallery';
import { getTemplatePreviewStyle } from '../../src/templates/preview-style';
import { LANGUAGES, loadTranslations } from '../../src/translations';

const ids = [
  'postcard-vintage-travel',
  'postcard-poetry-minimal',
  'postcard-botanical',
] as const;

test('all three SVG postcards share a gallery category with premium postcards', async () => {
  const group = groupGalleryTemplates(editorTemplates)
    .find(({ key }) => key === 'templateCategoryPostcards');
  assert.ok(group);
  assert.equal(group.items.length, 7);
  assert.deepEqual(group.items.slice(0, ids.length).map(({ id }) => id), [...ids]);

  for (const language of LANGUAGES) {
    const copy = await loadTranslations(language);
    assert.ok(copy.templateCategoryPostcards);
    assert.ok(copy.templateSeriesPostcards);
    for (const id of ids) {
      const item = resolveTemplateForLanguage(id, language);
      assert.ok(item, `${id} / ${language}`);
      assert.equal(item.seriesKey, 'templateSeriesPostcards');
      assert.ok(copy[item.nameKey]);
      assert.ok(copy[item.descriptionKey]);
      assert.equal(item.typography.writingMode,
        ['zh-CN', 'zh-TW', 'ja'].includes(language) ? 'vertical-rl' : 'horizontal-tb');
      assert.ok(item.typography.fontFamily, 'missing localized font');
      assert.equal(item.decorations.showStamp, false);
      assert.equal(item.decorations.showBorder, false);
      assert.deepEqual(item.decorations.customTexts, []);
      assert.equal(item.background.backgroundImageSource, 'template');
      assert.equal(item.background.backgroundSize, 'stretch');
      assert.ok(item.previewImage?.startsWith('/template-previews/'));
      assert.equal(getTemplatePreviewStyle(item).backgroundSize, '100% 100%');
    }
  }
});

test('vector postcards are local, self-contained, lightweight and text-free', async () => {
  for (const id of ids) {
    const template = resolveTemplateForLanguage(id, 'en');
    assert.ok(template);
    assert.equal(template.usesBackgroundImage, true);
    const bg = template.background.backgroundImage;
    const preview = template.previewImage;
    assert.equal(bg, `/template-backgrounds/${id}.v2.svg`);
    const legacy = await readFile(path.join(process.cwd(), 'public', 'template-backgrounds', `${id}.svg`));
    assert.ok(legacy.length > 0);
    assert.notDeepEqual(legacy, await readFile(path.join(process.cwd(), 'public', bg!.slice(1))));
    assert.match(preview!, new RegExp(`^/template-previews/${id}\\.[0-9a-f]{8}\\.svg$`));
    assert.notEqual(preview, bg);

    const paths = [bg!, preview!].map((src) => path.join(process.cwd(), 'public', src.slice(1)));
    for (const file of paths) {
      const details = await stat(file);
      assert.ok(details.size > 0 && details.size < 30_000, file);
      const source = await readFile(file, 'utf8');
      assert.match(source, /<svg[^>]+viewBox="0 0 960 1200"/);
      assert.doesNotMatch(source, /<(?:script|foreignObject|image|text)\b/i);
      assert.doesNotMatch(source, /(?:href|url)\s*=\s*["']https?:/i);
    }
    const artwork = await readFile(paths[0]);
    const thumbnail = await readFile(paths[1]);
    assert.deepEqual(thumbnail, artwork, `${id}: preview must match its artwork`);
    assert.ok(preview!.includes(`.${createHash('sha256').update(thumbnail).digest('hex').slice(0, 8)}.svg`));
  }
});
