import { LEGACY_TEMPLATE_STAMP_FONT } from '../fontOptions';
import { getPaperStyle } from '../paperStyles';
import type { PaperId } from '../paperStyles';
import type { EditorTemplateDefinition } from '../types';

type MinimalTemplate = Pick<EditorTemplateDefinition, 'id' | 'nameKey' | 'descriptionKey' | 'accentFrom' | 'accentTo'> & {
  paperId?: PaperId;
  gradient?: readonly [string, string];
  image?: { background: string; preview: string };
  textColor: string;
  imageBase?: string;
};

function minimalTemplate({ paperId, gradient, image, imageBase, textColor, ...identity }: MinimalTemplate): EditorTemplateDefinition {
  const base = paperId ? getPaperStyle(paperId).base : (imageBase ?? gradient?.[0] ?? '#ffffff');
  return {
    ...identity,
    seriesKey: 'templateSeriesClassic',
    ...(image ? { usesBackgroundImage: true, previewImage: image.preview } : {}),
    background: {
      backgroundType: image ? 'image' : paperId ? 'paper' : 'gradient',
      ...(image ? { backgroundImage: image.background, backgroundSize: 'stretch' as const } : {}),
      paperId,
      backgroundColor: base,
      gradientColor1: gradient?.[0] ?? base,
      gradientColor2: gradient?.[1] ?? base,
      gradientDirection: 'to bottom right',
      bgBrightness: 100,
      bgBlur: 0,
    },
    typography: {
      fontFamily: '"Noto Serif SC", serif',
      fontSize: 34,
      textColor,
      textAlign: 'center',
      writingMode: 'horizontal-tb',
      padding: 100,
      lineHeight: 1.85,
      letterSpacing: 1,
      columns: 1,
      columnGap: 36,
      textShadowEnabled: false,
      textShadowColor: '#000000',
      textShadowBlur: 0,
      textShadowOffsetX: 0,
      textShadowOffsetY: 0,
    },
    decorations: {
      showBorder: false,
      borderStyle: 'solid',
      showStamp: false,
      stamp: {
        text: '清韵', style: 'square', positionX: 84, positionY: 84,
        size: 64, rotation: 0, opacity: 0.7, colorScheme: 'outline',
        fontFamily: LEGACY_TEMPLATE_STAMP_FONT,
      },
      poemPosition: { positionX: 50, positionY: 50 },
      customTexts: [],
      logos: [],
    },
  };
}

export const minimalTemplates: EditorTemplateDefinition[] = [
  minimalTemplate({
    id: 'minimal-rice-paper', nameKey: 'templateMinimalRicePaper', descriptionKey: 'templateMinimalRicePaperDesc',
    imageBase: '#F4EBD9', image: { background: '/template-backgrounds/minimal-rice-paper.webp', preview: '/template-previews/minimal-rice-paper.2c439a21.webp' }, textColor: '#3d4038', accentFrom: '#f4ebd9', accentTo: '#a18864',
  }),
  minimalTemplate({
    id: 'minimal-parchment', nameKey: 'templateMinimalParchment', descriptionKey: 'templateMinimalParchmentDesc',
    imageBase: '#EFE3CE', image: { background: '/template-backgrounds/minimal-parchment.webp', preview: '/template-previews/minimal-parchment.726eaaf3.webp' }, textColor: '#513b2b', accentFrom: '#efe3ce', accentTo: '#a57952',
  }),
  minimalTemplate({
    id: 'minimal-mist-cotton', nameKey: 'templateMinimalMistCotton', descriptionKey: 'templateMinimalMistCottonDesc',
    imageBase: '#E7F0F2', image: { background: '/template-backgrounds/minimal-mist-cotton.webp', preview: '/template-previews/minimal-mist-cotton.4d8d49f1.webp' }, textColor: '#304852', accentFrom: '#e7f0f2', accentTo: '#698e9d',
  }),
  minimalTemplate({
    id: 'minimal-grid-paper', nameKey: 'templateMinimalGridPaper', descriptionKey: 'templateMinimalGridPaperDesc',
    paperId: 'grid', textColor: '#374458', accentFrom: '#fdfbf7', accentTo: '#7182a1',
  }),
  minimalTemplate({
    id: 'minimal-dot-paper', nameKey: 'templateMinimalDotPaper', descriptionKey: 'templateMinimalDotPaperDesc',
    paperId: 'dot', textColor: '#4d453d', accentFrom: '#f8f4e9', accentTo: '#8a8176',
  }),
  minimalTemplate({
    id: 'minimal-writing-paper', nameKey: 'templateMinimalWritingPaper', descriptionKey: 'templateMinimalWritingPaperDesc',
    paperId: 'lined', textColor: '#354657', accentFrom: '#fcfaf4', accentTo: '#7c9ab7',
  }),
  minimalTemplate({
    id: 'minimal-dawn-gradient', nameKey: 'templateMinimalDawnGradient', descriptionKey: 'templateMinimalDawnGradientDesc',
    gradient: ['#f8eee8', '#e8eff2'], textColor: '#3e4651', accentFrom: '#f8eee8', accentTo: '#c0d2da',
  }),
];
