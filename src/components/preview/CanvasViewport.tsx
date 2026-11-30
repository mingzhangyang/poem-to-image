import { useContext } from 'react';
import { ElementSelectionContext } from '../../elementSelection';
import type { CanvasPreviewProps } from '../../types';
import { BackgroundLayer } from './BackgroundLayer';
import { PoemContent } from './PoemContent';
import { PreviewInteractionContext } from './previewInteraction';
import type { useViewportGestures } from './useViewportGestures';

type ArtworkProps = Pick<CanvasPreviewProps,
  'previewRef' | 'poemFrameRef' | 'poemTextRef' | 't' | 'language' |
  'poem' | 'poemStyle' | 'backgroundType' | 'backgroundImage' | 'backgroundStyle' |
  'bgBrightness' | 'bgBlur' | 'fontFamily' | 'fontSize' | 'fontWeight' |
  'textColor' | 'writingMode' | 'padding' | 'lineHeight' | 'letterSpacing' |
  'columns' | 'columnGap' | 'textShadowEnabled' | 'textShadowColor' | 'textShadowBlur' |
  'textShadowOffsetY' | 'textShadowOffsetX' | 'showBorder' | 'borderStyle' | 'borderColor' |
  'borderWidth' | 'showStamp' | 'stamp' | 'poemPosition' | 'onPoemPositionChange' |
  'onStampChange' | 'canvasWidth' | 'canvasHeight' | 'customTexts' | 'onCustomTextChange' |
  'logos' | 'onLogoChange' | 'signatures' | 'onSignatureChange' | 'onInteractionStart' |
  'onInteractionEnd'
>;

interface CanvasViewportProps {
  artwork: ArtworkProps;
  viewport: ReturnType<typeof useViewportGestures>;
}

/** The rendered artwork and its pointer surface. Zoom does not edit the document. */
export function CanvasViewport({ artwork, viewport }: CanvasViewportProps) {
  const {
    previewRef,
    poemFrameRef,
    poemTextRef,
    t,
    language,
    poem,
    poemStyle,
    backgroundType,
    backgroundImage,
    backgroundStyle,
    bgBrightness,
    bgBlur,
    fontFamily,
    fontSize,
    fontWeight,
    textColor,
    writingMode,
    padding,
    lineHeight,
    letterSpacing,
    columns,
    columnGap,
    textShadowEnabled,
    textShadowColor,
    textShadowBlur,
    textShadowOffsetY,
    textShadowOffsetX,
    showBorder,
    borderStyle,
    borderColor,
    borderWidth,
    showStamp,
    stamp,
    poemPosition,
    onPoemPositionChange,
    onStampChange,
    canvasWidth,
    canvasHeight,
    customTexts,
    onCustomTextChange,
    logos,
    onLogoChange,
    signatures,
    onSignatureChange,
    onInteractionStart,
    onInteractionEnd,
  } = artwork;
  const { select } = useContext(ElementSelectionContext);
  const {
    viewportRef, pan, isDraggingPreview, isPinching, previewInteractions, effectiveScale, canPan,
    handlePointerDownCapture, handlePointerDown, handlePointerMove, finishPointer,
  } = viewport;
  const sharedTextShadow = textShadowEnabled
    ? `${textShadowOffsetX}px ${textShadowOffsetY}px ${textShadowBlur}px ${textShadowColor}`
    : 'none';

  return (
    <div
      ref={viewportRef}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden ${canPan ? (isDraggingPreview ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
      style={{ touchAction: 'none' }}
      onPointerDownCapture={handlePointerDownCapture}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUpCapture={finishPointer}
      onPointerCancelCapture={finishPointer}
      onLostPointerCapture={(event) => {
        if (event.target === event.currentTarget) finishPointer(event);
      }}
    >
      {canPan ? (
        <>
          <div className="pointer-events-none absolute inset-3 rounded-[28px] border border-white/80 shadow-[inset_0_0_0_1px_rgba(15,23,42,0.1),0_0_0_1px_rgba(255,255,255,0.35)] md:inset-4" />
          <div className="pointer-events-none absolute inset-x-3 top-3 h-12 rounded-t-[28px] bg-linear-to-b from-white/22 to-transparent md:inset-x-4 md:top-4" />
          <div className="pointer-events-none absolute inset-x-3 bottom-3 h-12 rounded-b-[28px] bg-linear-to-t from-white/22 to-transparent md:inset-x-4 md:bottom-4" />
          <div className="pointer-events-none absolute inset-y-3 left-3 w-12 rounded-l-[28px] bg-linear-to-r from-white/18 to-transparent md:inset-y-4 md:left-4" />
          <div className="pointer-events-none absolute inset-y-3 right-3 w-12 rounded-r-[28px] bg-linear-to-l from-white/18 to-transparent md:inset-y-4 md:right-4" />
          <div className="pointer-events-none absolute left-3 top-3 h-6 w-6 rounded-tl-[20px] border-l-2 border-t-2 border-white/90 md:left-4 md:top-4" />
          <div className="pointer-events-none absolute right-3 top-3 h-6 w-6 rounded-tr-[20px] border-r-2 border-t-2 border-white/90 md:right-4 md:top-4" />
          <div className="pointer-events-none absolute bottom-3 left-3 h-6 w-6 rounded-bl-[20px] border-b-2 border-l-2 border-white/90 md:bottom-4 md:left-4" />
          <div className="pointer-events-none absolute bottom-3 right-3 h-6 w-6 rounded-br-[20px] border-b-2 border-r-2 border-white/90 md:bottom-4 md:right-4" />
        </>
      ) : null}

      <div
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px)`,
          transition: isDraggingPreview || isPinching ? 'none' : 'transform 0.2s ease-out',
        }}
      >
        <div style={{ transform: `scale(${effectiveScale})`, transformOrigin: 'center', transition: isDraggingPreview || isPinching ? 'none' : 'transform 0.2s ease-out' }}>
          <div
            className="relative shadow-2xl flex items-center justify-center overflow-hidden"
            style={{
              width: `${canvasWidth}px`,
              height: `${canvasHeight}px`,
            }}
          >
            <div
              ref={previewRef}
              data-artwork-canvas
              onPointerDown={() => select(null)}
              className="w-full h-full flex items-center justify-center relative overflow-hidden"
              style={{
                width: `${canvasWidth}px`,
                height: `${canvasHeight}px`,
                padding: `${padding}px`,
              }}
            >
              <BackgroundLayer
                backgroundType={backgroundType}
                backgroundImage={backgroundImage}
                backgroundStyle={backgroundStyle}
                bgBrightness={bgBrightness}
                bgBlur={bgBlur}
                loadingLabel={t('loadingBalance')}
              />

              <PreviewInteractionContext.Provider value={previewInteractions}>
                <PoemContent
                  poemFrameRef={poemFrameRef}
                  poemTextRef={poemTextRef}
                  t={t}
                  language={language}
                  poem={poem}
                  poemStyle={poemStyle}
                  fontFamily={fontFamily}
                  fontSize={fontSize}
                  fontWeight={fontWeight}
                  textColor={textColor}
                  writingMode={writingMode}
                  lineHeight={lineHeight}
                  letterSpacing={letterSpacing}
                  columnCount={columns}
                  columnGap={columnGap}
                  sharedTextShadow={sharedTextShadow}
                  showBorder={showBorder}
                  borderStyle={borderStyle}
                  borderColor={borderColor}
                  borderWidth={borderWidth}
                  showStamp={showStamp}
                  stamp={stamp}
                  effectiveScale={effectiveScale}
                  isPinching={isPinching}
                  customTexts={customTexts}
                  logos={logos}
                  signatures={signatures}
                  poemPosition={poemPosition}
                  onPoemPositionChange={onPoemPositionChange}
                  onStampChange={onStampChange}
                  onCustomTextChange={onCustomTextChange}
                  onLogoChange={onLogoChange}
                  onSignatureChange={onSignatureChange}
                  onInteractionStart={onInteractionStart}
                  onInteractionEnd={onInteractionEnd}
                />
              </PreviewInteractionContext.Provider>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
