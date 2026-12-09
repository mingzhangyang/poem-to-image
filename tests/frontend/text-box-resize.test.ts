import assert from 'node:assert/strict';
import test from 'node:test';
import { createTextBoxLayout, type TextLayoutMeasurer } from '../../src/textLayout';
import { mergePositionUpdate, resizePreviewTextBoxByKeyboard } from '../../src/positioningRect';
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
