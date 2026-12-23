import type { Language } from '../translations';
import type { EditorDocument } from '../editorDocument';
import { DEFAULT_POEMS } from '../defaultPoems';
import { DEFAULT_CANVAS_PRESET_ID } from '../canvasPresets';
import { DEFAULT_PAPER_ID } from '../paperStyles';
import { DEFAULT_BORDER_COLOR } from '../borders';
import { DEFAULT_STAMP_FONT, getDefaultFontForLanguage } from '../fontOptions';
import { getDefaultStampTextForLanguage, isStampSupportedForEditor } from '../stampDefaults';
import { getNaturalSealSeed } from '../naturalSealTexture';
import { normalizePoemLayerStyle } from '../poemStyle';
import type { StampConfig } from '../types';

export const DEFAULT_SHOWCASE_BACKGROUND_IMAGE = '/template-backgrounds/song-floral.webp';

export function createDefaultEditorStamp(language: Language, fontSize = 32): StampConfig {
  const text = getDefaultStampTextForLanguage(language);
  return {
    text, textureStyle: 'natural', textureSeed: getNaturalSealSeed({ text }),
    style: 'square', mode: 'zhuwen', compositionMode: 'whole', compositionTightness: 70,
    compositionVariant: 0, colorScheme: 'outline', inkColor: '#c82829', weathering: 50,
    positionX: 79, positionY: 81, size: Math.round(fontSize * 2.1), textScale: 1,
    textStrokeWidthPct: 2, rotation: -5, opacity: 0.8, fontFamily: DEFAULT_STAMP_FONT,
  };
}

/** New work clears the scene, while a first visit opens on a warm floral paper showcase. */
export function createDefaultEditorDocument(language: Language, blank = false): EditorDocument {
  return {
    poem: blank ? { title: '', author: '', body: '', sourceNote: '' } : { ...DEFAULT_POEMS[language] },
    poemStyle: normalizePoemLayerStyle(),
    canvasWidth: 1080, canvasHeight: 1350, presetSize: DEFAULT_CANVAS_PRESET_ID,
    background: blank ? {
      backgroundType: 'solid', paperId: DEFAULT_PAPER_ID, backgroundColor: '#f8fafc',
      gradientColor1: '#e0e7ff', gradientColor2: '#ede9fe', gradientDirection: 'to bottom right',
      backgroundImage: null, backgroundImageSource: null, backgroundSize: 'cover',
      backgroundPosition: 'center', bgBrightness: 100, bgBlur: 0,
    } : {
      backgroundType: 'image', paperId: DEFAULT_PAPER_ID, backgroundColor: '#f7ecda',
      gradientColor1: '#f7ecda', gradientColor2: '#efe2cb', gradientDirection: 'to bottom right',
      backgroundImage: DEFAULT_SHOWCASE_BACKGROUND_IMAGE, backgroundImageSource: 'template',
      backgroundSize: 'cover', backgroundPosition: 'center', bgBrightness: 100, bgBlur: 0,
    },
    typography: {
      fontFamily: getDefaultFontForLanguage(language), fontSize: 32, fontWeight: 400,
      textColor: '#1e293b', textAlign: 'center', writingMode: 'horizontal-tb', padding: 64,
      lineHeight: 1.8, letterSpacing: 4, columns: 1, columnGap: 32,
      textShadowEnabled: false, textShadowColor: '#000000', textShadowBlur: 10,
      textShadowOffsetY: 2, textShadowOffsetX: 0,
    },
    decorations: {
      showBorder: false, borderStyle: 'double', borderColor: DEFAULT_BORDER_COLOR,
      borderWidth: 4, showStamp: !blank && isStampSupportedForEditor(language),
      stamp: createDefaultEditorStamp(language),
      poemPosition: { positionX: 50, positionY: 50 }, customTexts: [], logos: [], signatures: [],
    },
  };
}
