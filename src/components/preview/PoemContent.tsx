import { ElementSelectionContext } from '../../elementSelection';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from 'react';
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
import { useElementSize } from '../../hooks/useElementSize';
import { useFontLayoutRevision } from '../../hooks/useFontLayoutRevision';
import { createStructuredPoemLayout, getStructuredPoemSectionSpecs } from '../../poemContent';
import { getOrnamentName } from '../../ornaments/taxonomy';
import {
  didTextBoxDimensionsChange, getKeyboardDragBounds, getPreviewDragBounds, getPreviewPositioningRect,
  isArrowDirection, measurePreviewElement, movePreviewPosition,
  nudgePreviewPosition, resizePreviewTextBox, resizePreviewTextBoxByKeyboard,
} from '../../positioningRect';
import type { FontWeight, BorderStyle, CustomText, LogoConfig, PoemContentData, PoemLayerStyle, PositionedElement, SignatureConfig, StampConfig, TranslateFn, WritingMode } from '../../types';
import { CustomTextItems } from './CustomTextItems';
import { LogoOverlay } from './LogoOverlay';
import { SignatureOverlay } from './SignatureOverlay';
import { StampOverlay } from './StampOverlay';
import { usePreviewPointerInteraction } from './previewInteraction';
import { TextLayoutBlock } from './TextLayoutBlock';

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
  const poemBoxRef = useRef<HTMLDivElement>(null);
  const beginPointerInteraction = usePreviewPointerInteraction(onInteractionStart, onInteractionEnd);
  const previousCustomTextIdsRef = useRef<string[]>(customTexts.map((customText) => customText.id));
  const [livePosition, setLivePosition] = useState(poemPosition);
  const { selection, select } = useContext(ElementSelectionContext);
  const isDraggingRef = useRef(false);
  const isResizingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [liveBoxWidth, setLiveBoxWidth] = useState<number | undefined>(poemPosition.boxWidth);
  const safeBorderWidth = Number.isFinite(borderWidth) ? Math.max(2, borderWidth) : 4;
  const insetBorder = isInsetBorderStyle(borderStyle);
  const vectorBorder = isVectorBorderStyle(borderStyle);
  const shadowBorder = isShadowBorderStyle(borderStyle);
  const gradientBorder = isGradientBorderStyle(borderStyle);
  const borderPadding = showBorder ? `${getBorderPadding(safeBorderWidth, borderStyle)}px` : '0';
  const frameSize = useElementSize(poemFrameRef);
  const borderRenderWidth = Math.max(1, frameSize.width || 100);
  const borderRenderHeight = Math.max(1, frameSize.height || 100);
  const borderStrokes = useMemo(
    () => showBorder && vectorBorder
      ? createVectorBorderStrokes(borderRenderWidth, borderRenderHeight, safeBorderWidth, borderStyle)
      : [],
    [showBorder, vectorBorder, borderRenderWidth, borderRenderHeight, safeBorderWidth, borderStyle],
  );
  const poemWrapWidth = useMemo(() => {
    if (writingMode === 'horizontal-tb') {
      return Math.max(1, liveBoxWidth !== undefined ? (frameSize.width * liveBoxWidth) / 100 : frameSize.width || 1);
    }

    if (liveBoxWidth !== undefined) {
      return Math.max(1, (frameSize.width * liveBoxWidth) / 100);
    }

    return undefined;
  }, [writingMode, liveBoxWidth, frameSize.width]);
  const poemPlaceholder = t('poemPlaceholder');
  const sectionSpecs = getStructuredPoemSectionSpecs({
    poem, poemStyle, placeholder: poemPlaceholder, writingMode, fontFamily, fontSize, fontWeight,
  });
  const title = sectionSpecs.find(section => section.key === 'title');
  const body = sectionSpecs.find(section => section.key === 'body');
  const author = sectionSpecs.find(section => section.key === 'author');
  const source = sectionSpecs.find(section => section.key === 'sourceNote');
  const titleFontRevision = useFontLayoutRevision(title?.fontFamily ?? '', title?.text ?? '', [title?.fontWeight ?? 400]);
  const bodyFontRevision = useFontLayoutRevision(body?.fontFamily ?? '', body?.text ?? '', [body?.fontWeight ?? 400]);
  const authorFontRevision = useFontLayoutRevision(author?.fontFamily ?? '', author?.text ?? '', [author?.fontWeight ?? 400]);
  const sourceFontRevision = useFontLayoutRevision(source?.fontFamily ?? '', source?.text ?? '', [source?.fontWeight ?? 400]);
  const poemLayout = useMemo(
    () => createStructuredPoemLayout({
      poem,
      poemStyle,
      placeholder: poemPlaceholder,
      writingMode,
      fontFamily,
      fontSize,
      fontWeight,
      columns: columnCount,
      columnGap,
      wrapWidth: poemWrapWidth,
    }),
    [
      poem,
      poemStyle,
      poemPlaceholder,
      writingMode,
      fontFamily,
      fontSize,
      fontWeight,
      columnCount,
      columnGap,
      poemWrapWidth,
      titleFontRevision, bodyFontRevision, authorFontRevision, sourceFontRevision,
    ],
  );

  // A drag records DOM-measured top-left anchors. Any later reflow that changes
  // the text box dimensions makes those anchors stale, even when the selected
  // weight was already loaded and the font-readiness revision stays unchanged.
  const previousTextBoxLayoutRef = useRef({
    width: poemLayout.width,
    height: poemLayout.height,
  });
  useEffect(() => {
    const previous = previousTextBoxLayoutRef.current;
    const current = {
      width: poemLayout.width,
      height: poemLayout.height,
    };
    previousTextBoxLayoutRef.current = current;

    if (
      didTextBoxDimensionsChange(previous, current)
      && (poemPosition.exportLeft !== undefined || poemPosition.exportTop !== undefined)
    ) {
      // Canvas derives its origin from the unchanged percentage center and the
      // latest layout dimensions instead of the old DOM top-left measurement.
      onPoemPositionChange({ exportLeft: undefined, exportTop: undefined });
    }
  }, [poemLayout.width, poemLayout.height, poemPosition.exportLeft, poemPosition.exportTop, onPoemPositionChange]);

  useEffect(() => {
    if (!isDraggingRef.current) {
      setLivePosition(poemPosition);
    }
    if (!isResizingRef.current) {
      setLiveBoxWidth(poemPosition.boxWidth);
    }
  }, [poemPosition]);

  useEffect(() => {
    const previousIds = previousCustomTextIdsRef.current;
    const nextIds = customTexts.map((customText) => customText.id);
    const addedId = nextIds.find((id) => !previousIds.includes(id));

    if (addedId) {
      select({ kind: 'text', id: addedId });
    }

    previousCustomTextIdsRef.current = nextIds;
  }, [customTexts, select]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const frameRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
    const boxRect = poemBoxRef.current?.getBoundingClientRect();
    if (!frameRect || !boxRect || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    const startPosition = livePosition;
    const startX = event.clientX;
    const startY = event.clientY;
    const livePositionRef = { current: startPosition };
    const bounds = getPreviewDragBounds(frameRect, boxRect);
    isDraggingRef.current = true;
    setIsDragging(true);
    beginPointerInteraction(event.pointerId, {
      onMove: (moveEvent) => {
        const nextPosition = movePreviewPosition(startPosition, {
          x: moveEvent.clientX - startX, y: moveEvent.clientY - startY,
        }, frameRect, bounds);
        livePositionRef.current = nextPosition;
        setLivePosition(nextPosition);
      },
      onCommit: () => {
        isDraggingRef.current = false;
        setIsDragging(false);
        const poemRect = poemBoxRef.current?.getBoundingClientRect();
        onPoemPositionChange(poemRect
          ? { ...measurePreviewElement(frameRect, poemRect), boxWidth: liveBoxWidth }
          : { ...livePositionRef.current, exportLeft: undefined, exportTop: undefined });
      },
      onCancel: () => {
        isDraggingRef.current = false;
        setIsDragging(false);
        setLivePosition(startPosition);
      },
    });
  };

  const handleResizePointerDown = (side: 'left' | 'right', event: ReactPointerEvent<HTMLDivElement>) => {
    const frameRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
    const boxRect = poemBoxRef.current?.getBoundingClientRect();
    if (!frameRect || !boxRect || (event.pointerType === 'mouse' && event.button !== 0)) return;

    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    const startX = event.clientX;
    const startPosition = livePosition;
    const startBoxWidth = liveBoxWidth;
    const liveStateRef = { current: { ...startPosition, boxWidth: startBoxWidth } };
    isResizingRef.current = true;
    setIsResizing(true);
    beginPointerInteraction(event.pointerId, {
      onMove: (moveEvent) => {
        const { positionX, boxWidth } = resizePreviewTextBox(side, frameRect, boxRect, moveEvent.clientX - startX);
        liveStateRef.current = { ...startPosition, positionX, boxWidth };
        setLivePosition((current) => ({ ...current, positionX }));
        setLiveBoxWidth(boxWidth);
      },
      onCommit: () => {
        isResizingRef.current = false;
        setIsResizing(false);
        const poemRect = poemBoxRef.current?.getBoundingClientRect();
        onPoemPositionChange(poemRect
          ? { ...measurePreviewElement(frameRect, poemRect), boxWidth: liveStateRef.current.boxWidth }
          : { ...liveStateRef.current, exportLeft: undefined, exportTop: undefined });
      },
      onCancel: () => {
        isResizingRef.current = false;
        setIsResizing(false);
        setLivePosition(startPosition);
        setLiveBoxWidth(startBoxWidth);
      },
    });
  };

  const handleResizeDoubleClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });
    setLiveBoxWidth(undefined);
    window.requestAnimationFrame(() => {
      const positioningRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
      const poemRect = poemBoxRef.current?.getBoundingClientRect();

      if (!positioningRect || !poemRect) {
        onPoemPositionChange({ boxWidth: undefined });
        return;
      }

      onPoemPositionChange({
        ...measurePreviewElement(positioningRect, poemRect),
        boxWidth: undefined,
      });
    });
  };

  const handlePoemKeyboardMove = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const key = event.key;
    if (!isArrowDirection(key)) return;
    event.preventDefault();
    event.stopPropagation();
    select({ kind: 'poem', id: 'poem' });

    const frameRect = poemFrameRef.current ? getPreviewPositioningRect(poemFrameRef.current) : null;
    const boxRect = poemBoxRef.current?.getBoundingClientRect();
    const bounds = getKeyboardDragBounds(frameRect, boxRect);

    if (event.altKey && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      // Both measurements must be in the same coordinate system. DOM rects
      // are already scaled by preview zoom; computed poemLayout.width is not.
      // If either DOM rect is missing, use unscaled layout dimensions for both.
      const nextWidth = resizePreviewTextBoxByKeyboard(
        liveBoxWidth,
        boxRect && frameRect ? boxRect.width : poemLayout.width,
        boxRect && frameRect ? frameRect.width : frameSize.width,
        key,
      );
      setLiveBoxWidth(nextWidth);
      onPoemPositionChange({ ...livePosition, boxWidth: nextWidth, exportLeft: undefined, exportTop: undefined });
      return;
    }

    const nextPosition = nudgePreviewPosition(livePosition, key, event.shiftKey, bounds);

    setLivePosition(nextPosition);
    onPoemPositionChange({ ...nextPosition, boxWidth: liveBoxWidth, exportLeft: undefined, exportTop: undefined });
  };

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

      <div
        ref={poemBoxRef}
        className="absolute z-10 pointer-events-none"
        style={{
          left: `${livePosition.positionX}%`,
          top: `${livePosition.positionY}%`,
          transform: 'translate(-50%, -50%)',
          width: `${poemLayout.width}px`,
          height: `${poemLayout.height}px`,
        }}
      >
        <div
          onPointerDown={handlePointerDown}
          onKeyDown={handlePoemKeyboardMove}
          onFocus={() => select({ kind: 'poem', id: 'poem' })}
          tabIndex={0}
          aria-label={t('poemBody')}
          className="pointer-events-auto relative flex cursor-move touch-none select-none flex-col items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(20, 169, 155,0.45)]"
        >
          {/* Hover/drag/resize border indicator — absolutely positioned, no effect on text layout */}
          {(selection?.kind === 'poem' || isDragging || isResizing) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute"
              style={{
                top: '-8px',
                left: '-8px',
                right: '-8px',
                bottom: '-8px',
                border: (isDragging || isResizing)
                  ? '1.5px solid rgba(255,255,255,0.95)'
                  : '1.5px dashed rgba(255,255,255,0.75)',
                borderRadius: '3px',
                boxShadow: (isDragging || isResizing)
                  ? '0 0 0 1.5px rgba(0,0,0,0.55), inset 0 0 0 1px rgba(0,0,0,0.25)'
                  : '0 0 0 1.5px rgba(0,0,0,0.4)',
                transition: 'border 0.12s ease, box-shadow 0.12s ease',
              }}
            >
              {/* Left resize handle */}
              <div
                className="pointer-events-auto absolute"
                style={{
                  left: '-5px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: '10px',
                  height: '28px',
                  cursor: 'ew-resize',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                onPointerDown={(e) => handleResizePointerDown('left', e)}
                onDoubleClick={handleResizeDoubleClick}
              >
                <div
                  style={{
                    width: '4px',
                    height: '20px',
                    borderRadius: '2px',
                    background: 'rgba(255,255,255,0.9)',
                    boxShadow: '0 0 0 1px rgba(0,0,0,0.5)',
                  }}
                />
              </div>
              {/* Right resize handle */}
              <div
                className="pointer-events-auto absolute"
                style={{
                  right: '-5px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: '10px',
                  height: '28px',
                  cursor: 'ew-resize',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                onPointerDown={(e) => handleResizePointerDown('right', e)}
                onDoubleClick={handleResizeDoubleClick}
              >
                <div
                  style={{
                    width: '4px',
                    height: '20px',
                    borderRadius: '2px',
                    background: 'rgba(255,255,255,0.9)',
                    boxShadow: '0 0 0 1px rgba(0,0,0,0.5)',
                  }}
                />
              </div>
            </div>
          )}
          <div
            ref={poemTextRef}
            className="max-w-full"
          >
            <div
              className="relative"
              style={{
                width: `${poemLayout.width}px`,
                height: `${poemLayout.height}px`,
              }}
            >
              {poemLayout.sections.map((section) => (
                <div
                  key={section.key}
                  data-poem-section={section.key}
                  className="absolute left-0 top-0"
                  style={{
                    left: `${section.x}px`,
                    top: `${section.y}px`,
                    opacity: section.opacity,
                  }}
                >
                  <TextLayoutBlock
                    layout={section.layout}
                    fontFamily={section.fontFamily}
                    fontSize={section.fontSize}
                    fontWeight={section.fontWeight}
                    color={textColor}
                    letterSpacing={section.letterSpacing}
                    lineHeight={section.lineHeight}
                    textShadow={sharedTextShadow}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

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
