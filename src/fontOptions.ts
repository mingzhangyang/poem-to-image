import type { Language } from './translations';
import type { EditorTemplateId } from './types';
import {
  SEAL_FONT_STACK, SMALL_SEAL_FONT_STACK, CNS_SEAL_FONT_STACK,
  CHONGXI_SEAL_FONT_STACK, JINWEN_FONT_STACK, CLERICAL_FONT_STACK,
} from './sealTypography';

export interface FontOption {
  value: string;
  label: string;
}

export const MASA_FONT = '"InkPoem Masa", cursive';
export const BAKUDAI_FONT = '"InkPoem Bakudai", cursive';

const FONT_OPTIONS: FontOption[] = [
  { value: MASA_FONT, label: 'Masa Font' },
  { value: BAKUDAI_FONT, label: 'Bakudai Font' },
  { value: CNS_SEAL_FONT_STACK, label: '全字库说文解字 · 小篆（按需加载）' },
  { value: CLERICAL_FONT_STACK, label: '教育部隶书（按需加载）' },
  { value: JINWEN_FONT_STACK, label: 'Chine-Culture · 金文（按需加载）' },
  { value: CHONGXI_SEAL_FONT_STACK, label: '崇羲篆体（按需加载）' },
  { value: SEAL_FONT_STACK, label: '敬峰中山王篆 · 战国篆书' },
  { value: SMALL_SEAL_FONT_STACK, label: '霞鹜篆书 · 小篆' },
  { value: '"LXGW WenKai Screen", "Noto Serif SC", serif', label: '霞鹜文楷 (清晰手写 · 本地字体)' },
  { value: '"ZCOOL KuaiLe", cursive', label: '站酷快乐体 (趣味手写 · 本地字体)' },
  { value: '"Noto Serif SC", serif', label: 'Noto Serif SC (中文衬线)' },
  { value: '"Noto Sans SC", sans-serif', label: 'Noto Sans SC (中文黑体)' },
  { value: '"ZCOOL XiaoWei", serif', label: 'ZCOOL XiaoWei (小魏碑)' },
  { value: '"Ma Shan Zheng", cursive', label: 'Ma Shan Zheng (手写楷体)' },
  { value: '"Zhi Mang Xing", cursive', label: 'Zhi Mang Xing (手写行书)' },
  { value: '"Liu Jian Mao Cao", cursive', label: 'Liu Jian Mao Cao (手写草书)' },
  { value: '"Long Cang", cursive', label: 'Long Cang (行草)' },
  { value: '"ZCOOL QingKe HuangYou", cursive', label: 'ZCOOL QingKe HuangYou (黄油体)' },
  { value: '"Noto Serif TC", serif', label: 'Noto Serif TC (繁中衬线)' },
  { value: '"Noto Sans TC", sans-serif', label: 'Noto Sans TC (繁中黑体)' },
  { value: '"Noto Serif JP", serif', label: 'Noto Serif JP (和文明朝)' },
  { value: '"Noto Sans JP", sans-serif', label: 'Noto Sans JP (和文ゴシック)' },
  { value: '"Shippori Mincho", serif', label: 'Shippori Mincho (日系明朝)' },
  { value: '"Zen Kaku Gothic New", sans-serif', label: 'Zen Kaku Gothic New (角ゴシック)' },
  { value: '"Noto Serif KR", serif', label: 'Noto Serif KR (한글 명조)' },
  { value: '"Noto Sans KR", sans-serif', label: 'Noto Sans KR (한글 고딕)' },
  { value: '"Gowun Batang", serif', label: 'Gowun Batang (한글 바탕)' },
  { value: '"Black Han Sans", sans-serif', label: 'Black Han Sans (한글 디스플레이)' },
  { value: '"Playfair Display", serif', label: 'Playfair Display (editorial serif)' },
  { value: '"Lora", serif', label: 'Lora (book serif)' },
  { value: '"Cormorant Garamond", serif', label: 'Cormorant Garamond (classic serif)' },
  { value: '"Spectral", serif', label: 'Spectral (literary serif)' },
  { value: '"Source Sans 3", sans-serif', label: 'Source Sans 3 (clean sans)' },
  { value: '"Space Mono", monospace', label: 'Space Mono (monospace)' },
  { value: 'monospace', label: 'Generic Monospace' },
  { value: 'system-ui, sans-serif', label: 'System UI (fallback)' },
];

const LANGUAGE_DEFAULT_FONTS: Record<Language, string> = {
  en: '"Playfair Display", serif',
  'zh-CN': '"LXGW WenKai Screen", "Noto Serif SC", serif',
  'zh-TW': '"Noto Serif TC", serif',
  ja: '"Shippori Mincho", serif',
  ko: '"Gowun Batang", serif',
  es: '"Lora", serif',
  fr: '"Cormorant Garamond", serif',
  de: '"Spectral", serif',
};

const LANGUAGE_RECOMMENDED_FONTS: Record<Language, string[]> = {
  en: [
    '"Playfair Display", serif',
    '"Source Sans 3", sans-serif',
    '"Cormorant Garamond", serif',
    '"Space Mono", monospace',
  ],
  'zh-CN': [
    MASA_FONT, BAKUDAI_FONT,
    CNS_SEAL_FONT_STACK, CLERICAL_FONT_STACK, JINWEN_FONT_STACK, CHONGXI_SEAL_FONT_STACK,
    '"LXGW WenKai Screen", "Noto Serif SC", serif',
    '"ZCOOL KuaiLe", cursive',
    '"Noto Serif SC", serif',
    '"Noto Sans SC", sans-serif',
    '"ZCOOL XiaoWei", serif',
    '"Ma Shan Zheng", cursive',
    '"Zhi Mang Xing", cursive',
    '"ZCOOL QingKe HuangYou", cursive',
  ],
  'zh-TW': [
    MASA_FONT, BAKUDAI_FONT,
    CNS_SEAL_FONT_STACK, CLERICAL_FONT_STACK, JINWEN_FONT_STACK, CHONGXI_SEAL_FONT_STACK,
    '"Noto Serif TC", serif',
    '"Noto Sans TC", sans-serif',
    '"Noto Serif SC", serif',
    '"Ma Shan Zheng", cursive',
    '"ZCOOL XiaoWei", serif',
  ],
  ja: [
    '"Shippori Mincho", serif',
    '"Noto Serif JP", serif',
    '"Noto Sans JP", sans-serif',
    '"Zen Kaku Gothic New", sans-serif',
  ],
  ko: [
    '"Gowun Batang", serif',
    '"Noto Serif KR", serif',
    '"Noto Sans KR", sans-serif',
    '"Black Han Sans", sans-serif',
  ],
  es: [
    '"Lora", serif',
    '"Source Sans 3", sans-serif',
    '"Playfair Display", serif',
    '"Space Mono", monospace',
  ],
  fr: [
    '"Cormorant Garamond", serif',
    '"Source Sans 3", sans-serif',
    '"Playfair Display", serif',
    '"Space Mono", monospace',
  ],
  de: [
    '"Spectral", serif',
    '"Source Sans 3", sans-serif',
    '"Playfair Display", serif',
    '"Space Mono", monospace',
  ],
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

export const STAMP_FONT_OPTIONS: StampFontOption[] = [
  { value: CNS_SEAL_FONT_STACK, label: '推荐 · 全字库说文解字（小篆）', cjkOnly: true },
  { value: CLERICAL_FONT_STACK, label: '教育部隶书 · 汉印风格', cjkOnly: true },
  { value: JINWEN_FONT_STACK, label: 'Chine-Culture 金文 · 青铜文字', cjkOnly: true },
  { value: CHONGXI_SEAL_FONT_STACK, label: '崇羲篆体 · 扩展小篆（较大文件）', cjkOnly: true },
  { value: SEAL_FONT_STACK, label: '敬峰中山王篆 · 战国篆书（有限字库）', cjkOnly: true },
  { value: SMALL_SEAL_FONT_STACK, label: '霞鹜篆书 · 小篆（试验字库，缺字较多）', cjkOnly: true },
  { value: '"Ma Shan Zheng", cursive', label: 'Ma Shan Zheng (楷书)', cjkOnly: true },
  { value: '"ZCOOL XiaoWei", serif', label: 'ZCOOL XiaoWei (魏碑)', cjkOnly: true },
  { value: '"Zhi Mang Xing", cursive', label: 'Zhi Mang Xing (行书)', cjkOnly: true },
  { value: '"Liu Jian Mao Cao", cursive', label: 'Liu Jian Mao Cao (草书)', cjkOnly: true },
  { value: '"Long Cang", cursive', label: 'Long Cang (行草)', cjkOnly: true },
];

/** Used only when creating a new stamp; saved artwork and templates retain their own faces. */
export const DEFAULT_STAMP_FONT = CNS_SEAL_FONT_STACK;

/** Stable face for built-in templates authored before historical seal fonts were added. */
export const LEGACY_TEMPLATE_STAMP_FONT = '"Ma Shan Zheng", cursive';

export function getDefaultFontForLanguage(language: Language) {
  return LANGUAGE_DEFAULT_FONTS[language];
}

export function getRecommendedFontOptions(language: Language) {
  const recommendedFonts = new Set(LANGUAGE_RECOMMENDED_FONTS[language]);

  return FONT_OPTIONS.filter((option) => recommendedFonts.has(option.value));
}

/** Shared by the global card font picker and independently styled text boxes. */
export function getAllFontOptions(): readonly FontOption[] {
  return FONT_OPTIONS;
}

export function getOtherFontOptions(language: Language) {
  const recommendedFonts = new Set(LANGUAGE_RECOMMENDED_FONTS[language]);

  return FONT_OPTIONS.filter((option) => !recommendedFonts.has(option.value));
}

export function getTemplateFontForLanguage(templateId: EditorTemplateId, language: Language) {
  return TEMPLATE_FONTS[templateId][language];
}

export function isCjkLanguage(language: Language): boolean {
  return language === 'zh-CN' || language === 'zh-TW' || language === 'ja' || language === 'ko';
}
