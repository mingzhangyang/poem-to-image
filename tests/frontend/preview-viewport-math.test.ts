import test from 'node:test';
import assert from 'node:assert/strict';
import { clamp, getPreviewViewportGeometry, ZOOM_MIN, ZOOM_MAX, ZOOM_STEP } from '../../src/components/preview/previewViewportMath';

test('fitted artwork does not pan until it exceeds the viewport', () => {
  const input = {
    canvasWidth: 1000, canvasHeight: 800, scale: 0.5, previewZoom: 1,
    viewportSize: { width: 600, height: 500 },
  };
  assert.deepEqual(getPreviewViewportGeometry(input), {
    effectiveScale: 0.5, maxPanX: 0, maxPanY: 0, canPan: false,
  });
  assert.deepEqual(getPreviewViewportGeometry({ ...input, previewZoom: 2 }), {
    effectiveScale: 1, maxPanX: 200, maxPanY: 150, canPan: true,
  });
  assert.deepEqual(getPreviewViewportGeometry({ ...input, previewZoom: 2, canvasHeight: 200 }), {
    effectiveScale: 1, maxPanX: 200, maxPanY: 0, canPan: true,
  });
});

test('toolbar zoom and viewport pan use the same clamp and zoom bounds', () => {
  assert.equal(clamp(ZOOM_MIN - ZOOM_STEP, ZOOM_MIN, ZOOM_MAX), 0.7);
  assert.equal(clamp(ZOOM_MAX + ZOOM_STEP, ZOOM_MIN, ZOOM_MAX), 2);
  assert.equal(clamp(1.3, ZOOM_MIN, ZOOM_MAX), 1.3);
  assert.equal(clamp(-500, -200, 200), -200);
  assert.equal(clamp(500, -200, 200), 200);
  assert.equal(clamp(0, -200, 200), 0);
});
