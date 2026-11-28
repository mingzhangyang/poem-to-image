import assert from 'node:assert/strict';
import test from 'node:test';
import { handleTemplateNameKey } from '../../src/templateNameKeyboard.ts';

function runKey(key: string, isComposing = false, keyCode = 0) {
  const calls: string[] = [];
  handleTemplateNameKey({
    key, keyCode, nativeEvent: { isComposing },
    preventDefault: () => { calls.push('preventDefault'); },
  }, () => { calls.push('submit'); }, () => { calls.push('cancel'); });
  return calls;
}

for (const key of ['Enter', 'Escape']) {
  test(`${key} during IME composition remains entirely native`, () => {
    assert.deepEqual(runKey(key, true), []);
  });
  test(`${key} with legacy IME keyCode 229 remains entirely native`, () => {
    assert.deepEqual(runKey(key, false, 229), []);
  });
}

test('ordinary Enter prevents the default before submitting', () => {
  assert.deepEqual(runKey('Enter', false, 13), ['preventDefault', 'submit']);
});

test('ordinary Escape still cancels editing', () => {
  assert.deepEqual(runKey('Escape', false, 27), ['cancel']);
});

test('unrelated keys do not run template commands', () => {
  assert.deepEqual(runKey('a'), []);
  assert.deepEqual(runKey('ArrowDown'), []);
});
