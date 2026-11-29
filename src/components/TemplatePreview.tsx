import { getStampTextScale, getStampTextStrokeWidth } from '../stampRendering';
import { useEffect, useState, type CSSProperties } from 'react';
import type { Language } from '../translations';
import type { EditorTemplateDefinition } from '../types';
import { getTemplatePreviewStyle } from '../templates/preview-style';
import { ensureFontLoaded } from '../fontLoader';
import { ensureSignatureFontsLoaded } from '../signatureRendering';

interface TemplatePreviewProps {
  template: Pick<EditorTemplateDefinition, 'id' | 'background' | 'previewImage' | 'typography' | 'decorations'>;
  className?: string;
  language?: Language;
  /** Only the gallery preview includes sample text; the editing canvas remains unchanged. */
  showPoemSample?: boolean;
}

// Original two-line samples, localized independently of the reader's poem.
// They indicate how type and ink interact with each background in the gallery.
const PREVIEW_VERSES: Record<Language, string> = {
  en: 'Soft light\nquiet words',
  'zh-CN': '山有清风\n月照归人',
  'zh-TW': '山有清風\n月照歸人',
  ja: '風の音\n月の光',
  ko: '고요한 바람\n달빛 한 줄',
  es: 'Luz serena\nversos suaves',
  fr: 'Lumière douce\nvers apaisés',
  de: 'Leises Licht\nstille Worte',
};

// Preview text is poetry-specific, but never part of the static artwork.
const RAIN_PREVIEW_VERSES: Record<Language, string> = {
  'zh-CN': '少年听雨\n而今听雨',
  'zh-TW': '少年聽雨\n而今聽雨',
  ja: '雨を聴く\n三つの時',
  ko: '세월 속의 비\n고요한 밤',
  en: 'Rain through time\nThree quiet ages',
  es: 'La lluvia recuerda\nlos años',
  fr: 'La pluie retient\nles années',
  de: 'Der Regen erinnert\nsich an Jahre',
};

function getPreviewTextShadow(template: TemplatePreviewProps['template']): string | undefined {
  const type = template.typography;
  if (!type.textShadowEnabled) return undefined;

  // Approximate the full-size shadow at 240px card scale.
  const scale = 0.35;
  return `${type.textShadowOffsetX * scale}px ${type.textShadowOffsetY * scale}px ${Math.max(1, type.textShadowBlur * scale)}px ${type.textShadowColor}`;
}

export function TemplatePreview({
  template,
  className = '',
  language = 'en',
  showPoemSample = false,
}: TemplatePreviewProps) {
  // Compact thumbnails stay image-only; the expanded library requests each
  // sample's actual font on mount and whenever a locale changes its font.
  useEffect(() => {
    if (showPoemSample) ensureFontLoaded(template.typography.fontFamily);
  }, [showPoemSample, template.typography.fontFamily]);
  const previewSignatures = showPoemSample ? (template.decorations.signatures ?? []) : [];
  const hasSignatures = previewSignatures.length > 0;
  useEffect(() => {
    if (showPoemSample && hasSignatures) void ensureSignatureFontsLoaded();
  }, [showPoemSample, hasSignatures]);

  // Graceful Whitespace's pre-rendered SVG contains Chinese poem glyphs.
  // In the expanded gallery, show the localized poem on editable paper
  // instead of superimposing a second poem over the SVG artwork.
  const showLiveClassicPreview = showPoemSample && template.id === 'graceful-whitespace';
  const showInlineStamp = showLiveClassicPreview && template.decorations.showStamp;
  useEffect(() => {
    if (showInlineStamp) ensureFontLoaded(template.decorations.stamp.fontFamily);
  }, [showInlineStamp, template.decorations.stamp.fontFamily]);

  // A thumbnail that fails to load (for example, in a tab running a bundle
  // older than the deployment) falls back to the template's own background
  // style instead of leaving an empty card.
  const [failedPreviewImage, setFailedPreviewImage] = useState<string | null>(null);
  const candidatePreviewImage = showLiveClassicPreview ? undefined : template.previewImage;
  const previewImage = candidatePreviewImage !== failedPreviewImage ? candidatePreviewImage : undefined;
  const objectFit = template.background.backgroundSize === 'stretch'
    ? 'fill'
    : (template.background.backgroundSize ?? 'cover');
  const backgroundStyle: CSSProperties = previewImage
    ? { backgroundColor: template.background.backgroundColor }
    : getTemplatePreviewStyle(template);

  return (
    <div className={`overflow-hidden ${className}`} style={backgroundStyle}>
      {previewImage ? (
        <img
          src={previewImage}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedPreviewImage(previewImage)}
          className="h-full w-full"
          style={{
            objectFit,
            objectPosition: template.background.backgroundPosition ?? 'center',
          }}
        />
      ) : null}
      {template.id === 'xunyang-autumn-moon' && template.decorations.logos.map((logo) => (
        <img key={logo.id} src={logo.imageUrl} alt="" aria-hidden="true" loading="lazy"
          data-testid="xunyang-preview-ornament"
          className="pointer-events-none absolute object-contain"
          style={{ left: `${logo.positionX}%`, top: `${logo.positionY}%`, width: `${logo.size / 1920 * 100}%`, opacity: logo.opacity, transform: `translate(-${logo.positionX}%, -${logo.positionY}%) rotate(${logo.rotation}deg)` }} />
      ))}
      {showPoemSample ? (
        <div
          aria-hidden="true"
          data-testid="template-preview-sample"
          className="pointer-events-none absolute grid place-items-center whitespace-pre-line"
          style={{
            left: `${template.decorations.poemPosition.positionX}%`,
            top: '20%',
            width: '74%',
            height: '43%',
            transform: 'translateX(-50%)',
            color: template.typography.textColor,
            fontFamily: template.typography.fontFamily,
            fontSize: template.typography.writingMode === 'vertical-rl' ? '16px' : '17px',
            lineHeight: template.id === 'xunyang-autumn-moon' ? 1.15 : 1.75,
            letterSpacing: template.id === 'xunyang-autumn-moon' ? '0px' : template.typography.writingMode === 'vertical-rl' ? '2px' : '1px',
            writingMode: template.typography.writingMode,
            textAlign: 'center',
            textShadow: getPreviewTextShadow(template),
          }}
        >
          {template.id === 'listening-to-rain' ? RAIN_PREVIEW_VERSES[language] : PREVIEW_VERSES[language]}
        </div>
      ) : null}
      {showInlineStamp ? (
        <span
          aria-hidden="true"
          data-testid="template-preview-stamp"
          className="pointer-events-none absolute grid place-items-center rounded-[1px]"
          style={{
            left: `${template.decorations.stamp.positionX}%`,
            top: `${template.decorations.stamp.positionY}%`,
            transform: `translate(-50%, -50%) rotate(${template.decorations.stamp.rotation}deg)`,
            width: `${Math.max(22, template.decorations.stamp.size * 0.45)}px`,
            height: `${Math.max(22, template.decorations.stamp.size * 0.45)}px`,
            border: `1.2px solid ${template.decorations.stamp.inkColor ?? '#ab605c'}`,
            color: template.decorations.stamp.inkColor ?? '#ab605c',
            opacity: template.decorations.stamp.opacity,
            fontFamily: template.decorations.stamp.fontFamily,
            fontSize: `${Math.max(11, template.decorations.stamp.size * 0.23) * getStampTextScale(template.decorations.stamp)}px`,
            WebkitTextStroke: `${(getStampTextStrokeWidth(template.decorations.stamp) * 0.45).toFixed(2)}px currentColor`,
            lineHeight: 1.1,
            writingMode: 'vertical-rl',
          }}
        >
          {template.decorations.stamp.text}
        </span>
      ) : null}
      {previewSignatures.map((sig) => (
        <span
          key={sig.id}
          data-testid="template-preview-signature"
          aria-hidden="true"
          className="pointer-events-none absolute whitespace-nowrap"
          style={{
            left: `${sig.positionX}%`,
            top: `${sig.positionY}%`,
            transform: `translate(-50%, -50%) rotate(${sig.rotation}deg)`,
            fontFamily: `"${sig.font}", cursive`,
            fontSize: `${Math.max(12, sig.fontSize * 0.44)}px`,
            color: sig.color,
            opacity: sig.opacity,
          }}
        >
          {sig.text}
        </span>
      ))}
    </div>
  );
}
