import type { TranslationKey } from '../translations';
import type { TemplateBackgroundConfig } from './background';
import type { FontWeight, PoemLayerStyle, TextAlign, WritingMode } from './typography';
import type { BorderStyle, CustomText, LogoConfig, PositionedElement, SignatureConfig, StampConfig } from './decorations';

export type EditorTemplateId =
  | 'kraft-fiber'
  | 'linen-fabric'
  | 'ink-dyed-paper'
  | 'bamboo-fiber'

  | 'vermilion-paper'
  | 'gold-fleck-paper'
  | 'ivory-silk'
  | 'ivory-fiber'
  | 'green-lined-paper'
  | 'golden-silk'

  | 'ink-wash'
  | 'bluebird-manuscript'
  | 'blue-meadow-manuscript'
  | 'blue-butterfly-manuscript'
  | 'song-floral'
  | 'blue-green-landscape'
  | 'art-nouveau'
  | 'midnight-star-chart'
  | 'botanical-specimen'
  | 'indigo-washi'
  | 'lone-fisherman'
  | 'milky-way'
  | 'tower-reaching-stars'
  | 'chrysanthemum-south-mountain'
  | 'great-river-east'
  | 'willow-breeze'
  | 'grassland-breeze'
  | 'pine-snow'
  | 'sunset-afterglow'
  | 'moonlit-landscape'
  | 'daffodil-lake'
  | 'autumn-forked-path'
  | 'dover-beach'
  | 'tudor-rose'
  | 'feathered-hope'
  | 'midnight-tyger'
  | 'gothic-rose-window'
  | 'greek-laurel'
  | 'old-library'
  | 'olive-branch'
  | 'lavender-sprigs'
  | 'ivy-vines'
  | 'oak-leaves'
  | 'scottish-moor'
  | 'coastal-lighthouse'
  | 'provence-fields'
  | 'new-england-autumn'
  | 'cross-at-dawn'
  | 'good-shepherd'
  | 'dove-and-olive'
  | 'bethlehem-star'
  | 'vine-and-branches'
  | 'resurrection-morning'
  | 'auspicious-clouds'
  | 'pastoral-homestead'
  | 'peach-blossom'
  | 'plum-blossom'
  | 'orchid-grace'
  | 'bamboo-brush'
  | 'chrysanthemum-brush'
  | 'western-pass'
  | 'listening-to-rain'
  | 'xunyang-autumn-moon'
  | 'moonlit-toast'
  | 'qingming-rain'
  | 'lake-pavilion-snow'
  | 'modern-minimal'
  | 'minimal-rice-paper'
  | 'minimal-parchment'
  | 'minimal-mist-cotton'
  | 'minimal-grid-paper'
  | 'minimal-dot-paper'
  | 'minimal-writing-paper'
  | 'minimal-dawn-gradient'
  | 'cyberpunk'
  | 'japanese-magazine'
  | 'mountain-mist-photo'
  | 'ocean-dawn-photo'
  | 'city-night-photo'
  | 'ink-pine-mist-photo'
  | 'colorblock-cyan-magenta'
  | 'postcard-vintage-travel'
  | 'postcard-poetry-minimal'
  | 'postcard-botanical'
  | 'postcard-premium-europe'
  | 'postcard-premium-botanical'
  | 'postcard-premium-letter-collage'
  | 'postcard-premium-seaside'
  | 'graceful-whitespace'
  | 'parchment-scroll'
  | 'wax-sealed-letter'
  | 'illuminated-manuscript'
  | 'bamboo-scroll'
;

export interface TemplateTypographyConfig {
  fontFamily: string;
  fontSize: number;
  /** Optional on disk: legacy artwork defaults to regular 400. */
  fontWeight?: FontWeight;
  textColor: string;
  textAlign: TextAlign;
  writingMode: WritingMode;
  padding: number;
  lineHeight: number;
  letterSpacing: number;
  columns: number;
  columnGap: number;
  textShadowEnabled: boolean;
  textShadowColor: string;
  textShadowBlur: number;
  textShadowOffsetY: number;
  textShadowOffsetX: number;
}

export interface TemplateDecorationsConfig {
  showBorder: boolean;
  borderStyle: BorderStyle;
  borderColor?: string;
  borderWidth?: number;
  showStamp: boolean;
  stamp: StampConfig;
  poemPosition: PositionedElement;
  customTexts: CustomText[];
  logos: LogoConfig[];
  signatures?: SignatureConfig[];
}

export interface EditorTemplateDefinition {
  id: EditorTemplateId;
  nameKey: TranslationKey;
  descriptionKey: TranslationKey;
  seriesKey: TranslationKey;
  usesBackgroundImage?: boolean;
  previewImage?: string;
  accentFrom: string;
  accentTo: string;
  background: TemplateBackgroundConfig;
  typography: TemplateTypographyConfig;
  decorations: TemplateDecorationsConfig;
  poemStyle?: PoemLayerStyle;
}

export interface UserCustomTemplate {
  id: string;
  name: string;
  createdAt: number;
  accentFrom: string;
  accentTo: string;
  background: TemplateBackgroundConfig;
  typography: TemplateTypographyConfig;
  decorations: TemplateDecorationsConfig;
  poemStyle: PoemLayerStyle;
}

export type TemplateReconciliationStatus = 'idle' | 'pending' | 'checking' | 'refreshed' | 'failed';
