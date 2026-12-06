import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampToDragBounds,
  didFontReadyChangeTextBox,
  didTextBoxDimensionsChange,
  getAnchoredDragBounds,
  getCanvasPositioningRect,
  getCanvasTextOrigin,
  getKeyboardDragBounds,
  getPreviewDragBounds,
  getPreviewPositioningRect,
  isArrowDirection,
  measurePreviewElement,
  mergePositionUpdate,
  movePreviewPosition,
  nudgePreviewPosition,
  positionToCanvasPoint,
  resizePreviewTextBox,
  resizePreviewTextBoxByKeyboard,
  type FontLayoutMeasurement,
} from '../../src/positioningRect';

test('preview content rectangle scales CSS border widths with the visual transform', () => {
  const g = globalThis as Record<string, unknown>;
  const previousWindow = g.window;
  g.window = {
    getComputedStyle: () => ({
      borderLeftWidth: '4px', borderRightWidth: '6px',
      borderTopWidth: '2px', borderBottomWidth: '8px',
    }),
  };
  try {
    const fakeElement = {
      offsetWidth: 400,
      offsetHeight: 300,
      getBoundingClientRect: () => ({
        left: 100, top: 80, width: 200, height: 150,
      }),
    } as unknown as HTMLElement;
    assert.deepEqual(getPreviewPositioningRect(fakeElement), {
      left: 102,
      top: 81,
      width: 195,
      height: 145,
    });
  } finally {
    if (previousWindow === undefined) delete g.window;
    else g.window = previousWindow;
  }
});

test('drag bounds match measured preview element and cannot exceed canvas extent', () => {
  const frame = { left: 100, top: 60, width: 400, height: 200 };
  const bounds = getPreviewDragBounds(frame, { width: 80, height: 100 });
  assert.deepEqual(bounds, {
    minPositionX: 10, maxPositionX: 90,
    minPositionY: 25, maxPositionY: 75,
  });
  assert.deepEqual(movePreviewPosition({ positionX: 50, positionY: 50 }, { x: 100, y: -200 }, frame, bounds), {
    positionX: 75, positionY: 25,
  });
  assert.deepEqual(clampToDragBounds({ positionX: 999, positionY: -5 }, bounds), {
    positionX: 90, positionY: 25,
  });
  const huge = getPreviewDragBounds(frame, { width: 900, height: 400 });
  assert.equal(huge.minPositionX, 50);
  assert.equal(huge.maxPositionX, 50);
  assert.equal(huge.minPositionY, 50);
  assert.equal(huge.maxPositionY, 50);
});

test('anchored drag bounds let an off-centre box reach every frame edge', () => {
  const frame = { left: 100, top: 60, width: 400, height: 200 };
  // Anchor at (300, 160); the box spans 20 px left, 60 px right, 10 px up, 30 px down of it.
  const bounds = getAnchoredDragBounds(frame, { left: 280, right: 360, top: 150, bottom: 190 }, { x: 300, y: 160 });
  assert.deepEqual(bounds, {
    minPositionX: 5, maxPositionX: 85,
    minPositionY: 5, maxPositionY: 85,
  });
  // A box wider than the frame is centred on that axis.
  const wide = getAnchoredDragBounds(frame, { left: 0, right: 600, top: 150, bottom: 170 }, { x: 200, y: 160 });
  assert.equal(wide.minPositionX, wide.maxPositionX);
  assert.equal(wide.minPositionX, 25);
});

test('anchored drag bounds can extend past the frame to a larger limit, such as the canvas padding', () => {
  // A 400 × 200 frame inside 40 px of canvas padding.
  const frame = { left: 140, top: 100, width: 400, height: 200 };
  const canvas = { left: 100, top: 60, width: 480, height: 280 };
  const bounds = getAnchoredDragBounds(frame, { left: 320, right: 360, top: 190, bottom: 210 }, { x: 340, y: 200 }, canvas);
  const expected = { minPositionX: -5, maxPositionX: 105, minPositionY: -15, maxPositionY: 115 };
  for (const [key, value] of Object.entries(expected)) {
    assert.ok(Math.abs(bounds[key as keyof typeof bounds] - value) < 1e-9, `${key}: ${bounds[key as keyof typeof bounds]}`);
  }
});

test('arrow keys and modifier steps have identical bounds for poem and decorations', () => {
  const bounds = getKeyboardDragBounds(null, null);
  assert.deepEqual(bounds, {
    minPositionX: 0, maxPositionX: 100, minPositionY: 0, maxPositionY: 100,
  });
  assert.equal(isArrowDirection('ArrowLeft'), true);
  assert.equal(isArrowDirection('ArrowEnter'), false);
  const start = { positionX: 50, positionY: 50 };
  assert.deepEqual(nudgePreviewPosition(start, 'ArrowLeft', false, bounds), {
    positionX: 49, positionY: 50,
  });
  assert.deepEqual(nudgePreviewPosition(start, 'ArrowUp', true, bounds), {
    positionX: 50, positionY: 47,
  });
  assert.deepEqual(nudgePreviewPosition({ positionX: 99, positionY: 1 }, 'ArrowRight', true, bounds), {
    positionX: 100, positionY: 1,
  });
});

test('preview measured origin maps to exactly the same Canvas pixel origin', () => {
  const previewFrame = { left: 100, top: 80, width: 500, height: 250 };
  const box = { left: 250, right: 350, top: 130, bottom: 180 };
  const pos = measurePreviewElement(previewFrame, box);
  assert.deepEqual(pos, {
    positionX: 40, positionY: 30, exportLeft: 30, exportTop: 20,
  });
  const canvasFrame = { x: 50, y: 25, width: 1000, height: 500 };
  const origin = getCanvasTextOrigin(canvasFrame, pos, { width: 200, height: 100 });
  assert.deepEqual(origin, { x: 350, y: 125 });
  const center = positionToCanvasPoint(canvasFrame, pos);
  assert.deepEqual(center, { x: 450, y: 175 });
  const restoredCenter = getCanvasTextOrigin(
    canvasFrame, { positionX: 40, positionY: 30 }, { width: 200, height: 100 },
  );
  assert.deepEqual(restoredCenter, { x: 350, y: 125 });
});

test('poem and custom text resize use identical pointer and keyboard math', () => {
  const frame = { left: 100, top: 60, width: 600, height: 400 };
  const box = { left: 200, right: 400 };
  assert.deepEqual(resizePreviewTextBox('left', frame, box, 50), {
    positionX: 37.5, boxWidth: 25,
  });
  assert.deepEqual(resizePreviewTextBox('right', frame, box, -500), {
    positionX: (130 / 600) * 100, boxWidth: 10,
  });
  assert.equal(resizePreviewTextBoxByKeyboard(20, 100, 600, 'ArrowRight'), 22);
  assert.equal(resizePreviewTextBoxByKeyboard(undefined, 120, 600, 'ArrowLeft'), 18);
  assert.equal(resizePreviewTextBoxByKeyboard(100, 100, 600, 'ArrowRight'), 100);
});

test('first keyboard resize is independent of preview zoom when boxWidth is unset', () => {
  for (const zoom of [0.7, 1, 2]) {
    // Simulate the values returned by getBoundingClientRect at each zoom.
    const boxWidth = 100 * zoom;
    const frameWidth = 500 * zoom;
    assert.equal(resizePreviewTextBoxByKeyboard(undefined, boxWidth, frameWidth, 'ArrowLeft'), 18);
    assert.equal(resizePreviewTextBoxByKeyboard(undefined, boxWidth, frameWidth, 'ArrowRight'), 22);
    assert.equal(resizePreviewTextBoxByKeyboard(30, boxWidth, frameWidth, 'ArrowLeft'), 28);
    // A full-width poem starts at 100%, independently of magnification.
    assert.equal(resizePreviewTextBoxByKeyboard(undefined, frameWidth, frameWidth, 'ArrowLeft'), 98);
  }
});

test('position and width edits invalidate stale measured export anchors', () => {
  const original = {
    positionX: 42, positionY: 66, boxWidth: 40,
    exportLeft: 20, exportTop: 30,
  };
  assert.deepEqual(mergePositionUpdate(original, { positionX: 43 }), {
    ...original, positionX: 43, exportLeft: undefined, exportTop: undefined,
  });
  assert.deepEqual(mergePositionUpdate(original, { boxWidth: 45 }), {
    ...original, boxWidth: 45, exportLeft: undefined, exportTop: undefined,
  });
  assert.deepEqual(mergePositionUpdate(original, { positionX: 55, exportLeft: 44, exportTop: 33 }), {
    ...original, positionX: 55, exportLeft: 44, exportTop: 33,
  });
  assert.deepEqual(mergePositionUpdate(original, {}), original);
});

test('font-ready reflow clears measured origins only when text dimensions change', () => {
  const before = { revision: 0, width: 240, height: 120 };
  assert.equal(didFontReadyChangeTextBox(before, { revision: 1, width: 240, height: 120 }), false);
  assert.equal(didFontReadyChangeTextBox(before, { revision: 0, width: 250, height: 120 }), false);
  assert.equal(didFontReadyChangeTextBox(before, { revision: 1, width: 250, height: 120 }), true);
  assert.equal(didFontReadyChangeTextBox(before, { revision: 1, width: 240, height: 130 }), true);

  const anchored = { positionX: 44, positionY: 56, exportLeft: 22, exportTop: 18 };
  assert.deepEqual(
    mergePositionUpdate(anchored, { exportLeft: undefined, exportTop: undefined }),
    { ...anchored, exportLeft: undefined, exportTop: undefined },
  );
});

test('drag then already-loaded section/global weight reflow keeps Canvas export centered', () => {
  const previewFrame = { left: 100, top: 80, width: 500, height: 250 };
  const dragged = measurePreviewElement(previewFrame, {
    left: 250, right: 350, top: 130, bottom: 180,
  });
  const canvasFrame = { x: 50, y: 25, width: 1000, height: 500 };
  const before: FontLayoutMeasurement = { revision: 7, width: 200, height: 100 };
  assert.deepEqual(getCanvasTextOrigin(canvasFrame, dragged, before), { x: 350, y: 125 });

  // Both changes can rewrap near a line break with no font loading event.
  const reflows: ReadonlyArray<readonly [string, FontLayoutMeasurement]> = [
    ['section weight', { revision: 7, width: 260, height: 130 }],
    ['global weight', { revision: 7, width: 240, height: 160 }],
  ];
  for (const [kind, next] of reflows) {
    assert.equal(didFontReadyChangeTextBox(before, next), false, kind);
    assert.equal(didTextBoxDimensionsChange(before, next), true, kind);
    const position = mergePositionUpdate(dragged, { exportLeft: undefined, exportTop: undefined });
    const centered = getCanvasTextOrigin(canvasFrame, position, next);
    assert.deepEqual(centered, {
      x: 450 - next.width / 2,
      y: 175 - next.height / 2,
    }, `${kind} should follow the same percentage center as the preview`);
    assert.notDeepEqual(getCanvasTextOrigin(canvasFrame, dragged, next), centered,
      `${kind} would be misaligned if the old measured anchors were kept`);
  }

  const fontReadyOnly: FontLayoutMeasurement = { revision: 8, width: 200, height: 100 };
  assert.equal(didTextBoxDimensionsChange(before, fontReadyOnly), false,
    'font readiness without layout change should preserve a valid anchor');
});

test('inset border positioning uses the same content extent for Canvas export', () => {
  const rect = { x: 64, y: 64, width: 472, height: 672 };
  const inset = getCanvasPositioningRect(rect, true, 'solid', 6);
  assert.deepEqual(inset, { x: 70, y: 70, width: 460, height: 660 });
  const hidden = getCanvasPositioningRect(rect, false, 'solid', 6);
  assert.deepEqual(hidden, rect);
});

test('vertical height resize keeps the opposite edge and clamps to two characters and the frame', async () => {
  const { resizePreviewTextBoxHeight, resizePreviewTextBoxHeightByKeyboard } = await import('../../src/positioningRect');
  const frame = { left: 0, top: 100, width: 400, height: 1000 };
  const box = { top: 300, bottom: 500 };
  // Drag the bottom edge down 300px: top stays at 200 (frame-relative).
  assert.deepEqual(resizePreviewTextBoxHeight('bottom', frame, box, 300, 80), { positionY: 45, boxHeight: 50 });
  // Drag the top edge up 100px: bottom stays at 400.
  assert.deepEqual(resizePreviewTextBoxHeight('top', frame, box, -100, 80), { positionY: 25, boxHeight: 30 });
  // Minimum height wins over a drag past the opposite edge.
  assert.deepEqual(resizePreviewTextBoxHeight('bottom', frame, box, -500, 80), { positionY: 24, boxHeight: 8 });
  // The moving edge stops at the frame.
  assert.deepEqual(resizePreviewTextBoxHeight('bottom', frame, box, 5000, 80), { positionY: 60, boxHeight: 80 });
  assert.deepEqual(resizePreviewTextBoxHeight('top', frame, box, -5000, 80), { positionY: 20, boxHeight: 40 });

  // Keyboard: start from the measured height, 2% per step, within limits.
  assert.equal(resizePreviewTextBoxHeightByKeyboard(undefined, 200, 1000, 'ArrowDown', 8), 22);
  assert.equal(resizePreviewTextBoxHeightByKeyboard(undefined, 200, 1000, 'ArrowUp', 8), 18);
  assert.equal(resizePreviewTextBoxHeightByKeyboard(9, 200, 1000, 'ArrowUp', 8), 8);
  assert.equal(resizePreviewTextBoxHeightByKeyboard(99, 200, 1000, 'ArrowDown', 8), 100);
});

test('a box height change invalidates measured export anchors', async () => {
  const { mergePositionUpdate } = await import('../../src/positioningRect');
  const current = { positionX: 50, positionY: 50, exportLeft: 10, exportTop: 20, boxWidth: 30 };
  assert.deepEqual(mergePositionUpdate(current, { boxHeight: 40, boxWidth: undefined }), {
    positionX: 50, positionY: 50, exportLeft: undefined, exportTop: undefined, boxWidth: undefined, boxHeight: 40,
  });
});
