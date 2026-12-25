import { useEffect, useRef, useState } from 'react';
import type { TextLayoutResult } from '../../textLayout';
import { ensureFontLoaded } from '../../fontLoader';
import { HANDWRITING_FALLBACK_FONT } from '../../handwritingFont';

interface HandwritingLayoutCanvasProps {
  layout: TextLayoutResult;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  letterSpacing: number;
  textShadow: string;
  seedKey: string;
}

type HandwritingModule = typeof import('../../handwriting');

/** CSS text-shadow list → filter drop-shadow list (canvas has no text-shadow). */
function shadowToFilter(textShadow: string) {
  if (!textShadow || textShadow === 'none') return undefined;
  return textShadow.split(/,(?![^(]*\))/).map((part) => `drop-shadow(${part.trim()})`).join(' ');
}

/**
 * Preview of a poem section in 手写 mode. It paints the same layout with the
 * same code as the canvas export (handwriting.ts), on a canvas slightly larger
 * than the layout because brush ink can reach past a character's box.
 */
export function HandwritingLayoutCanvas({
  layout, fontFamily, fontSize, fontWeight, color, letterSpacing, textShadow, seedKey,
}: HandwritingLayoutCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [module, setModule] = useState<HandwritingModule | null>(null);
  const [dataRevision, setDataRevision] = useState(0);
  const text = layout.items.map((item) => item.text).join('');
  // Long strokes can pass the em box by almost a quarter of it.
  const overhang = Math.ceil(fontSize * 0.25);

  useEffect(() => {
    let alive = true;
    ensureFontLoaded(HANDWRITING_FALLBACK_FONT);
    void import('../../handwriting').then((loaded) => { if (alive) setModule(loaded); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!module || module.handwritingGlyphsReady(text)) return;
    let alive = true;
    module.loadHandwritingGlyphs(text)
      .then(() => { if (alive) setDataRevision((value) => value + 1); })
      .catch(() => {
        // Network failure: characters without data are drawn in the fallback face.
      });
    return () => { alive = false; };
  }, [module, text]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !module) return;
    const ratio = Math.min(3, (window.devicePixelRatio || 1) * 1.5);
    const cssWidth = layout.width + overhang * 2;
    const cssHeight = layout.height + overhang * 2;
    canvas.width = Math.max(1, Math.round(cssWidth * ratio));
    canvas.height = Math.max(1, Math.round(cssHeight * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    module.paintHandwrittenLayout(ctx, layout, { fontFamily, fontSize, fontWeight, color, letterSpacing, seedKey }, overhang, overhang);
  }, [module, dataRevision, layout, fontFamily, fontSize, fontWeight, color, letterSpacing, seedKey, overhang]);

  return (
    <canvas
      ref={canvasRef}
      data-handwriting-layout="true"
      role="img"
      aria-label={text}
      className="pointer-events-none absolute"
      style={{
        left: -overhang,
        top: -overhang,
        width: layout.width + overhang * 2,
        height: layout.height + overhang * 2,
        filter: shadowToFilter(textShadow),
      }}
    />
  );
}
