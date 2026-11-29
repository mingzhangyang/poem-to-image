import { LEGACY_TEMPLATE_STAMP_FONT } from '../fontOptions';
import manifest from '../ornaments/manifest.json';
import type { EditorTemplateDefinition, LogoConfig } from '../types';

function ornament(ornamentId: string, positionX: number, positionY: number, size: number, opacity: number, zIndex: number): LogoConfig {
  const item = manifest.find(entry => entry.id === ornamentId);
  if (!item) throw new Error('Missing Xunyang ornament: ' + ornamentId);
  return { id: 'xunyang-' + ornamentId, ornamentId, imageUrl: item.file, positionX, positionY, size, opacity, rotation: 0, aboveText: false, zIndex };
}

// Moonlit river paper with four independent, reusable ornament layers.
export const xunyangAutumnMoonTemplates: EditorTemplateDefinition[] = [{
  id: 'xunyang-autumn-moon',
  nameKey: 'templateXunyangAutumnMoon',
  descriptionKey: 'templateXunyangAutumnMoonDesc',
  seriesKey: 'templateSeriesPoeticScenes',
  usesBackgroundImage: true,
  previewImage: '/template-previews/xunyang-autumn-moon.26e4500b.svg',
  accentFrom: '#d2b99b',
  accentTo: '#536f76',
  background: {
    backgroundType: 'image', backgroundColor: '#e7e7d9',
    gradientColor1: '#c7d1cf', gradientColor2: '#aebfbd', gradientDirection: 'to bottom',
    backgroundImage: '/template-backgrounds/xunyang-autumn-moon.svg',
    backgroundImageSource: 'template', backgroundSize: 'stretch', backgroundPosition: 'center',
    bgBrightness: 100, bgBlur: 0,
  },
  typography: {
    fontFamily: '"Noto Serif SC", serif', fontSize: 28, textColor: '#243d42',
    textAlign: 'center', writingMode: 'horizontal-tb', padding: 130,
    lineHeight: 1.65, letterSpacing: 1, columns: 1, columnGap: 28,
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
    logos: [
      ornament('maple-leaf', 1, 0, 170, 0.92, 0),
      ornament('full-moon', 99, 0, 154, 0.98, 1),
      ornament('fishing-boat', 85, 99, 250, 0.92, 2),
      ornament('silvergrass', 3, 99, 260, 0.94, 3),
    ],
  },
}];
