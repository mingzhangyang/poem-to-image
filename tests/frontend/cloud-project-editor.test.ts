import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_POEM_STYLE } from '../../src/poemStyle';
import type { EditorDraftState, LocalEditorDraftState } from '../../src/editorDraft/format';
import { checkCurrentDraftWorkDeletion, draftTargetForAccount, readDraftWorkBinding, type DraftWorkBinding, type DraftDeletionMarker } from '../../src/editorDraft/workBinding';
import { createDefaultEditorDocument, DEFAULT_SHOWCASE_BACKGROUND_IMAGE } from '../../src/editor/defaultDocument';
import { isStampSupportedForEditor } from '../../src/stampDefaults';
import { workCopy } from '../../src/cloudProjects/workCopy';
import { isDraftState } from '../../src/editorDraft/validation';
import { releaseDraftObjectUrls } from '../../src/editorDraft/assetRegistry';
import { MAX_PROJECT_ASSET_BYTES, parseProjectBundle } from '../../src/cloudProjectBundle';
import { encodeProjectSnapshot, decodeProjectSnapshot } from '../../src/cloudProjects/codec';
import { listCloudProjects, putCloudProject, readCloudProject, parseCloudProject, type CloudRequestOwner } from '../../src/cloudProjects/api';
import { cloudProjectCopy } from '../../src/cloudProjects/copy';
import { LANGUAGES } from '../../src/translations';

const ID = '00000000-0000-4000-8000-000000000001';
const ASSET = '00000000-0000-4000-8000-000000000002';
const PNG = new Uint8Array(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP0XhDPAANMDEgANwcAQWQBUlRTZ6oAAAAASUVORK5CYII=',
  'base64',
));

function fixture(withAsset = true): EditorDraftState {
  return {
    poem: { title: 'Ink', author: 'Author', body: 'A poem', sourceNote: '' },
    poemStyle: { ...DEFAULT_POEM_STYLE }, presetSize: 'custom', canvasWidth: 1080, canvasHeight: 1350,
    background: {
      backgroundType: 'solid', backgroundColor: '#fff', gradientColor1: '#fff',
      gradientColor2: '#eee', gradientDirection: 'to bottom', bgBrightness: 100, bgBlur: 0,
      backgroundImage: withAsset ? 'draft-asset:' + ASSET : null,
    },
    typography: {
      fontFamily: 'serif', fontSize: 42, textColor: '#000', textAlign: 'center',
      writingMode: 'horizontal-tb', padding: 40, lineHeight: 1.5, letterSpacing: 0,
      columns: 1, columnGap: 0, textShadowEnabled: false, textShadowColor: '#000',
      textShadowBlur: 0, textShadowOffsetX: 0, textShadowOffsetY: 0,
    },
    decorations: {
      showBorder: false, borderStyle: 'solid', showStamp: true,
      stamp: { text: '印', style: 'brush', fontFamily: 'serif', positionX: 80, positionY: 80, size: 120, rotation: 0, opacity: 1 },
      poemPosition: { positionX: 50, positionY: 50 }, customTexts: [], signatures: [],
      logos: withAsset ? [{
        id: 'logo', imageUrl: 'draft-asset:' + ASSET, positionX: 20, positionY: 30,
        size: 12, rotation: 0, opacity: 1,
      }] : [],
    },
  };
}
function owner(): CloudRequestOwner {
  return { getToken: async () => 'token', signal: new AbortController().signal, isCurrent: () => true };
}
function metadata(bytes: number) {
  return { id: ID, title: 'Ink', revision: 1, byteSize: bytes, createdAt: '2026-12-01T12:00:00Z', updatedAt: '2026-12-01T12:00:00Z', hasThumbnail: true };
}

test('binary snapshot preserves the entire editable scene and original raster bytes, including dormant and shared asset references', async () => {
  const doc = fixture();
  const blob = new Blob([PNG], { type: 'image/png' });
  const bytes = await encodeProjectSnapshot(doc, 'Ink', new Map([[ASSET, blob]]), blob);
  const { manifest, assetIndex } = parseProjectBundle(bytes);
  assert.deepEqual(manifest.document, doc);
  assert.equal(manifest.assets.length, 2);
  const asset = assetIndex[ASSET];
  assert.deepEqual(bytes.slice(asset.offset, asset.offset + asset.bytes), PNG);
  const thumb = assetIndex.thumbnail;
  assert.deepEqual(bytes.slice(thumb.offset, thumb.offset + thumb.bytes), PNG);
  assert.equal(doc.background.backgroundImage, 'draft-asset:' + ASSET, 'source scene is never mutated');
});

test('unsupported, missing and oversized required assets fail instead of being removed or silently re-encoded', async () => {
  const doc = fixture();
  await assert.rejects(encodeProjectSnapshot(doc, 'Ink', new Map()), /INVALID_PROJECT_BUNDLE/);
  await assert.rejects(encodeProjectSnapshot(doc, 'Ink', new Map([[ASSET, new Blob(['<svg/>'], { type: 'image/svg+xml' })]])), /PROJECT_UNSUPPORTED_ASSET/);
  await assert.rejects(encodeProjectSnapshot(doc, 'Ink', new Map([[ASSET, new Blob([new Uint8Array(MAX_PROJECT_ASSET_BYTES + 1)], { type: 'image/png' })]])), /PROJECT_TOO_LARGE/);
  const valid = await encodeProjectSnapshot(fixture(false), 'Ink', new Map(), new Blob(['bad'], { type: 'text/plain' }));
  assert.equal(parseProjectBundle(valid).manifest.assets.length, 0);
  await assert.rejects(decodeProjectSnapshot(valid.slice(0, -1), 'Ink', new AbortController().signal), /INVALID_PROJECT_BUNDLE/);
  await assert.rejects(decodeProjectSnapshot(valid, 'wrong title', new AbortController().signal), /INVALID_PROJECT_BUNDLE/);
});

test('metadata-only snapshot reopens with its preset and no cloud/local revision conflation', async () => {
  const doc = fixture(false);
  const bytes = await encodeProjectSnapshot(doc, 'Ink', new Map());
  const result = await decodeProjectSnapshot(bytes, 'Ink', new AbortController().signal);
  assert.deepEqual(result.document, doc);
  assert.deepEqual(result.objectUrls, []);
  releaseDraftObjectUrls(result.objectUrls);
});

test('a changed account while token lookup is pending cannot dispatch an old cloud request', async () => {
  const original = globalThis.fetch;
  let dispatches = 0;
  let current = true;
  let resolveToken!: (value: string) => void;
  try {
    globalThis.fetch = async () => { dispatches++; return Response.json({ projects: [] }); };
    const waiting = listCloudProjects({
      ...owner(), isCurrent: () => current,
      getToken: () => new Promise<string>(resolve => { resolveToken = resolve; }),
    });
    current = false;
    resolveToken('new-account-token');
    await assert.rejects(waiting, /PROJECT_REQUEST_ABORTED/);
    assert.equal(dispatches, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test('uncertain retry uses the same URL, revision, token and exact binary body; conflict is not auto-rebased', async () => {
  const original = globalThis.fetch;
  const bytes = await encodeProjectSnapshot(fixture(false), 'Ink', new Map());
  const attempt = { id: ID, title: 'Ink', baseRevision: 0, bytes };
  const requests: Array<{ url: string; revision: string | null; token: string | null; body: unknown }> = [];
  try {
    globalThis.fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      requests.push({ url: String(input), revision: headers.get('X-Project-Revision'), token: headers.get('Authorization'), body: init?.body });
      if (requests.length === 1) return Response.json({}, { status: 503 });
      if (requests.length === 2) return Response.json({ project: metadata(bytes.length), replayed: true });
      return Response.json({ code: 'PROJECT_CONFLICT' }, { status: 409 });
    };
    await assert.rejects(putCloudProject(owner(), attempt), /PROJECT_REQUEST_FAILED/);
    const saved = await putCloudProject(owner(), attempt);
    assert.equal(saved.revision, 1);
    assert.deepEqual(requests[0], requests[1]);
    assert.equal(requests[0].revision, '0');
    assert.equal(requests[0].token, 'Bearer token');
    assert.equal(requests[0].body, bytes);
    await assert.rejects(putCloudProject(owner(), { ...attempt, baseRevision: 1 }), /PROJECT_CONFLICT/);
    assert.equal(requests.length, 3, 'no automatic overwrite against a newer revision');
  } finally {
    globalThis.fetch = original;
  }
});

test('snapshot download validates revision, exact size, and response shape before returning bytes', async () => {
  const original = globalThis.fetch;
  const bytes = await encodeProjectSnapshot(fixture(false), 'Ink', new Map());
  const project = parseCloudProject(metadata(bytes.length));
  try {
    globalThis.fetch = async () => new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream', 'X-Project-Revision': '1' } });
    assert.deepEqual(await readCloudProject(owner(), project), bytes);
    globalThis.fetch = async () => new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream', 'X-Project-Revision': '2' } });
    await assert.rejects(readCloudProject(owner(), project), /INVALID_PROJECT_RESPONSE/);
    globalThis.fetch = async () => new Response(bytes.slice(0, -1), { headers: { 'Content-Type': 'application/octet-stream', 'X-Project-Revision': '1' } });
    await assert.rejects(readCloudProject(owner(), project), /INVALID_PROJECT_RESPONSE/);
    globalThis.fetch = async () => Response.json({ projects: [metadata(bytes.length), metadata(bytes.length)] });
    await assert.rejects(listCloudProjects(owner()), /INVALID_PROJECT_RESPONSE/);
  } finally {
    globalThis.fetch = original;
  }
});

test('cloud project action and conflict/uncertain-save copy are available in eight locales', () => {
  for (const language of LANGUAGES) {
    const copy = cloudProjectCopy[language];
    assert.ok(copy.heading && copy.description && copy.conflict && copy.confirmOpen && copy.pending && copy.retry && copy.copy);
  }
});

test('private site budget messages are distinct from account quotas and recoverable in every locale', () => {
  for (const copy of Object.values(cloudProjectCopy)) {
    assert.ok(copy.siteLimited.length > 20);
    assert.ok(copy.siteDaily.includes('UTC'));
    assert.notEqual(copy.siteLimited, copy.quota);
  }
});

test('local work association is validated, account-scoped and excluded from the cloud bundle', async () => {
  const binding = { accountId: 'owner-a', id: ID, revision: 3, title: 'Ink', clean: true };
  assert.deepEqual(readDraftWorkBinding(binding), binding);
  assert.equal(draftTargetForAccount(binding, 'owner-b'), null);
  assert.equal(draftTargetForAccount(binding, null), null);
  assert.deepEqual(draftTargetForAccount(binding, 'owner-a'), binding);
  assert.equal(readDraftWorkBinding({ ...binding, revision: 0 })?.clean, false);
  const uncertain = readDraftWorkBinding({ ...binding, uncertain: true });
  assert.equal(uncertain?.clean, false);
  assert.equal(uncertain?.uncertain, true);
  const deleted = readDraftWorkBinding({ ...binding, deleted: true });
  assert.equal(deleted?.clean, false);
  assert.equal(deleted?.deleted, true);
  assert.equal(draftTargetForAccount(deleted, 'owner-a'), null);
  assert.equal(readDraftWorkBinding({ ...binding, id: 'invalid' }), null);
  assert.equal(readDraftWorkBinding({ ...binding, revision: -1 }), null);
  const doc: LocalEditorDraftState = { ...fixture(false), work: binding };
  const bytes = await encodeProjectSnapshot(doc, 'Ink', new Map());
  assert.deepEqual(parseProjectBundle(bytes).manifest.document, fixture(false));
});

test('active work checks durable deletion markers and fails closed before New', async () => {
  const binding: DraftWorkBinding = { accountId: 'owner-a', id: ID, revision: 3, title: 'Ink', clean: true };
  const state: { current: DraftWorkBinding | null } = { current: binding };
  const check = (read: (account: string, id: string) => Promise<DraftDeletionMarker | null>) =>
    checkCurrentDraftWorkDeletion(binding, () => state.current, read, next => { state.current = next; });
  assert.equal(await check(async (account, id) => {
    assert.equal(account, binding.accountId);
    assert.equal(id, binding.id);
    return null;
  }), true);
  assert.equal(await check(async () => ({ revision: 2, confirmed: false })), true);
  assert.equal(await check(async () => ({ revision: 3, confirmed: false })), false);
  assert.equal(state.current?.uncertain, true);
  assert.equal(state.current?.clean, false);
  assert.equal(await check(async () => ({ revision: 3, confirmed: true })), false);
  assert.equal(state.current?.deleted, true);
  assert.equal(draftTargetForAccount(state.current, binding.accountId), null);

  state.current = binding;
  assert.equal(await check(async () => { throw new Error('storage unavailable'); }), false);
  assert.equal(state.current?.clean, false);
  assert.equal(state.current?.uncertain, true);

  state.current = binding;
  const replacement = { ...binding, accountId: 'owner-b' };
  assert.equal(await check(async () => {
    state.current = replacement;
    return { revision: 3, confirmed: true };
  }), false);
  assert.equal(state.current, replacement);
  assert.equal(await check(async () => { throw new Error('foreign target must not be read'); }), false);
  assert.equal(state.current, replacement);

  state.current = binding;
  assert.equal(await check(async () => { state.current = null; return null; }), false);
  assert.equal(state.current, null);
});

test('blank new work is a valid independent default document in every supported language', () => {
  for (const language of Object.keys(workCopy) as Array<keyof typeof workCopy>) {
    const fresh = createDefaultEditorDocument(language, true);
    assert.ok(isDraftState(fresh));
    assert.deepEqual(fresh.poem, { title: '', author: '', body: '', sourceNote: '' });
    assert.equal(fresh.canvasWidth, 1080);
    assert.equal(fresh.background.backgroundImage, null);
    assert.equal(fresh.decorations.showStamp, false);
    assert.deepEqual(fresh.decorations.logos, []);
    assert.deepEqual(fresh.decorations.customTexts, []);
    assert.deepEqual(fresh.decorations.signatures, []);
    const showcase = createDefaultEditorDocument(language);
    assert.ok(isDraftState(showcase));
    assert.ok(showcase.poem.body.length > 0);
    assert.equal(showcase.background.backgroundType, 'image');
    assert.equal(showcase.background.backgroundImage, DEFAULT_SHOWCASE_BACKGROUND_IMAGE);
    assert.equal(showcase.decorations.showStamp, isStampSupportedForEditor(language));
    assert.ok(workCopy[language].save && workCopy[language].saveAndNew && workCopy[language].discard);
  }
});
