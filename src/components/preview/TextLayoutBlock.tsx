import { forwardRef } from 'react';
import type { CSSProperties } from 'react';
import type { TextLayoutResult } from '../../textLayout';
import { isHandwritingFont } from '../../handwritingFont';
import { HandwritingLayoutCanvas } from './HandwritingLayoutCanvas';

interface TextLayoutBlockProps {
  layout: TextLayoutResult;
  fontFamily: string;
  fontSize: number;
  fontWeight?: number;
  color: string;
  letterSpacing: number;
  lineHeight: number;
  textShadow: string;
  /** Section name; in 手写 mode it keeps sections from being written identically. */
  sectionKey?: string;
}

export const TextLayoutBlock = forwardRef<HTMLDivElement, TextLayoutBlockProps>(function TextLayoutBlock(
  { layout, fontFamily, fontSize, fontWeight = 400, color, letterSpacing, lineHeight, textShadow, sectionKey = 'text' },
  ref,
) {
  const sharedTextStyle: CSSProperties = {
    fontFamily,
    fontSize: `${fontSize}px`,
    fontWeight,
    color,
    letterSpacing: `${letterSpacing}px`,
    lineHeight,
    textShadow,
    whiteSpace: 'pre',
  };

  return (
    <div
      ref={ref}
      className="relative"
      style={{
        width: `${layout.width}px`,
        height: `${layout.height}px`,
      }}
    >
      {isHandwritingFont(fontFamily) ? (
        <HandwritingLayoutCanvas
          layout={layout}
          fontFamily={fontFamily}
          fontSize={fontSize}
          fontWeight={fontWeight}
          color={color}
          letterSpacing={letterSpacing}
          textShadow={textShadow}
          seedKey={sectionKey}
        />
      ) : layout.writingMode === 'vertical-rl' ? (
        <svg
          data-vertical-text-layout="true"
          width={layout.width}
          height={layout.height}
          className="absolute left-0 top-0 overflow-visible"
          style={{ overflow: 'visible' }}
          role="img"
          aria-label={layout.items.map((item) => item.text).join('')}
        >
          {layout.items.map((item, index) => item.kind === 'vertical-segment' ? (
            <text
              key={`vertical-glyph-${index}`}
              data-original-char={item.text}
              x={item.startX}
              y={item.baselineY}
              transform={`translate(${item.x} ${item.y}) rotate(${item.rotation})${item.scaleX !== undefined ? ` scale(${item.scaleX} 1)` : ''}`}
              style={{
                fontFamily,
                fontSize: `${fontSize}px`,
                fontWeight,
                fill: color,
                letterSpacing: `${item.letterSpacing ?? letterSpacing}px`,
                textShadow,
                whiteSpace: 'pre',
              }}
            >{item.renderText}</text>
          ) : null)}
        </svg>
      ) : layout.items.map((item, index) => item.kind === 'horizontal-line' ? (
        <span
          key={`text-line-${index}`}
          className="absolute left-0 top-0"
          style={{
            ...sharedTextStyle,
            left: `${item.x}px`,
            top: `${item.y}px`,
          }}
        >
          {item.text}
        </span>
      ) : null)}
    </div>
  );
});
