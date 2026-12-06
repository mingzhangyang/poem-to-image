import { ElementSelectionContext } from '../../elementSelection';
import { useContext, useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import {
  createVectorBorderStrokes,
  getBorderGradientCss,
  getBorderPadding,
  getBorderShadowCss,
  isGradientBorderStyle,
  isInsetBorderStyle,
  isShadowBorderStyle,
  isVectorBorderStyle,
} from '../../borderUtils';
import { getOrnamentName } from '../../ornaments/taxonomy';
import type { FontWeight, BorderStyle, CustomText, LogoConfig, PoemContentData, PoemLayerStyle, PositionedElement, SignatureConfig, StampConfig, TranslateFn, WritingMode } from '../../types';
import { CustomTextItems } from './CustomTextItems';
import { LogoOverlay } from './LogoOverlay';
import { SignatureOverlay } from './SignatureOverlay';
import { StampOverlay } from './StampOverlay';
import { PoemBox } from './PoemBox';
import { usePoemBoxInteraction } from './usePoemBoxInteraction';

interface PoemContentProps {
  poemFrameRef: RefObject<HTMLDivElement | null>;
  poemTextRef: RefObject<HTMLDivElement | null>;
  t: TranslateFn;
  language: string;
  poem: PoemContentData;
  poemStyle: PoemLayerStyle;
  fontFamily: string;
  fontSize: number;
  fontWeight: FontWeight;
  textColor: string;
  writingMode: WritingMode;
  lineHeight: number;
  letterSpacing: number;
  columnCount: number;
  columnGap: number;
  sharedTextShadow: string;
  showBorder: boolean;
  borderStyle: BorderStyle;
  borderColor: string;
  borderWidth: number;
  showStamp: boolean;
  stamp: StampConfig;
  effectiveScale: number;
  isPinching?: boolean;
  customTexts: CustomText[];
  logos: LogoConfig[];
  signatures: SignatureConfig[];
  poemPosition: PositionedElement;
  onPoemPositionChange: (updates: Partial<PositionedElement>) => void;
  onStampChange: (updates: Partial<StampConfig>) => void;
  onCustomTextChange: (id: string, updates: Partial<CustomText>) => void;
  onLogoChange: (id: string, updates: Partial<LogoConfig>) => void;
  onSignatureChange: (id: string, updates: Partial<SignatureConfig>) => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
}

export function PoemContent({
  poemFrameRef,
  poemTextRef,
  t,
  language,
  poem,
  poemStyle,
  fontFamily,
  fontSize,
  fontWeight,
  textColor,
  writingMode,
  lineHeight,
  letterSpacing,
  columnCount,
  columnGap,
  sharedTextShadow,
  showBorder,
  borderStyle,
  borderColor,
  borderWidth,
  showStamp,
  stamp,
  effectiveScale,
  isPinching = false,
  customTexts,
  logos,
  signatures,
  poemPosition,
  onPoemPositionChange,
  onStampChange,
  onCustomTextChange,
  onLogoChange,
  onSignatureChange,
  onInteractionStart,
  onInteractionEnd,
}: PoemContentProps) {
  const { selection, select } = useContext(ElementSelectionContext);
  const previousCustomTextIdsRef = useRef<string[]>(customTexts.map((customText) => customText.id));
  const interaction = usePoemBoxInteraction({
    poemFrameRef, poemPosition, onPoemPositionChange, onInteractionStart, onInteractionEnd,
    select, poem, poemStyle, t, writingMode, fontFamily, fontSize, fontWeight, columnCount, columnGap,
    scale: effectiveScale,
  });
  const { frameSize } = interaction;
  const safeBorderWidth = Number.isFinite(borderWidth) ? Math.max(2, borderWidth) : 4;
  const insetBorder = isInsetBorderStyle(borderStyle);
  const vectorBorder = isVectorBorderStyle(borderStyle);
  const shadowBorder = isShadowBorderStyle(borderStyle);
  const gradientBorder = isGradientBorderStyle(borderStyle);
  const borderPadding = showBorder ? `${getBorderPadding(safeBorderWidth, borderStyle)}px` : '0';
  const borderRenderWidth = Math.max(1, frameSize.width || 100);
  const borderRenderHeight = Math.max(1, frameSize.height || 100);
  const borderStrokes = useMemo(
    () => showBorder && vectorBorder
      ? createVectorBorderStrokes(borderRenderWidth, borderRenderHeight, safeBorderWidth, borderStyle)
      : [],
    [showBorder, vectorBorder, borderRenderWidth, borderRenderHeight, safeBorderWidth, borderStyle],
  );

  useEffect(() => {
    const previousIds = previousCustomTextIdsRef.current;
    const nextIds = customTexts.map((customText) => customText.id);
    const addedId = nextIds.find((id) => !previousIds.includes(id));

    if (addedId) {
      select({ kind: 'text', id: addedId });
    }

    previousCustomTextIdsRef.current = nextIds;
  }, [customTexts, select]);

  return (
    <div
      ref={poemFrameRef}
      className="relative z-10 flex h-full w-full flex-col items-center justify-center"
      style={{
        boxSizing: 'border-box',
        borderColor: showBorder && insetBorder && !gradientBorder ? borderColor : 'transparent',
        borderStyle: showBorder && insetBorder ? (gradientBorder ? 'solid' : borderStyle) : 'none',
        borderWidth: showBorder && insetBorder ? `${safeBorderWidth}px` : '0',
        borderImage: showBorder && gradientBorder ? `${getBorderGradientCss(borderColor)} 1` : 'none',
        boxShadow: showBorder && shadowBorder ? getBorderShadowCss(borderColor, safeBorderWidth) : 'none',
        padding: borderPadding,
      }}
    >
      {showBorder && vectorBorder ? (
        <svg
          className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
          viewBox={`0 0 ${borderRenderWidth} ${borderRenderHeight}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {borderStrokes.map((stroke, index) => (
            <path
              key={index}
              d={stroke.path}
              fill="none"
              stroke={borderColor}
              strokeWidth={stroke.width}
              strokeLinecap={stroke.lineCap ?? 'round'}
              strokeLinejoin={stroke.lineJoin ?? 'round'}
              strokeDasharray={stroke.dash?.join(' ')}
              opacity={stroke.opacity}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      ) : null}

      <PoemBox
        interaction={interaction}
        poemTextRef={poemTextRef}
        t={t}
        selection={selection}
        select={select}
        textColor={textColor}
        sharedTextShadow={sharedTextShadow}
        scale={effectiveScale}
      />

      {showStamp ? (
        <StampOverlay
          ariaLabel={t('stampElement')}
          frameRef={poemFrameRef}
          stamp={stamp}
          effectiveScale={effectiveScale}
          isPinching={isPinching}
          onStampChange={onStampChange}
          onInteractionStart={onInteractionStart}
          onInteractionEnd={onInteractionEnd}
        />
      ) : null}

      <CustomTextItems
        ariaLabel={t('customTextElement')}
        frameRef={poemFrameRef}
        frameWidth={frameSize.width}
        customTexts={customTexts}
        activeCustomTextId={selection?.kind === 'text' ? selection.id : null}
        fontFamily={fontFamily}
        lineHeight={lineHeight}
        letterSpacing={letterSpacing}
        sharedTextShadow={sharedTextShadow}
        scale={effectiveScale}
        onCustomTextSelect={(id) => select(id ? { kind: 'text', id } : null)}
        onCustomTextChange={onCustomTextChange}
        onInteractionStart={onInteractionStart}
        onInteractionEnd={onInteractionEnd}
      />

      {[...logos].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0)).map((logo) => (
        <LogoOverlay
          ariaLabel={logo.ornamentId ? getOrnamentName(logo.ornamentId, language) : t('logoElement')}
          sizeLabel={t('size')}
          effectiveScale={effectiveScale}
          key={logo.id}
          frameRef={poemFrameRef}
          logo={logo}
          onLogoChange={(updates) => onLogoChange(logo.id, updates)}
          onInteractionStart={onInteractionStart}
          onInteractionEnd={onInteractionEnd}
        />
      ))}

      {signatures.map((sig) => (
        <SignatureOverlay
          ariaLabel={t('signatureElement')}
          key={sig.id}
          frameRef={poemFrameRef}
          signature={sig}
          onSignatureChange={(updates) => onSignatureChange(sig.id, updates)}
          onInteractionStart={onInteractionStart}
          onInteractionEnd={onInteractionEnd}
        />
      ))}
    </div>
  );
}
