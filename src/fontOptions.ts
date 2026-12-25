import type { Language, TranslationKey } from './translations';
import type { EditorTemplateId } from './types';
import {
  SEAL_FONT_STACK, SMALL_SEAL_FONT_STACK, CNS_SEAL_FONT_STACK,
  CHONGXI_SEAL_FONT_STACK, JINWEN_FONT_STACK, CLERICAL_FONT_STACK,
} from './sealTypography';
import { HANDWRITING_STYLES, handwritingFont, type HandwritingStyle } from './handwritingFont';

export interface FontOption {
  value: string;
  label: string;
}

export const MASA_FONT = '"InkPoem Masa", cursive';
export const BAKUDAI_FONT = '"InkPoem Bakudai", cursive';

const LXGW_WENKAI_FONT = '"LXGW WenKai Screen", "Noto Serif SC", serif';

/**
 * The curated card fonts, in picker order: Chinese (regular faces, then
 * brush calligraphy, then historical scripts), Traditional Chinese, Japanese,
 * Korean, then Latin. Every template default font must stay in this list.
 */
const FONT_OPTIONS: FontOption[] = [
  { value: LXGW_WENKAI_FONT, label: '霞鹜文楷 · 楷体' },
  { value: '"Noto Serif SC", serif', label: '思源宋体 · Noto Serif SC' },
  { value: '"Noto Sans SC", sans-serif', label: '思源黑体 · Noto Sans SC' },
  { value: '"Ma Shan Zheng", cursive', label: '马善政 · 楷书' },
  { value: '"ZCOOL XiaoWei", serif', label: '站酷小薇 · 魏碑' },
  { value: '"Zhi Mang Xing", cursive', label: '志莽行书 · 行书' },
  { value: '"Liu Jian Mao Cao", cursive', label: '刘建毛草 · 草书' },
  { value: MASA_FONT, label: 'Masa Font' },
  { value: BAKUDAI_FONT, label: 'Bakudai Font' },
  { value: CLERICAL_FONT_STACK, label: '教育部隶书 · 隶书（按需加载）' },
  { value: CNS_SEAL_FONT_STACK, label: '全字库说文解字 · 小篆（按需加载）' },
  { value: '"Noto Serif TC", serif', label: '思源宋體 · Noto Serif TC' },
  { value: '"Noto Sans TC", sans-serif', label: '思源黑體 · Noto Sans TC' },
  { value: '"Shippori Mincho", serif', label: 'しっぽり明朝 · Shippori Mincho' },
  { value: '"Noto Sans JP", sans-serif', label: 'Noto Sans JP · ゴシック' },
  { value: '"Zen Kaku Gothic New", sans-serif', label: 'Zen Kaku Gothic New · 角ゴシック' },
  { value: '"Gowun Batang", serif', label: '고운바탕 · Gowun Batang' },
  { value: '"Noto Sans KR", sans-serif', label: 'Noto Sans KR · 고딕' },
  { value: '"Black Han Sans", sans-serif', label: 'Black Han Sans · 디스플레이' },
  { value: '"Cormorant Garamond", serif', label: 'Cormorant Garamond · classic serif' },
  { value: '"Playfair Display", serif', label: 'Playfair Display · editorial serif' },
  { value: '"Lora", serif', label: 'Lora · book serif' },
  { value: '"Spectral", serif', label: 'Spectral · literary serif' },
  { value: '"Source Sans 3", sans-serif', label: 'Source Sans 3 · clean sans' },
  { value: '"Space Mono", monospace', label: 'Space Mono · monospace' },
];

/**
 * Faces removed from the picker because they duplicated a kept face, had poor
 * glyph coverage, were very large, or did not suit poetry. Saved works and
 * shared links that use them still load and render them; the picker shows
 * them by name only while they are the current choice.
 */
const RETIRED_FONT_OPTIONS: FontOption[] = [
  { value: '"Long Cang", cursive', label: 'Long Cang · 行草' },
  { value: '"ZCOOL KuaiLe", cursive', label: '站酷快乐体' },
  { value: '"ZCOOL QingKe HuangYou", cursive', label: '站酷庆科黄油体' },
  { value: JINWEN_FONT_STACK, label: 'Chine-Culture · 金文' },
  { value: CHONGXI_SEAL_FONT_STACK, label: '崇羲篆体' },
  { value: SEAL_FONT_STACK, label: '敬峰中山王篆 · 战国篆书' },
  { value: SMALL_SEAL_FONT_STACK, label: '霞鹜篆书 · 小篆' },
  { value: '"Noto Serif JP", serif', label: 'Noto Serif JP · 明朝' },
  { value: '"Noto Serif KR", serif', label: 'Noto Serif KR · 명조' },
  { value: 'monospace', label: 'Generic Monospace' },
  { value: 'system-ui, sans-serif', label: 'System UI' },
];

const LANGUAGE_DEFAULT_FONTS: Record<Language, string> = {
  en: '"Playfair Display", serif',
  'zh-CN': LXGW_WENKAI_FONT,
  'zh-TW': '"Noto Serif TC", serif',
  ja: '"Shippori Mincho", serif',
  ko: '"Gowun Batang", serif',
  es: '"Lora", serif',
  fr: '"Cormorant Garamond", serif',
  de: '"Spectral", serif',
};

const CHINESE_CALLIGRAPHY_FONTS = [
  '"Ma Shan Zheng", cursive',
  '"ZCOOL XiaoWei", serif',
  '"Zhi Mang Xing", cursive',
  '"Liu Jian Mao Cao", cursive',
  MASA_FONT, BAKUDAI_FONT,
  CLERICAL_FONT_STACK, CNS_SEAL_FONT_STACK,
];

const LATIN_FONTS = [
  '"Cormorant Garamond", serif',
  '"Playfair Display", serif',
  '"Lora", serif',
  '"Spectral", serif',
  '"Source Sans 3", sans-serif',
];

/** Listed in display order; each language's default comes first. */
const LANGUAGE_RECOMMENDED_FONTS: Record<Language, string[]> = {
  'zh-CN': [LXGW_WENKAI_FONT, '"Noto Serif SC", serif', '"Noto Sans SC", sans-serif', ...CHINESE_CALLIGRAPHY_FONTS],
  'zh-TW': ['"Noto Serif TC", serif', '"Noto Sans TC", sans-serif', ...CHINESE_CALLIGRAPHY_FONTS],
  ja: ['"Shippori Mincho", serif', '"Noto Sans JP", sans-serif', '"Zen Kaku Gothic New", sans-serif'],
  ko: ['"Gowun Batang", serif', '"Noto Sans KR", sans-serif', '"Black Han Sans", sans-serif'],
  en: ['"Playfair Display", serif', ...LATIN_FONTS.filter((font) => font !== '"Playfair Display", serif')],
  es: ['"Lora", serif', ...LATIN_FONTS.filter((font) => font !== '"Lora", serif')],
  fr: [...LATIN_FONTS],
  de: ['"Spectral", serif', ...LATIN_FONTS.filter((font) => font !== '"Spectral", serif')],
};

const ILLUSTRATED_SERIF_FONTS: Record<Language, string> = {
  en: '"Cormorant Garamond", serif',
  'zh-CN': '"Noto Serif SC", serif',
  'zh-TW': '"Noto Serif TC", serif',
  ja: '"Shippori Mincho", serif',
  ko: '"Gowun Batang", serif',
  es: '"Lora", serif',
  fr: '"Cormorant Garamond", serif',
  de: '"Spectral", serif',
};

const TEMPLATE_FONTS: Record<EditorTemplateId, Record<Language, string>> = {
  'kraft-fiber': ILLUSTRATED_SERIF_FONTS,
  'linen-fabric': ILLUSTRATED_SERIF_FONTS,
  'ink-dyed-paper': ILLUSTRATED_SERIF_FONTS,
  'bamboo-fiber': ILLUSTRATED_SERIF_FONTS,

  'vermilion-paper': ILLUSTRATED_SERIF_FONTS,
  'gold-fleck-paper': ILLUSTRATED_SERIF_FONTS,
  'ivory-silk': ILLUSTRATED_SERIF_FONTS,
  'ivory-fiber': ILLUSTRATED_SERIF_FONTS,
  'green-lined-paper': ILLUSTRATED_SERIF_FONTS,
  'golden-silk': ILLUSTRATED_SERIF_FONTS,

  'minimal-rice-paper': ILLUSTRATED_SERIF_FONTS,
  'minimal-parchment': ILLUSTRATED_SERIF_FONTS,
  'minimal-mist-cotton': ILLUSTRATED_SERIF_FONTS,
  'minimal-grid-paper': ILLUSTRATED_SERIF_FONTS,
  'minimal-dot-paper': ILLUSTRATED_SERIF_FONTS,
  'minimal-writing-paper': ILLUSTRATED_SERIF_FONTS,
  'minimal-dawn-gradient': ILLUSTRATED_SERIF_FONTS,
  'bluebird-manuscript': ILLUSTRATED_SERIF_FONTS,
  'postcard-vintage-travel': ILLUSTRATED_SERIF_FONTS,
  'postcard-poetry-minimal': ILLUSTRATED_SERIF_FONTS,
  'postcard-botanical': ILLUSTRATED_SERIF_FONTS,
  'postcard-premium-europe': ILLUSTRATED_SERIF_FONTS,
  'postcard-premium-botanical': ILLUSTRATED_SERIF_FONTS,
  'postcard-premium-letter-collage': ILLUSTRATED_SERIF_FONTS,
  'postcard-premium-seaside': ILLUSTRATED_SERIF_FONTS,
  'blue-meadow-manuscript': ILLUSTRATED_SERIF_FONTS,
  'blue-butterfly-manuscript': ILLUSTRATED_SERIF_FONTS,
  'song-floral': ILLUSTRATED_SERIF_FONTS,
  'blue-green-landscape': ILLUSTRATED_SERIF_FONTS,
  'art-nouveau': ILLUSTRATED_SERIF_FONTS,
  'midnight-star-chart': ILLUSTRATED_SERIF_FONTS,
  'botanical-specimen': ILLUSTRATED_SERIF_FONTS,
  'indigo-washi': ILLUSTRATED_SERIF_FONTS,
  'lone-fisherman': ILLUSTRATED_SERIF_FONTS,
  'milky-way': ILLUSTRATED_SERIF_FONTS,
  'tower-reaching-stars': ILLUSTRATED_SERIF_FONTS,
  'chrysanthemum-south-mountain': ILLUSTRATED_SERIF_FONTS,
  'great-river-east': ILLUSTRATED_SERIF_FONTS,
  'willow-breeze': ILLUSTRATED_SERIF_FONTS,
  'grassland-breeze': ILLUSTRATED_SERIF_FONTS,
  'pine-snow': ILLUSTRATED_SERIF_FONTS,
  'sunset-afterglow': ILLUSTRATED_SERIF_FONTS,
  'moonlit-landscape': ILLUSTRATED_SERIF_FONTS,
  'daffodil-lake': ILLUSTRATED_SERIF_FONTS,
  'autumn-forked-path': ILLUSTRATED_SERIF_FONTS,
  'dover-beach': ILLUSTRATED_SERIF_FONTS,
  'tudor-rose': ILLUSTRATED_SERIF_FONTS,
  'feathered-hope': ILLUSTRATED_SERIF_FONTS,
  'midnight-tyger': ILLUSTRATED_SERIF_FONTS,
  'gothic-rose-window': ILLUSTRATED_SERIF_FONTS,
  'greek-laurel': ILLUSTRATED_SERIF_FONTS,
  'old-library': ILLUSTRATED_SERIF_FONTS,
  'olive-branch': ILLUSTRATED_SERIF_FONTS,
  'lavender-sprigs': ILLUSTRATED_SERIF_FONTS,
  'ivy-vines': ILLUSTRATED_SERIF_FONTS,
  'oak-leaves': ILLUSTRATED_SERIF_FONTS,
  'scottish-moor': ILLUSTRATED_SERIF_FONTS,
  'coastal-lighthouse': ILLUSTRATED_SERIF_FONTS,
  'provence-fields': ILLUSTRATED_SERIF_FONTS,
  'new-england-autumn': ILLUSTRATED_SERIF_FONTS,
  'cross-at-dawn': ILLUSTRATED_SERIF_FONTS,
  'good-shepherd': ILLUSTRATED_SERIF_FONTS,
  'dove-and-olive': ILLUSTRATED_SERIF_FONTS,
  'bethlehem-star': ILLUSTRATED_SERIF_FONTS,
  'vine-and-branches': ILLUSTRATED_SERIF_FONTS,
  'resurrection-morning': ILLUSTRATED_SERIF_FONTS,
  'auspicious-clouds': ILLUSTRATED_SERIF_FONTS,
  'pastoral-homestead': ILLUSTRATED_SERIF_FONTS,
  'peach-blossom': ILLUSTRATED_SERIF_FONTS,
  'plum-blossom': ILLUSTRATED_SERIF_FONTS,
  'orchid-grace': ILLUSTRATED_SERIF_FONTS,
  'bamboo-brush': ILLUSTRATED_SERIF_FONTS,
  'chrysanthemum-brush': ILLUSTRATED_SERIF_FONTS,
  'western-pass': ILLUSTRATED_SERIF_FONTS,
  'listening-to-rain': ILLUSTRATED_SERIF_FONTS,
  'xunyang-autumn-moon': ILLUSTRATED_SERIF_FONTS,
  'moonlit-toast': ILLUSTRATED_SERIF_FONTS,
  'qingming-rain': ILLUSTRATED_SERIF_FONTS,
  'lake-pavilion-snow': ILLUSTRATED_SERIF_FONTS,
  'ink-wash': {
    en: '"Cormorant Garamond", serif',
    'zh-CN': '"LXGW WenKai Screen", "Noto Serif SC", serif',
    'zh-TW': '"Noto Serif TC", serif',
    ja: '"Shippori Mincho", serif',
    ko: '"Gowun Batang", serif',
    es: '"Lora", serif',
    fr: '"Cormorant Garamond", serif',
    de: '"Spectral", serif',
  },
  'graceful-whitespace': {
    en: '"Cormorant Garamond", serif',
    'zh-CN': '"Noto Serif SC", serif',
    'zh-TW': '"Noto Serif TC", serif',
    ja: '"Shippori Mincho", serif',
    ko: '"Gowun Batang", serif',
    es: '"Lora", serif',
    fr: '"Cormorant Garamond", serif',
    de: '"Spectral", serif',
  },
  'modern-minimal': {
    en: '"Source Sans 3", sans-serif',
    'zh-CN': '"Noto Sans SC", sans-serif',
    'zh-TW': '"Noto Sans TC", sans-serif',
    ja: '"Noto Sans JP", sans-serif',
    ko: '"Noto Sans KR", sans-serif',
    es: '"Source Sans 3", sans-serif',
    fr: '"Source Sans 3", sans-serif',
    de: '"Source Sans 3", sans-serif',
  },
  cyberpunk: {
    en: '"Space Mono", monospace',
    'zh-CN': '"Noto Sans SC", sans-serif',
    'zh-TW': '"Noto Sans TC", sans-serif',
    ja: '"Zen Kaku Gothic New", sans-serif',
    ko: '"Black Han Sans", sans-serif',
    es: '"Space Mono", monospace',
    fr: '"Space Mono", monospace',
    de: '"Space Mono", monospace',
  },
  'japanese-magazine': {
    en: '"Source Sans 3", sans-serif',
    'zh-CN': '"Noto Sans SC", sans-serif',
    'zh-TW': '"Noto Sans TC", sans-serif',
    ja: '"Noto Sans JP", sans-serif',
    ko: '"Noto Sans KR", sans-serif',
    es: '"Source Sans 3", sans-serif',
    fr: '"Source Sans 3", sans-serif',
    de: '"Source Sans 3", sans-serif',
  },
  'mountain-mist-photo': {
    en: '"Playfair Display", serif',
    'zh-CN': '"Noto Serif SC", serif',
    'zh-TW': '"Noto Serif TC", serif',
    ja: '"Shippori Mincho", serif',
    ko: '"Gowun Batang", serif',
    es: '"Lora", serif',
    fr: '"Cormorant Garamond", serif',
    de: '"Spectral", serif',
  },
  'ocean-dawn-photo': {
    en: '"Source Sans 3", sans-serif',
    'zh-CN': '"Noto Sans SC", sans-serif',
    'zh-TW': '"Noto Sans TC", sans-serif',
    ja: '"Noto Sans JP", sans-serif',
    ko: '"Noto Sans KR", sans-serif',
    es: '"Source Sans 3", sans-serif',
    fr: '"Source Sans 3", sans-serif',
    de: '"Source Sans 3", sans-serif',
  },
  'city-night-photo': {
    en: '"Space Mono", monospace',
    'zh-CN': '"Noto Sans SC", sans-serif',
    'zh-TW': '"Noto Sans TC", sans-serif',
    ja: '"Zen Kaku Gothic New", sans-serif',
    ko: '"Black Han Sans", sans-serif',
    es: '"Space Mono", monospace',
    fr: '"Space Mono", monospace',
    de: '"Space Mono", monospace',
  },
  'ink-pine-mist-photo': {
    en: '"Playfair Display", serif',
    'zh-CN': '"Noto Serif SC", serif',
    'zh-TW': '"Noto Serif TC", serif',
    ja: '"Shippori Mincho", serif',
    ko: '"Gowun Batang", serif',
    es: '"Lora", serif',
    fr: '"Cormorant Garamond", serif',
    de: '"Spectral", serif',
  },
  'colorblock-cyan-magenta': {
    en: '"Source Sans 3", sans-serif',
    'zh-CN': '"Noto Sans SC", sans-serif',
    'zh-TW': '"Noto Sans TC", sans-serif',
    ja: '"Noto Sans JP", sans-serif',
    ko: '"Noto Sans KR", sans-serif',
    es: '"Source Sans 3", sans-serif',
    fr: '"Source Sans 3", sans-serif',
    de: '"Source Sans 3", sans-serif',
  },
  'parchment-scroll': {
    en: '"Cormorant Garamond", serif',
    'zh-CN': '"Noto Serif SC", serif',
    'zh-TW': '"Noto Serif TC", serif',
    ja: '"Shippori Mincho", serif',
    ko: '"Gowun Batang", serif',
    es: '"Lora", serif',
    fr: '"Cormorant Garamond", serif',
    de: '"Spectral", serif',
  },
  'wax-sealed-letter': {
    en: '"Cormorant Garamond", serif',
    'zh-CN': '"Noto Serif SC", serif',
    'zh-TW': '"Noto Serif TC", serif',
    ja: '"Shippori Mincho", serif',
    ko: '"Gowun Batang", serif',
    es: '"Lora", serif',
    fr: '"Cormorant Garamond", serif',
    de: '"Spectral", serif',
  },
  'illuminated-manuscript': {
    en: '"Playfair Display", serif',
    'zh-CN': '"Noto Serif SC", serif',
    'zh-TW': '"Noto Serif TC", serif',
    ja: '"Shippori Mincho", serif',
    ko: '"Gowun Batang", serif',
    es: '"Lora", serif',
    fr: '"Cormorant Garamond", serif',
    de: '"Spectral", serif',
  },
  'bamboo-scroll': {
    en: '"Cormorant Garamond", serif',
    'zh-CN': '"LXGW WenKai Screen", "Noto Serif SC", serif',
    'zh-TW': '"Noto Serif TC", serif',
    ja: '"Shippori Mincho", serif',
    ko: '"Gowun Batang", serif',
    es: '"Lora", serif',
    fr: '"Cormorant Garamond", serif',
    de: '"Spectral", serif',
  },
};

export interface StampFontOption {
  value: string;
  label: string;
  cjkOnly: boolean;
}

/** The curated stamp faces: seal scripts first, then two brush styles for modern seals. */
export const STAMP_FONT_OPTIONS: StampFontOption[] = [
  { value: CNS_SEAL_FONT_STACK, label: '推荐 · 全字库说文解字（小篆）', cjkOnly: true },
  { value: CLERICAL_FONT_STACK, label: '教育部隶书 · 汉印风格', cjkOnly: true },
  { value: JINWEN_FONT_STACK, label: 'Chine-Culture 金文 · 青铜文字', cjkOnly: true },
  { value: CHONGXI_SEAL_FONT_STACK, label: '崇羲篆体 · 扩展小篆（字多，文件较大）', cjkOnly: true },
  { value: '"Ma Shan Zheng", cursive', label: '马善政 · 楷书', cjkOnly: true },
  { value: '"Zhi Mang Xing", cursive', label: '志莽行书 · 行书', cjkOnly: true },
];

/**
 * Stamp faces removed from the picker (limited glyph coverage, or brush styles
 * rarely used on seals). Saved seals keep and render them; the picker shows
 * them by name only while they are selected.
 */
const RETIRED_STAMP_FONT_OPTIONS: StampFontOption[] = [
  { value: SEAL_FONT_STACK, label: '敬峰中山王篆 · 战国篆书（有限字库）', cjkOnly: true },
  { value: SMALL_SEAL_FONT_STACK, label: '霞鹜篆书 · 小篆（试验字库，缺字较多）', cjkOnly: true },
  { value: '"ZCOOL XiaoWei", serif', label: '站酷小薇 · 魏碑', cjkOnly: true },
  { value: '"Liu Jian Mao Cao", cursive', label: '刘建毛草 · 草书', cjkOnly: true },
  { value: '"Long Cang", cursive', label: 'Long Cang · 行草', cjkOnly: true },
];

/** Same as `getUnlistedFontOption`, for the stamp font picker. */
export function getUnlistedStampFontOption(value: string | undefined): StampFontOption | null {
  if (!value || STAMP_FONT_OPTIONS.some((option) => option.value === value)) return null;
  const retired = RETIRED_STAMP_FONT_OPTIONS.find((option) => option.value === value);
  if (retired) return retired;
  const family = value.split(',')[0]?.trim().replace(/^["']|["']$/g, '') || value;
  return { value, label: family, cjkOnly: false };
}

/** Used only when creating a new stamp; saved artwork and templates retain their own faces. */
export const DEFAULT_STAMP_FONT = CNS_SEAL_FONT_STACK;

/** Stable face for built-in templates authored before historical seal fonts were added. */
export const LEGACY_TEMPLATE_STAMP_FONT = '"Ma Shan Zheng", cursive';

export function getDefaultFontForLanguage(language: Language) {
  return LANGUAGE_DEFAULT_FONTS[language];
}

export function getRecommendedFontOptions(language: Language) {
  return LANGUAGE_RECOMMENDED_FONTS[language]
    .map((value) => FONT_OPTIONS.find((option) => option.value === value))
    .filter((option): option is FontOption => Boolean(option));
}

const HANDWRITING_STYLE_NAMES: Record<HandwritingStyle, TranslationKey> = {
  junyi: 'handwritingJunyi', shoujin: 'handwritingShoujin', xionghou: 'handwritingXionghou', xianjun: 'handwritingXianjun',
  fangzhuo: 'handwritingFangzhuo', diedang: 'handwritingDiedang', pumao: 'handwritingPumao', xiaokai: 'handwritingXiaokai',
};

/**
 * The "手写" mode, one option for each 书风, offered for the poem only (the
 * card font and the title, body and author fonts) and listed in its own group
 * above the fonts: it is not a font, so it is kept out of the curated list.
 */
export const HANDWRITING_OPTIONS: ReadonlyArray<{ value: string; style: HandwritingStyle; nameKey: TranslationKey }> =
  HANDWRITING_STYLES.map((style) => ({ value: handwritingFont(style), style, nameKey: HANDWRITING_STYLE_NAMES[style] }));

/** Shared by the global card font picker and independently styled text boxes. */
export function getAllFontOptions(): readonly FontOption[] {
  return FONT_OPTIONS;
}

export function getOtherFontOptions(language: Language) {
  const recommendedFonts = new Set(LANGUAGE_RECOMMENDED_FONTS[language]);

  return FONT_OPTIONS.filter((option) => !recommendedFonts.has(option.value));
}

/**
 * A font a saved work uses that the picker no longer lists, so the select can
 * keep showing it instead of silently displaying another face.
 */
export function getUnlistedFontOption(value: string | undefined): FontOption | null {
  if (!value || HANDWRITING_OPTIONS.some((option) => option.value === value) || FONT_OPTIONS.some((option) => option.value === value)) return null;
  const retired = RETIRED_FONT_OPTIONS.find((option) => option.value === value);
  if (retired) return retired;
  const family = value.split(',')[0]?.trim().replace(/^["']|["']$/g, '') || value;
  return { value, label: family };
}

export function getTemplateFontForLanguage(templateId: EditorTemplateId, language: Language) {
  return TEMPLATE_FONTS[templateId][language];
}

export function isCjkLanguage(language: Language): boolean {
  return language === 'zh-CN' || language === 'zh-TW' || language === 'ja' || language === 'ko';
}
