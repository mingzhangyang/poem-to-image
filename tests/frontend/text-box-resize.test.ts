import assert from 'node:assert/strict';
import test from 'node:test';
import { createTextBoxLayout, type TextLayoutMeasurer } from '../../src/textLayout';
import { getCanvasTextOrigin, mergePositionUpdate, positionToCanvasPoint, resizePreviewTextBoxByKeyboard } from '../../src/positioningRect';
import { resizeTextBoxFromPointer, resolveTextBoxBounds } from '../../src/textBoxGeometry';

const measurer: TextLayoutMeasurer = {
  measureText(text) {
    const width = Array.from(text).length * 10;
    return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width,
      actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 };
  },
};
const typography = { fontSize: 10, lineHeight: 1, letterSpacing: 0 };

test('horizontal width wraps; height reserves space without modifying glyph positions', () => {
  const input = { ...typography, text: 'abcd', writingMode: 'horizontal-tb' as const };
  const natural = createTextBoxLayout(input, measurer, { width: 20 });
  const taller = createTextBoxLayout(input, measurer, { width: 20, height: 40 });
  assert.deepEqual(natural.items.map(item => item.text), ['ab', 'cd']);
  assert.equal(natural.height, 20);
  assert.equal(taller.height, 40);
  assert.deepEqual(taller.items, natural.items);
  assert.equal(createTextBoxLayout(input, measurer, { width: 5 }).width, 10);
});

test('vertical height reflows while width preserves right alignment and never drops text', () => {
  const input = { ...typography, text: '甲乙，丙丁', writingMode: 'vertical-rl' as const };
  const tall = createTextBoxLayout(input, measurer, { height: 50 });
  const short = createTextBoxLayout(input, measurer, { height: 20 });
  const wide = createTextBoxLayout(input, measurer, { height: 20, width: 60 });
  assert.equal(tall.width, 10);
  assert.equal(short.width, 30);
  assert.equal(short.items.map(item => item.text).join(''), input.text);
  assert.equal(short.items[1].x, short.items[2].x); // punctuation follows its glyph
  assert.equal(wide.width, 60);
  assert.deepEqual(wide.items.map(item => item.y), short.items.map(item => item.y));
  assert.equal(wide.items[0].x - short.items[0].x, 30);
});

test('vertical wrapping preserves explicit lines, combined numbers and oversized mixed-script runs', () => {
  const layout = createTextBoxLayout({ ...typography, text: '甲18乙\nABC丙', writingMode: 'vertical-rl' },
    measurer, { height: 20 });
  assert.deepEqual(layout.items.map(item => item.text), ['甲', '18', '乙', 'ABC', '丙']);
  assert.ok(layout.height >= 30); // indivisible rotated run is not clipped
  const number = layout.items[1];
  assert.equal(number.kind, 'vertical-segment');
  if (number.kind === 'vertical-segment') assert.equal(number.rotation, 0);
  const explicit = createTextBoxLayout({ ...typography, text: '甲乙\n丙丁', writingMode: 'vertical-rl' },
    measurer, { height: 100 });
  assert.equal(explicit.width, 20);
});

const frame = { width: 500, height: 400 };
const dimensions = { boxWidth: 40, boxHeight: 25 };
const position = { positionX: 50, positionY: 50 };
const layoutForSize = (boxWidth: number | undefined, boxHeight: number | undefined) => ({
  width: (boxWidth ?? 40) * frame.width / 100, height: (boxHeight ?? 25) * frame.height / 100,
});

for (const zoom of [0.7, 1, 2]) {
  test(`four edge anchors and independent dimensions at zoom ${zoom}`, () => {
    const visual = { left: 20, top: 30, width: frame.width * zoom, height: frame.height * zoom };
    const box = { left: 20 + 150 * zoom, right: 20 + 350 * zoom, top: 30 + 150 * zoom, bottom: 30 + 250 * zoom };
    const right = resizeTextBoxFromPointer('right', visual, box, 50 * zoom, dimensions, position, frame, layoutForSize);
    assert.ok(Math.abs(right.boxWidth! - 50) < 1e-9);
    assert.ok(Math.abs(right.positionX - 55) < 1e-9);
    assert.equal(right.boxHeight, 25);
    assert.equal(right.positionY, 50);
    const left = resizeTextBoxFromPointer('left', visual, box, -50 * zoom, dimensions, position, frame, layoutForSize);
    assert.ok(Math.abs(left.positionX - 45) < 1e-9);
    const bottom = resizeTextBoxFromPointer('bottom', visual, box, 40 * zoom, dimensions, position, frame, layoutForSize);
    assert.ok(Math.abs(bottom.boxHeight! - 35) < 1e-9);
    assert.ok(Math.abs(bottom.positionY - 55) < 1e-9);
    assert.equal(bottom.boxWidth, 40);
    assert.equal(bottom.positionX, 50);
    const top = resizeTextBoxFromPointer('top', visual, box, -40 * zoom, dimensions, position, frame, layoutForSize);
    assert.ok(Math.abs(top.positionY - 45) < 1e-9);
  });
}

test('anchor uses actual reflowed extent rather than requested extent', () => {
  const next = resizeTextBoxFromPointer('top', { left: 0, top: 0, ...frame },
    { left: 150, right: 350, top: 150, bottom: 250 }, 20, dimensions, position, frame,
    () => ({ width: 200, height: 140 }));
  assert.equal(next.boxHeight, 20);
  assert.equal(next.positionY, 45); // 62.5% fixed bottom minus half of 35% actual height
});

test('height is persisted independently and invalidates measured export anchors', () => {
  const bounds = resolveTextBoxBounds({ boxWidth: 40, boxHeight: 25 }, frame);
  assert.deepEqual(bounds, { width: 200, height: 100 });
  assert.deepEqual(resolveTextBoxBounds({}, frame, true), { width: 500, height: undefined });
  assert.equal(resizePreviewTextBoxByKeyboard(undefined, 100, 400, 'ArrowDown'), 27);
  assert.equal(resizePreviewTextBoxByKeyboard(27, 100, 400, 'ArrowUp'), 25);
  const next = mergePositionUpdate({ ...position, ...dimensions, exportLeft: 30, exportTop: 37.5 }, { boxHeight: undefined });
  assert.equal(next.boxWidth, 40);
  assert.equal(next.boxHeight, undefined);
  assert.equal(next.exportLeft, undefined);
  assert.equal(next.exportTop, undefined);
});

test('tight vertical spacing wraps by painted ink instead of logical pitch', () => {
  const input = { ...typography, text: '甲乙', writingMode: 'vertical-rl' as const, verticalCharacterGap: -50 };
  const layout = createTextBoxLayout(input, measurer, { height: 10 });
  assert.equal(layout.width, 20);
  assert.equal(layout.height, 10);
  assert.deepEqual(layout.items.map(item => item.text), ['甲', '乙']);
  assert.notEqual(layout.items[0].x, layout.items[1].x);
  for (const item of layout.items) {
    assert.equal(item.kind, 'vertical-segment');
    if (item.kind !== 'vertical-segment') continue;
    assert.equal(item.y + item.inkTopY, 0);
    assert.equal(item.y + item.inkBottomY, 10);
  }
  const widerHeight = createTextBoxLayout(input, measurer, { height: 15 });
  assert.equal(widerHeight.width, 10);
  assert.equal(widerHeight.height, 15);
});

test('wrapped columns with different ink extents fit without changing legal breaks', () => {
  const varied: TextLayoutMeasurer = {
    measureText(text) {
      const metrics = measurer.measureText(text);
      return text === '甲' ? metrics : { ...metrics, actualBoundingBoxAscent: 4, actualBoundingBoxDescent: 1 };
    },
  };
  const layout = createTextBoxLayout({ ...typography, text: '甲\n乙丙', writingMode: 'vertical-rl', verticalCharacterGap: -50 },
    varied, { height: 10 });
  assert.equal(layout.width, 20);
  assert.equal(layout.height, 10);
  assert.deepEqual(layout.items.map(item => item.text), ['甲', '乙', '丙']);
  for (const item of layout.items) {
    assert.equal(item.kind, 'vertical-segment');
    if (item.kind !== 'vertical-segment') continue;
    assert.ok(item.y + item.inkTopY >= 0);
    assert.ok(item.y + item.inkBottomY <= 10);
  }
});

test('tight stacked blocks fit the height budget; oversized atoms remain intact', () => {
  const input = { ...typography, text: '甲乙\n丙丁', writingMode: 'vertical-rl' as const,
    verticalCharacterGap: -50, verticalBlocks: 2, verticalBlockGap: 3 };
  const layout = createTextBoxLayout(input, measurer, { height: 23 });
  assert.equal(layout.width, 20);
  assert.equal(layout.height, 23);
  assert.deepEqual(layout.items.map(item => item.text), ['甲', '乙', '丙', '丁']);
  assert.deepEqual(layout.items.map(item => item.y), [5, 5, 18, 18]);
  const oversized = createTextBoxLayout({ ...input, text: '甲ABC乙', verticalBlocks: 1 }, measurer, { height: 10 });
  assert.deepEqual(oversized.items.map(item => item.text), ['甲', 'ABC', '乙']);
  assert.equal(oversized.width, 30);
  assert.equal(oversized.height, 30);
  const punctuation = createTextBoxLayout({ ...input, text: '甲，乙', verticalBlocks: 1 }, measurer, { height: 10 });
  assert.equal(punctuation.items[0].x, punctuation.items[1].x);
  assert.notEqual(punctuation.items[1].x, punctuation.items[2].x);
  assert.equal(punctuation.height, 15);
});

for (const zoom of [0.7, 1, 2]) {
  test(`vertical pointer reflow near right edge stays in preview and export at zoom ${zoom}`, () => {
    const square = { width: 400, height: 400 };
    const input = { ...typography, fontSize: 20, text: '甲'.repeat(20), writingMode: 'vertical-rl' as const };
    const metrics: TextLayoutMeasurer = { measureText: text => ({ width: 20 * Array.from(text).length,
      actualBoundingBoxLeft: 0, actualBoundingBoxRight: 20 * Array.from(text).length,
      actualBoundingBoxAscent: 16, actualBoundingBoxDescent: 4 }) };
    const layoutAt = (boxWidth: number | undefined, boxHeight: number | undefined) => createTextBoxLayout(input, metrics,
      resolveTextBoxBounds({ boxWidth, boxHeight }, square));
    const original = layoutAt(undefined, undefined);
    assert.equal(original.width, 20);
    assert.equal(original.height, 400);
    const next = resizeTextBoxFromPointer('bottom', { left: 10, top: 20, width: 400 * zoom, height: 400 * zoom },
      { left: 10 + 350 * zoom, right: 10 + 370 * zoom, top: 20, bottom: 20 + 400 * zoom },
      -360 * zoom, {}, { positionX: 90, positionY: 50 }, square, layoutAt);
    assert.ok(Math.abs(next.positionX - 75) < 1e-9);
    assert.ok(Math.abs(next.positionY - 5) < 1e-9);
    const layout = layoutAt(next.boxWidth, next.boxHeight);
    assert.equal(layout.width, 200);
    assert.ok(Math.abs(layout.height - 40) < 1e-9);
    const exportCenter = positionToCanvasPoint({ x: 12, y: 18, ...square }, next);
    // Custom text export translates to the saved center, then paints its box.
    assert.ok(Math.abs(exportCenter.x + layout.width / 2 - 412) < 1e-9);
    assert.ok(Math.abs(exportCenter.y - layout.height / 2 - 18) < 1e-9);
  });
}

test('horizontal reflow clamps the vertical center and preserves the left anchor', () => {
  const square = { width: 400, height: 400 };
  const input = { ...typography, text: '甲'.repeat(40), writingMode: 'horizontal-tb' as const };
  const layoutAt = (boxWidth: number | undefined, boxHeight: number | undefined) => createTextBoxLayout(input, measurer,
    resolveTextBoxBounds({ boxWidth, boxHeight }, square));
  const next = resizeTextBoxFromPointer('right', { left: 0, top: 0, ...square },
    { left: 0, right: 400, top: 355, bottom: 365 }, -380, { boxWidth: 100 },
    { positionX: 50, positionY: 90 }, square, layoutAt);
  const layout = layoutAt(next.boxWidth, next.boxHeight);
  assert.equal(layout.height, 200);
  assert.equal(next.positionY, 75);
  assert.deepEqual(getCanvasTextOrigin({ x: 0, y: 0, ...square }, next, layout), { x: 0, y: 200 });
});

test('an unavoidable oversized orthogonal extent is centered without changing the dragged anchor', () => {
  const next = resizeTextBoxFromPointer('left', { left: 0, top: 0, ...frame },
    { left: 150, right: 350, top: 10, bottom: 110 }, 50, dimensions,
    { positionX: 50, positionY: 15 }, frame, () => ({ width: 150, height: 500 }));
  assert.equal(next.positionX, 55);
  assert.equal(next.positionY, 50);
  assert.equal(next.boxHeight, 25);
});
