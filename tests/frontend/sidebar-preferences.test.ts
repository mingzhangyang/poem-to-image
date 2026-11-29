import test from 'node:test';
import assert from 'node:assert/strict';
import { readSidebarPreferences, writeSidebarPreferences, SIDEBAR_GROUP_STORAGE_KEY, STYLE_TAB_STORAGE_KEY } from '../../src/hooks/sidebarPreferences';

test('legacy navigation preferences migrate without changing artwork', () => {
  for (const [old, panel, styleTab] of [
    ['templates', 'style', 'templates'], ['background', 'style', 'background'],
    ['canvasSize', 'canvas', 'templates'], ['decorations', 'elements', 'templates'],
    ['content', 'content', 'templates'], ['typography', 'typography', 'templates'],
    ['unknown', 'content', 'templates'],
  ]) {
    const data = new Map([[SIDEBAR_GROUP_STORAGE_KEY, old], ['artwork', 'unchanged']]);
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
    const result = readSidebarPreferences(storage);
    assert.deepEqual(result, { panel, styleTab });
    writeSidebarPreferences(storage, result);
    assert.deepEqual(readSidebarPreferences(storage), result);
    assert.equal(data.get('artwork'), 'unchanged');
  }
});
test('storage failures and invalid style tabs are safe', () => {
  assert.deepEqual(readSidebarPreferences({ getItem: () => { throw Error('blocked'); } }), { panel: 'content', styleTab: 'templates' });
  assert.deepEqual(readSidebarPreferences({ getItem: key => key === STYLE_TAB_STORAGE_KEY ? 'bad' : 'style' }), { panel: 'style', styleTab: 'templates' });
  assert.doesNotThrow(() => writeSidebarPreferences({ setItem: () => { throw Error('blocked'); } }, { panel: 'style', styleTab: 'background' }));
});
