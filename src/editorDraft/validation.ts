import { isSealMotifId } from '../sealMotifs';
import { POEM_SPACING_FIELDS } from '../typographySpacing';
import { isValidStampGlyphEditList } from '../sealGlyphEditing';
import { ASSET_PREFIX, type EditorDraftState, type StoredDraft } from './format';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasFields(
  value: unknown,
  strings: readonly string[] = [],
  numbers: readonly string[] = [],
  booleans: readonly string[] = [],
): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  return strings.every((key) => typeof value[key] === 'string')
    && numbers.every((key) => {
      const entry = value[key];
      return typeof entry === 'number' && Number.isFinite(entry);
    })
    && booleans.every((key) => typeof value[key] === 'boolean');
}

function optionalField(value: Record<string, unknown>, key: string, type: 'string' | 'number' | 'boolean'): boolean {
  const entry = value[key];
  return entry === undefined || (typeof entry === type && (type !== 'number' || Number.isFinite(entry)));
}

function isOptionalFontWeight(value: unknown): boolean {
  return value === undefined || value === 400 || value === 500 || value === 700;
}
function isOptionalLayerWeight(value: unknown): boolean {
  return value === 'inherit' || isOptionalFontWeight(value);
}

function hasValidAssetReference(value: unknown): boolean {
  // draft-asset: with no ID cannot be resolved, so never mount it as an image.
  return typeof value !== 'string' || !value.startsWith(ASSET_PREFIX)
    || value.length > ASSET_PREFIX.length;
}

export function isDraftState(value: unknown): value is EditorDraftState {
  if (!isRecord(value)) return false;
  const { poem, poemStyle, background, typography, decorations } = value;
  if (!hasFields(poem, ['title', 'author', 'body', 'sourceNote'])) return false;
  if (!hasFields(poemStyle,
    ['titleAlign', 'titlePlacement', 'bodyAlign', 'authorAlign', 'authorPlacement', 'sourceAlign', 'sourcePlacement'],
    ['titleScale', 'titleOpacity', 'titleLineHeight', 'titleLetterSpacing', 'titleBodyGap',
      'bodyLineHeight', 'bodyLetterSpacing', 'authorScale', 'authorOpacity', 'authorLineHeight',
      'authorLetterSpacing', 'authorBodyGap', 'sourceScale', 'sourceOpacity', 'sourceLineHeight',
      'sourceLetterSpacing', 'sourceGap'])
    // Optional for drafts written before per-layer body sizing was added.
    || !['titleFontFamily', 'bodyFontFamily', 'authorFontFamily'].every((field) => optionalField(poemStyle, field, 'string'))
    || !optionalField(poemStyle, 'bodyScale', 'number')
    || !optionalField(poemStyle, 'bodyVerticalBlocks', 'number')
    || !optionalField(poemStyle, 'bodyVerticalBlockGap', 'number')
    || !optionalField(poemStyle, 'bodyCalligraphyLayout', 'boolean')
    || !POEM_SPACING_FIELDS.every(field => optionalField(poemStyle, field, 'number'))
    || !['titleFontWeight', 'bodyFontWeight', 'authorFontWeight', 'sourceFontWeight']
      .every((field) => isOptionalLayerWeight(poemStyle[field]))) return false;
  if (!hasFields(value, [], ['canvasWidth', 'canvasHeight'])
    || !optionalField(value, 'presetSize', 'string')) return false;
  if (!hasFields(background,
    ['backgroundType', 'backgroundColor', 'gradientColor1', 'gradientColor2', 'gradientDirection'],
    ['bgBrightness', 'bgBlur'])
    || !optionalField(background, 'paperId', 'string')
    || !optionalField(background, 'backgroundPosition', 'string')
    || !optionalField(background, 'backgroundSize', 'string')
    || (background.backgroundImage !== undefined && background.backgroundImage !== null
      && typeof background.backgroundImage !== 'string')
    || !hasValidAssetReference(background.backgroundImage)
    || (background.backgroundImageSource !== undefined && background.backgroundImageSource !== null
      && typeof background.backgroundImageSource !== 'string')) return false;
  if (!hasFields(typography,
    ['fontFamily', 'textColor', 'textAlign', 'writingMode', 'textShadowColor'],
    ['fontSize', 'padding', 'lineHeight', 'letterSpacing', 'columns', 'columnGap',
      'textShadowBlur', 'textShadowOffsetY', 'textShadowOffsetX'],
    ['textShadowEnabled'])
    || !isOptionalFontWeight(typography.fontWeight)) return false;
  if (!hasFields(decorations, ['borderStyle'], [], ['showBorder', 'showStamp'])
    || !optionalField(decorations, 'borderColor', 'string')
    || !optionalField(decorations, 'borderWidth', 'number')
    || !hasFields(decorations.stamp, ['text', 'style', 'fontFamily'],
      ['positionX', 'positionY', 'size', 'rotation', 'opacity'])
    || !hasFields(decorations.poemPosition, [], ['positionX', 'positionY'])
    || !Array.isArray(decorations.customTexts)
    || !Array.isArray(decorations.logos)
    || (decorations.signatures !== undefined && !Array.isArray(decorations.signatures))) return false;
  const stamp = decorations.stamp;
  const position = decorations.poemPosition;
  if (!optionalField(stamp, 'colorScheme', 'string')
    || !optionalField(stamp, 'inkColor', 'string')
    || !optionalField(stamp, 'weathering', 'number')
    || !optionalField(stamp, 'textScale', 'number')
    || !optionalField(stamp, 'textStrokeWidthPct', 'number')
    || !optionalField(stamp, 'shapeRatio', 'number')
    || (stamp.compositionMode !== undefined
      && stamp.compositionMode !== 'legacy'
      && stamp.compositionMode !== 'whole'
      && stamp.compositionMode !== 'name')
    || (stamp.compositionTightness !== undefined
      && (typeof stamp.compositionTightness !== 'number'
        || !Number.isFinite(stamp.compositionTightness)
        || stamp.compositionTightness < 0 || stamp.compositionTightness > 100))
    || (stamp.compositionVariant !== undefined
      && (stamp.compositionVariant !== 0
        && stamp.compositionVariant !== 1 && stamp.compositionVariant !== 2))
    || (stamp.glyphEdits !== undefined && !isValidStampGlyphEditList(stamp.glyphEdits))
    || (stamp.motifId !== undefined && !isSealMotifId(stamp.motifId))
    || (stamp.textureStyle !== undefined && stamp.textureStyle !== 'classic' && stamp.textureStyle !== 'natural')
    || (stamp.textureSeed !== undefined && (typeof stamp.textureSeed !== 'number'
      || !Number.isInteger(stamp.textureSeed) || stamp.textureSeed < 0 || stamp.textureSeed > 0xffffffff))
    || !optionalField(position, 'exportLeft', 'number')
    || !optionalField(position, 'exportTop', 'number')
    || !optionalField(position, 'boxWidth', 'number')
    || !optionalField(position, 'boxHeight', 'number')) return false;
  if (!decorations.customTexts.every((item: unknown) => hasFields(item, ['id', 'text', 'color', 'writingMode'],
    ['fontSize', 'rotation', 'positionX', 'positionY'])
    && ['zIndex', 'exportLeft', 'exportTop', 'boxWidth', 'boxHeight', 'lineHeight', 'letterSpacing', 'verticalCharacterGap', 'verticalLineGap'].every((key) => optionalField(item, key, 'number')))) return false;
  if (!decorations.logos.every((item: unknown) => hasFields(item, ['id', 'imageUrl'],
    ['positionX', 'positionY', 'size', 'rotation', 'opacity'])
    && hasValidAssetReference(item.imageUrl)
    && optionalField(item, 'ornamentId', 'string')
    && optionalField(item, 'aboveText', 'boolean')
    && optionalField(item, 'flipped', 'boolean')
    && ['zIndex', 'exportLeft', 'exportTop'].every((key) => optionalField(item, key, 'number')))) return false;
  return (decorations.signatures ?? []).every((item: unknown) => hasFields(item,
    ['id', 'text', 'font', 'color', 'flourish'],
    ['fontSize', 'slant', 'thickness', 'positionX', 'positionY', 'opacity', 'rotation'])
    && optionalField(item, 'zIndex', 'number'));
}

export function isStoredDraft(value: unknown): value is StoredDraft {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<StoredDraft>;
  return record.version === 2 && typeof record.revision === 'number'
    && Number.isSafeInteger(record.revision) && record.revision >= 1
    && isDraftState(record.scene);
}
