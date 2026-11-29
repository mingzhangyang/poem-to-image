import { LEGACY_TEMPLATE_STAMP_FONT } from '../fontOptions';
import type { EditorTemplateDefinition } from '../types';

// Complete moonlit river artwork; text and optional ornaments stay editable.
export const xunyangAutumnMoonTemplates: EditorTemplateDefinition[] = [{
  id: 'xunyang-autumn-moon',
  nameKey: 'templateXunyangAutumnMoon',
  descriptionKey: 'templateXunyangAutumnMoonDesc',
  seriesKey: 'templateSeriesPoeticScenes',
  usesBackgroundImage: true,
  previewImage: '/template-previews/xunyang-autumn-moon.d4108b80.webp',
  accentFrom: '#d2b99b',
  accentTo: '#536f76',
  background: {
    backgroundType: 'image', backgroundColor: '#e7e7d9',
    gradientColor1: '#c7d1cf', gradientColor2: '#aebfbd', gradientDirection: 'to bottom',
    backgroundImage: '/template-backgrounds/xunyang-autumn-moon.webp',
    backgroundImageSource: 'template', backgroundSize: 'stretch', backgroundPosition: 'center',
    bgBrightness: 100, bgBlur: 0,
  },
  typography: {
    fontFamily: '"Noto Serif SC", serif', fontSize: 28, textColor: '#243d42',
    textAlign: 'center', writingMode: 'vertical-rl', padding: 90,
    lineHeight: 1, letterSpacing: 0, columns: 1, columnGap: 12,
    textShadowEnabled: false, textShadowColor: '#f3eee0', textShadowBlur: 0,
    textShadowOffsetX: 0, textShadowOffsetY: 0,
  },
  decorations: {
    showBorder: false, borderStyle: 'solid', borderColor: '#82938c', borderWidth: 2,
    showStamp: false,
    stamp: { text: '秋月', style: 'square', positionX: 88, positionY: 86, size: 56,
      rotation: 0, opacity: 0.75, colorScheme: 'outline', fontFamily: LEGACY_TEMPLATE_STAMP_FONT },
    poemPosition: { positionX: 50, positionY: 46 },
    customTexts: [],
    logos: [],
  },
}];
