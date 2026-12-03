import { LEGACY_TEMPLATE_STAMP_FONT } from '../fontOptions';
import type { EditorTemplateDefinition, EditorTemplateId } from '../types';

type LandscapeSceneOptions = Pick<EditorTemplateDefinition, 'nameKey' | 'descriptionKey' | 'previewImage' | 'accentFrom' | 'accentTo'> & {
  id: EditorTemplateId;
  paperColor: string;
  inkColor: string;
  poemX: number;
  poemY: number;
};

// User-provided 16:9 artworks. Like Xunyang Autumn Moon, the whole picture is
// stretched over the canvas so the figures and moon are never cropped away,
// and gallery thumbnails are shown uncropped (see `landscape-artwork-ids.ts`).
function landscapeScene(options: LandscapeSceneOptions): EditorTemplateDefinition {
  const { id, nameKey, descriptionKey, previewImage, accentFrom, accentTo, paperColor, inkColor, poemX, poemY } = options;
  return {
    id, nameKey, descriptionKey, previewImage, accentFrom, accentTo,
    seriesKey: 'templateSeriesPoeticScenes',
    usesBackgroundImage: true,
    background: {
      backgroundType: 'image', backgroundColor: paperColor,
      gradientColor1: paperColor, gradientColor2: paperColor, gradientDirection: 'to bottom',
      backgroundImage: `/template-backgrounds/${id}.webp`, backgroundImageSource: 'template',
      backgroundSize: 'stretch', backgroundPosition: 'center', bgBrightness: 100, bgBlur: 0,
    },
    typography: {
      fontFamily: '"Cormorant Garamond", serif', fontSize: 34, textColor: inkColor,
      textAlign: 'center', writingMode: 'horizontal-tb', padding: 100,
      lineHeight: 1.8, letterSpacing: 0, columns: 1, columnGap: 36,
      textShadowEnabled: false, textShadowColor: paperColor, textShadowBlur: 0,
      textShadowOffsetX: 0, textShadowOffsetY: 0,
    },
    decorations: {
      showBorder: false, borderStyle: 'solid', borderColor: inkColor, borderWidth: 2,
      showStamp: false,
      stamp: {
        text: '印', style: 'square', positionX: 82, positionY: 82, size: 56,
        rotation: 0, opacity: 0.7, colorScheme: 'outline', fontFamily: LEGACY_TEMPLATE_STAMP_FONT,
      },
      poemPosition: { positionX: poemX, positionY: poemY }, customTexts: [], logos: [],
    },
  };
}

export const landscapeSceneTemplates: EditorTemplateDefinition[] = [
  landscapeScene({ id: 'moonlit-toast', nameKey: 'templateMoonlitToast', descriptionKey: 'templateMoonlitToastDesc',
    previewImage: '/template-previews/moonlit-toast.9ff10878.webp', accentFrom: '#dfe3e6', accentTo: '#4f6684',
    paperColor: '#c9d3df', inkColor: '#1f324a', poemX: 58, poemY: 44 }),
  landscapeScene({ id: 'qingming-rain', nameKey: 'templateQingmingRain', descriptionKey: 'templateQingmingRainDesc',
    previewImage: '/template-previews/qingming-rain.76853634.webp', accentFrom: '#e2e4dc', accentTo: '#7d8f78',
    paperColor: '#dfe1da', inkColor: '#2b3a31', poemX: 56, poemY: 30 }),
  landscapeScene({ id: 'lake-pavilion-snow', nameKey: 'templateLakePavilionSnow', descriptionKey: 'templateLakePavilionSnowDesc',
    previewImage: '/template-previews/lake-pavilion-snow.eda5a489.webp', accentFrom: '#eeece8', accentTo: '#8f8f8c',
    paperColor: '#ebe8e3', inkColor: '#33342f', poemX: 64, poemY: 46 }),
];

