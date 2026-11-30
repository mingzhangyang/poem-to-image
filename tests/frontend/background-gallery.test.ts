import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTranslations } from '../../src/translations';
import type { EditorTemplateDefinition } from '../../src/types';
import { editorTemplates, getTemplateDefinition } from '../../src/templates';
import { backgroundIdentity, uniqueBackgroundTemplates, groupGalleryTemplates } from '../../src/templates/gallery';

test('material identity ignores image brightness, blur, position and fit and migrates legacy PNGs', () => {
  const template = getTemplateDefinition('bamboo-scroll')!;
  const background = template.background;
  const original = backgroundIdentity(background);
  assert.ok(original);
  assert.equal(backgroundIdentity({ ...background, backgroundImage: '/template-backgrounds/bamboo-scroll-generated.png', bgBrightness: 63, bgBlur: 5, backgroundSize: 'contain', backgroundPosition: 'center top' }), original);
  assert.notEqual(backgroundIdentity({ ...background, backgroundType: 'solid' }), original);
  assert.equal(backgroundIdentity({ ...background, backgroundImage: null }), null);
});

test('non-image material identity ignores inactive fields but distinguishes actual paper, solid and gradient configurations', () => {
  const paper = getTemplateDefinition('graceful-whitespace')!.background;
  assert.equal(backgroundIdentity({ ...paper, backgroundColor: '#000000', backgroundImage: '/unused.webp' }), backgroundIdentity(paper));
  assert.notEqual(backgroundIdentity({ ...paper, paperId: 'textured' }), backgroundIdentity(paper));
  const solid = { ...paper, backgroundType: 'solid' as const };
  assert.equal(backgroundIdentity({ ...solid, backgroundColor: '#FDFBF7' }), backgroundIdentity({ ...solid, backgroundColor: '#fdfbf7' }));
  assert.notEqual(backgroundIdentity({ ...solid, backgroundColor: '#ffffff' }), backgroundIdentity(solid));
  const gradient = { ...paper, backgroundType: 'gradient' as const };
  assert.notEqual(backgroundIdentity({ ...gradient, gradientDirection: 'to right' }), backgroundIdentity(gradient));
});

test('curated catalog deduplicates background resources without losing category coverage', () => {
  const first = editorTemplates[0]!;
  const duplicate = { ...first, id: 'bamboo-scroll' as const };
  const catalog = uniqueBackgroundTemplates([...editorTemplates, duplicate]);
  assert.equal(catalog.filter(item => backgroundIdentity(item.background) === backgroundIdentity(first.background)).length, 1);
  assert.equal(catalog[0], first);
  assert.equal(new Set(catalog.map(item => backgroundIdentity(item.background))).size, catalog.length);
  assert.equal(groupGalleryTemplates(catalog).flatMap(group => group.items).length, catalog.length);
});

test('new material backgrounds are distinct image-backed options in the minimal category', () => {
  const ids = [
    'kraft-fiber', 'linen-fabric', 'ink-dyed-paper', 'bamboo-fiber',
    'vermilion-paper', 'gold-fleck-paper', 'ivory-silk', 'ivory-fiber', 'green-lined-paper', 'golden-silk',
  ] as const;
  const minimal = groupGalleryTemplates(uniqueBackgroundTemplates(editorTemplates))
    .find(group => group.key === 'templateCategoryMinimal');
  assert.ok(minimal);
  for (const id of ids) {
    const template: EditorTemplateDefinition | undefined = minimal.items.find(item => item.id === id);
    assert.ok(template, id);
    assert.equal(template.background.backgroundType, 'image');
    assert.equal(template.background.backgroundImage, `/template-backgrounds/${id}.webp`);
    assert.ok(template.previewImage);
  }
});

test('compact recommendations retain four distinct featured backgrounds', () => {
  assert.deepEqual(uniqueBackgroundTemplates(editorTemplates).slice(0, 4).map(({ id }) => id), [
    'graceful-whitespace', 'modern-minimal', 'song-floral', 'illuminated-manuscript',
  ]);
});

test('new supplied material names and descriptions use Traditional Chinese', async () => {
  const translations = await loadTranslations('zh-TW');
  const materials = [
    ['vermilion-paper', '朱紅箋'],
    ['gold-fleck-paper', '灑金箋'],
    ['ivory-silk', '素絹'],
    ['ivory-fiber', '纖紋宣紙'],
    ['green-lined-paper', '綠欄箋'],
    ['golden-silk', '金絹'],
  ] as const;
  for (const [id, label] of materials) {
    const template = getTemplateDefinition(id);
    assert.ok(template, id);
    assert.equal(translations[template.nameKey], label, `${id} name`);
    assert.equal(translations[template.descriptionKey], label, `${id} description`);
  }
});
