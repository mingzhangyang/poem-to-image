import assert from 'node:assert/strict';
import test from 'node:test';
import { createTextLayout } from '../../src/textLayout';
test('compact vertical pitch and independent column gap', () => {
  const layout = createTextLayout({text:'浔阳江\n枫叶荻', writingMode:'vertical-rl',fontSize:40,lineHeight:0.85,letterSpacing:-4,columnGap:12}, {measureText:()=>({width:40,actualBoundingBoxLeft:0,actualBoundingBoxRight:40,actualBoundingBoxAscent:32,actualBoundingBoxDescent:8})});
  assert.equal(layout.items[1].y-layout.items[0].y,30);
  assert.equal(layout.items[0].x-layout.items[3].x,52);
  assert.equal(layout.height,94);
});
