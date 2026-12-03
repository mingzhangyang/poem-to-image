import { migrateLegacyTemplateBackground } from '../backgroundImageSource';
import { getPaperStyle } from '../paperStyles';
import type { BackgroundSectionProps, TemplateBackgroundConfig } from '../types';
import type { EditorTemplateDefinition, EditorTemplateId } from '../types';
import type { TranslationKey } from '../translations';

export interface TemplateGalleryCategory {
  key: TranslationKey;
  ids: readonly EditorTemplateId[];
}

// These are navigation categories, separate from a template's original series.
// Keep every featured template in exactly one category; its id and series stay
// unchanged so existing drafts and the more specific series badges still work.
export const TEMPLATE_GALLERY_CATEGORIES: readonly TemplateGalleryCategory[] = [
  { key: 'templateCategoryMinimal', ids: [
    'graceful-whitespace', 'modern-minimal', 'minimal-rice-paper', 'minimal-parchment',
    'minimal-mist-cotton', 'minimal-grid-paper', 'minimal-dot-paper', 'minimal-writing-paper',
    'minimal-dawn-gradient',
    'kraft-fiber', 'linen-fabric', 'ink-dyed-paper', 'bamboo-fiber',
    'vermilion-paper', 'gold-fleck-paper', 'ivory-silk', 'ivory-fiber', 'green-lined-paper', 'golden-silk',
  ] },
  { key: 'templateCategoryChineseScenes', ids: [
    'blue-green-landscape', 'lone-fisherman', 'tower-reaching-stars', 'chrysanthemum-south-mountain',
    'great-river-east', 'willow-breeze', 'grassland-breeze', 'pine-snow', 'sunset-afterglow',
    'moonlit-landscape', 'pastoral-homestead', 'western-pass', 'listening-to-rain', 'xunyang-autumn-moon',
    'moonlit-toast', 'qingming-rain', 'lake-pavilion-snow',
  ] },
  { key: 'templateCategoryBotanical', ids: [
    'song-floral', 'botanical-specimen', 'peach-blossom', 'plum-blossom', 'orchid-grace',
    'bamboo-brush', 'chrysanthemum-brush', 'olive-branch', 'lavender-sprigs', 'ivy-vines',
    'oak-leaves', 'feathered-hope',
  ] },
  { key: 'templateCategoryManuscripts', ids: [
    'bluebird-manuscript', 'blue-meadow-manuscript', 'blue-butterfly-manuscript', 'art-nouveau',
    'indigo-washi', 'auspicious-clouds', 'tudor-rose', 'illuminated-manuscript',
    'wax-sealed-letter', 'gothic-rose-window', 'greek-laurel', 'old-library',
  ] },
  { key: 'templateCategoryPostcards', ids: [
    'postcard-vintage-travel', 'postcard-poetry-minimal', 'postcard-botanical',
    'postcard-premium-europe',
    'postcard-premium-botanical',
    'postcard-premium-letter-collage',
    'postcard-premium-seaside',
  ] },
  { key: 'templateCategoryWorldLandscapes', ids: [
    'daffodil-lake', 'autumn-forked-path', 'dover-beach', 'scottish-moor',
    'coastal-lighthouse', 'provence-fields', 'new-england-autumn',
  ] },
  { key: 'templateCategoryFaith', ids: [
    'cross-at-dawn', 'good-shepherd', 'dove-and-olive', 'bethlehem-star',
    'vine-and-branches', 'resurrection-morning',
  ] },
  { key: 'templateCategoryNight', ids: ['midnight-star-chart', 'milky-way', 'midnight-tyger'] },
];

export interface TemplateGalleryGroup {
  key: TranslationKey;
  items: EditorTemplateDefinition[];
}

export function groupGalleryTemplates(templates: readonly EditorTemplateDefinition[]): TemplateGalleryGroup[] {
  const byId = new Map(templates.map((template) => [template.id, template]));
  const assigned = new Set<EditorTemplateId>();
  const groups = TEMPLATE_GALLERY_CATEGORIES.map(({ key, ids }) => {
    const items = ids.flatMap((id) => {
      const template = byId.get(id);
      if (!template || assigned.has(id)) return [];
      assigned.add(id);
      return [template];
    });
    return { key, items };
  }).filter((group) => group.items.length > 0);

  // An unclassified future template remains discoverable until it is curated.
  const remaining = templates.filter(({ id }) => !assigned.has(id));
  if (remaining.length) groups.push({ key: 'templateCategoryOther', items: remaining });
  return groups;
}

export function matchesGallerySearch(query: string, fields: readonly string[]): boolean {
  const terms = query.normalize('NFKC').toLowerCase().trim().split(/\s+/u).filter(Boolean);
  const haystack = fields.join(' ').normalize('NFKC').toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

/** Identity of the rendered material, not its template ID or image adjustments. */
export function backgroundIdentity(background: Pick<BackgroundSectionProps, 'backgroundType' | 'paperId' | 'backgroundColor' | 'gradientColor1' | 'gradientColor2' | 'gradientDirection' | 'backgroundImage'> | TemplateBackgroundConfig): string | null {
  switch (background.backgroundType) {
    case 'image': {
      const url = migrateLegacyTemplateBackground(background.backgroundImage);
      return url ? JSON.stringify(['image', url]) : null;
    }
    case 'paper': return JSON.stringify(['paper', getPaperStyle(background.paperId).id]);
    case 'solid': return JSON.stringify(['solid', background.backgroundColor.toLowerCase()]);
    case 'gradient': return JSON.stringify(['gradient', background.gradientDirection, background.gradientColor1.toLowerCase(), background.gradientColor2.toLowerCase()]);
    case 'transparent': return 'transparent';
    default: return null;
  }
}

export function uniqueBackgroundTemplates(templates: readonly EditorTemplateDefinition[]): EditorTemplateDefinition[] {
  const seen = new Set<string>();
  return templates.filter(template => {
    const identity = backgroundIdentity(template.background);
    if (!identity || seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}
