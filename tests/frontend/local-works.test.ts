import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultEditorDocument } from '../../src/editor/defaultDocument';
import { localOpenNonce, prepareLocalOpen, takeLocalOpen, withoutLocalOpenNonce } from '../../src/localWorks/navigation';
import { artworkOnly, chooseLocalCopy, isLocalWorkRecord, summarizeLocalWork, type LocalWorkRecord } from '../../src/localWorks/store';
import { isUntouchedArtwork } from '../../src/localWorks/untouched';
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
  assert.equal(uploaded.plainBackground, null);
});

test('a summary carries what a card needs to stay legible', () => {
  const base = record();
  const withBackground = (background: Partial<LocalWorkRecord['scene']['background']>) =>
    summarizeLocalWork({ ...base, scene: { ...base.scene, background: { ...base.scene.background, ...background } } });
  // Works saved before the WebP refresh keep the old path in their document.
  assert.equal(withBackground({ backgroundType: 'image', backgroundImage: '/template-backgrounds/neon-city.png' }).builtinBackground,
    '/template-backgrounds/neon-city.webp');
  const dark = withBackground({ backgroundType: 'solid', backgroundColor: '#1a1a1a' });
  assert.equal(dark.plainBackground?.backgroundColor, '#1a1a1a');
  assert.equal(dark.textColor, base.scene.typography.textColor);
  assert.equal(withBackground({ backgroundType: 'gradient' }).plainBackground?.backgroundType, 'gradient');
});

const CLOUD = { accountId: 'owner', id: '00000000-0000-4000-8000-000000000001', revision: 3, title: 'Poem' };

test('an opened cloud work replaces only a copy the cloud has in full', () => {
  const clean = record({ id: 'clean-copy', cloud: { ...CLOUD, clean: true } });
  const edited = record({ id: 'edited-copy', cloud: { ...CLOUD, clean: false } });
  assert.deepEqual(chooseLocalCopy([clean], CLOUD), { id: 'clean-copy', keptLocalEdits: false });
  assert.deepEqual(chooseLocalCopy([edited], CLOUD), { id: null, keptLocalEdits: true });
  assert.deepEqual(chooseLocalCopy([edited, clean], CLOUD), { id: 'clean-copy', keptLocalEdits: true });
  // An unconfirmed upload may not have arrived, so it counts as an edit.
  assert.deepEqual(chooseLocalCopy([record({ cloud: { ...CLOUD, clean: true, uncertain: true } })], CLOUD), { id: null, keptLocalEdits: true });
  const none = { id: null, keptLocalEdits: false };
  assert.deepEqual(chooseLocalCopy([record(), clean], { ...CLOUD, accountId: 'someone-else' }), none);
  assert.deepEqual(chooseLocalCopy([clean], { ...CLOUD, id: '00000000-0000-4000-8000-000000000002' }), none);
  assert.deepEqual(chooseLocalCopy([record({ cloud: { ...CLOUD, clean: false, deleted: true } })], CLOUD), none);
});

test('a card says when a cloud work has edits the cloud does not', () => {
  assert.equal(summarizeLocalWork(record()).unsynced, false);
  assert.equal(summarizeLocalWork(record({ cloud: { ...CLOUD, clean: true } })).unsynced, false);
  assert.equal(summarizeLocalWork(record({ cloud: { ...CLOUD, clean: false } })).unsynced, true);
  assert.equal(summarizeLocalWork(record({ cloud: { ...CLOUD, clean: false, deleted: true } })).unsynced, false);
});

test('only a scene nobody has edited counts as untouched', () => {
  for (const language of ['en', 'zh-CN', 'de'] as const) {
    assert.equal(isUntouchedArtwork(createDefaultEditorDocument(language, true)), true);
    assert.equal(isUntouchedArtwork(createDefaultEditorDocument(language)), true);
  }
  const blank = createDefaultEditorDocument('en', true);
  assert.equal(isUntouchedArtwork({ ...blank, poem: { ...blank.poem, body: 'a' } }), false);
  assert.equal(isUntouchedArtwork({ ...blank, background: { ...blank.background, backgroundColor: '#000000' } }), false);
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
