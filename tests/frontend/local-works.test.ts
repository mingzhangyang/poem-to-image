import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultEditorDocument } from '../../src/editor/defaultDocument';
import { localOpenNonce, prepareLocalOpen, takeLocalOpen, withoutLocalOpenNonce } from '../../src/localWorks/navigation';
import { artworkOnly, isLocalWorkRecord, summarizeLocalWork, type LocalWorkRecord } from '../../src/localWorks/store';
import { fileTitle } from '../../src/localWorks/file';
import { localWorksCopy } from '../../src/localWorks/copy';

function record(overrides: Partial<LocalWorkRecord> = {}): LocalWorkRecord {
  return {
    version: 1, id: '0f8fad5b-d9cb-469f-a165-70867728950e',
    createdAt: '2026-12-20T10:00:00.000Z', updatedAt: '2026-12-23T10:00:00.000Z',
    scene: createDefaultEditorDocument('zh-CN', true), assetIds: [], bytes: 1200,
    ...overrides,
  };
}

test('local open handoff is consumed once and expires', () => {
  const nonce = prepareLocalOpen({ kind: 'open', id: 'abc12345' }, 1_000);
  assert.equal(takeLocalOpen('other', 1_001), null);
  assert.deepEqual(takeLocalOpen(nonce, 1_001), { kind: 'open', id: 'abc12345' });
  assert.equal(takeLocalOpen(nonce, 1_002), null);
  const expired = prepareLocalOpen({ kind: 'new' }, 1_000);
  assert.equal(takeLocalOpen(expired, 1_000 + 120_001), null);
});

test('local open nonce is read from and removed from router state only', () => {
  assert.equal(localOpenNonce({ localOpenNonce: 'n1', other: 1 }), 'n1');
  assert.equal(localOpenNonce({ localOpenNonce: 3 }), null);
  assert.equal(localOpenNonce(null), null);
  assert.deepEqual(withoutLocalOpenNonce({ localOpenNonce: 'n1', other: 1 }), { other: 1 });
  assert.equal(withoutLocalOpenNonce({ localOpenNonce: 'n1' }), null);
});

test('a stored work keeps the artwork but not editor-session fields', () => {
  const scene = { ...createDefaultEditorDocument('en', true), work: { id: 'x' }, localWorkId: 'y' };
  const artwork = artworkOnly(scene);
  assert.equal('work' in artwork, false);
  assert.equal('localWorkId' in artwork, false);
  assert.deepEqual(artwork.poem, scene.poem);
});

test('only well-formed work records are listed', () => {
  assert.equal(isLocalWorkRecord(record()), true);
  assert.equal(isLocalWorkRecord({ ...record(), version: 2 }), false);
  assert.equal(isLocalWorkRecord({ ...record(), id: '../x' }), false);
  assert.equal(isLocalWorkRecord({ ...record(), scene: { poem: {} } }), false);
  assert.equal(isLocalWorkRecord(undefined), false);
});

test('a summary names the work by title, then first line', () => {
  const base = record();
  const titled = summarizeLocalWork({ ...base, scene: { ...base.scene, poem: { ...base.scene.poem, title: ' 静夜思 ', body: '\n床前明月光\n疑是地上霜' } } });
  assert.equal(titled.title, '静夜思');
  assert.equal(titled.firstLine, '床前明月光');
  const untitled = summarizeLocalWork({ ...base, scene: { ...base.scene, poem: { ...base.scene.poem, title: '', body: '' } } });
  assert.equal(untitled.title, '');
  assert.equal(untitled.firstLine, '');
});

test('a summary only shows same-origin built-in backgrounds directly', () => {
  const base = record();
  const builtin = summarizeLocalWork({ ...base, scene: { ...base.scene, background: { ...base.scene.background, backgroundType: 'image', backgroundImage: '/template-backgrounds/a.webp' } } });
  assert.equal(builtin.builtinBackground, '/template-backgrounds/a.webp');
  const uploaded = summarizeLocalWork({ ...base, scene: { ...base.scene, background: { ...base.scene.background, backgroundType: 'image', backgroundImage: 'draft-asset:1' } } });
  assert.equal(uploaded.builtinBackground, null);
  assert.equal(uploaded.hasUploadedBackground, true);
});

test('file titles fit the project format', () => {
  assert.equal(fileTitle('  ', 'Untitled'), 'Untitled');
  assert.equal(fileTitle('a'.repeat(200), 'Untitled').length, 120);
});

test('every language has every local-works string', () => {
  const keys = Object.keys(localWorksCopy.en).sort();
  for (const [language, copy] of Object.entries(localWorksCopy)) {
    assert.deepEqual(Object.keys(copy).sort(), keys, language);
    for (const [key, value] of Object.entries(copy)) assert.ok(value.trim(), language + '.' + key);
    assert.ok(copy.usage.includes('{used}') && copy.usage.includes('{quota}'), language);
  }
});
