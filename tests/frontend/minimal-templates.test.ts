import assert from 'node:assert/strict';
import test from 'node:test';
import { getPaperStyle } from '../../src/paperStyles';
import { editorTemplates, resolveTemplateForLanguage } from '../../src/templates';
import { groupGalleryTemplates } from '../../src/templates/gallery';
import { getTemplatePreviewStyle } from '../../src/templates/preview-style';
import { LANGUAGES, loadTranslations } from '../../src/translations';

function luminance(hex: string): number {
  const channels = hex.match(/[\da-f]{2}/gi);
  assert.equal(channels?.length, 3);
  const [r, g, b] = channels.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('new minimal templates have editable, readable backgrounds and localized names', async () => {
  const minimal = groupGalleryTemplates(editorTemplates).find((group) => group.key === 'templateCategoryMinimal');
  assert.ok(minimal);
  const additions = minimal.items.filter(({ id }) => id.startsWith('minimal-'));
  assert.equal(additions.length, 7);
  assert.deepEqual(new Set(additions.map(({ background }) => background.paperId).filter(Boolean)),
    new Set(['grid', 'dot', 'lined']));

  for (const template of additions) {
    const imageBacked = ['minimal-rice-paper', 'minimal-parchment', 'minimal-mist-cotton'].includes(template.id);
    assert.equal(Boolean(template.usesBackgroundImage), imageBacked);
    if (imageBacked) {
      assert.equal(template.background.backgroundType, 'image');
      assert.match(template.background.backgroundImage!, /^\/template-backgrounds\/minimal-.*\.webp$/);
      assert.ok(template.previewImage);
    } else {
      assert.equal(template.background.backgroundImage, undefined);
      assert.ok(['paper', 'gradient'].includes(template.background.backgroundType));
    }
    assert.equal(template.decorations.showStamp, false);
    assert.equal(template.decorations.showBorder, false);
    const colors = template.background.paperId
      ? [getPaperStyle(template.background.paperId).base]
      : template.background.backgroundType === 'image'
        ? [template.background.backgroundColor]
        : [template.background.gradientColor1, template.background.gradientColor2];
    for (const color of colors) {
      const light = luminance(color);
      const dark = luminance(template.typography.textColor);
      assert.ok((Math.max(light, dark) + 0.05) / (Math.min(light, dark) + 0.05) >= 4.5, template.id);
    }
    if (!imageBacked) assert.ok(getTemplatePreviewStyle(template).backgroundImage);
    for (const language of LANGUAGES) {
      const translations = await loadTranslations(language);
      assert.ok(translations[template.nameKey], `${language}: ${template.id} name`);
      assert.ok(translations[template.descriptionKey], `${language}: ${template.id} description`);
      assert.ok(resolveTemplateForLanguage(template.id, language)?.typography.fontFamily);
    }
  }
});
