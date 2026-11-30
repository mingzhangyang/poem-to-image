export const ZOOM_MIN = 0.7;
export const ZOOM_MAX = 2.0;
export const ZOOM_STEP = 0.1;

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

interface ViewportGeometryInput {
  canvasWidth: number;
  canvasHeight: number;
  scale: number;
  previewZoom: number;
  viewportSize: { width: number; height: number };
}

/** Pan is bounded in CSS pixels after fitting and user zoom. */
export function getPreviewViewportGeometry({
  canvasWidth, canvasHeight, scale, previewZoom, viewportSize,
}: ViewportGeometryInput) {
  const effectiveScale = scale * previewZoom;
  const scaledWidth = canvasWidth * effectiveScale;
  const scaledHeight = canvasHeight * effectiveScale;
  const maxPanX = Math.max((scaledWidth - viewportSize.width) / 2, 0);
  const maxPanY = Math.max((scaledHeight - viewportSize.height) / 2, 0);
  const canPan = maxPanX > 0 || maxPanY > 0;
  return { effectiveScale, maxPanX, maxPanY, canPan };
}
