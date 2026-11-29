import assert from 'node:assert/strict';
import test from 'node:test';
import { createTextLayout } from '../../src/textLayout';

const measurer = {
  measureText: (value: string) => ({
    width: Array.from(value).length * 20,
    actualBoundingBoxLeft: 0,
    actualBoundingBoxRight: Array.from(value).length * 20,
    actualBoundingBoxAscent: 16,
    actualBoundingBoxDescent: 4,
  }),
};
const layout = (text: string, verticalBlocks: number, verticalBlockGap = 40) => createTextLayout({
  text, writingMode: 'vertical-rl', fontSize: 20, lineHeight: 1.5,
  letterSpacing: 0, columns: 1, columnGap: 5, verticalBlocks, verticalBlockGap,
}, measurer);

test('stanza separator stays a blank column, not a third vertical block', () => {
  const text = '\u7532\u4e59\n\n\u4e19\u4e01';
  const two = layout(text, 2);
  assert.equal(two.width, 45);
  assert.equal(two.height, 160);
  assert.deepEqual(two.items.map(({ text, x, y }) => [text, x, y]), [
    ['\u7532', 35, 15], ['\u4e59', 35, 45], [' ', 10, 15],
    ['\u4e19', 35, 115], ['\u4e01', 35, 145],
  ]);
  for (const count of [3, 4]) assert.deepEqual(layout(text, count), two);
});

test('leading, trailing and consecutive blank columns preserve order without blank blocks', () => {
  const text = '\n\u7532\n \n\n\u4e59\n\n\u4e19\n';
  const expectedText = [' ', '\u7532', ' ', ' ', '\u4e59', ' ', '\u4e19', ' '];
  for (const count of [2, 3, 4]) {
    const result = layout(text, count);
    assert.deepEqual(result.items.map(item => item.text), expectedText);
    const visibleRows = new Set(result.items.filter(item => item.text.trim()).map(item => item.y));
    const allRows = new Set(result.items.map(item => item.y));
    assert.equal(visibleRows.size, Math.min(count, 3));
    assert.deepEqual(allRows, visibleRows);
    assert.equal(result.height, visibleRows.size * 30 + (visibleRows.size - 1) * 40);
  }
});

test('one visible line or entirely blank content retains single-block geometry', () => {
  for (const text of ['\n\u7532\u4e59\n\n', '\n \n\t\n', '']) {
    const one = layout(text, 1);
    for (const count of [2, 3, 4]) assert.deepEqual(layout(text, count, 200), one);
  }
});

test('all short patterns of blank and nonblank columns retain only visible blocks', () => {
  for (let length = 1; length <= 8; length += 1) {
    for (let mask = 1; mask < 2 ** length; mask += 1) {
      const lines = Array.from({ length }, (_, i) => mask & (1 << i) ? '\u7532' : '');
      const visibleCount = lines.filter(Boolean).length;
      for (const count of [2, 3, 4]) {
        const result = layout(lines.join('\n'), count);
        const rows = new Set(result.items.filter(item => item.text.trim()).map(item => item.y));
        assert.equal(rows.size, Math.min(count, visibleCount));
        assert.deepEqual(new Set(result.items.map(item => item.y)), rows);
        assert.deepEqual(result.items.map(item => item.text), lines.map(line => line || ' '));
      }
    }
  }
});
