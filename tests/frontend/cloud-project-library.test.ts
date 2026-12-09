import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deleteCloudProject, getCloudProjectUsage, parseCloudProjectUsage, readCloudThumbnail,
  listCloudVersions, parseCloudVersions, restoreCloudVersion, deleteCloudVersion, readCloudProject,
  type CloudProject, type CloudRequestOwner,
} from '../../src/cloudProjects/api';
import { MAX_PROJECT_THUMBNAIL_BYTES } from '../../src/cloudProjectBundle';
import { cloudOpenNonce, pendingCloudOpenExpiry, prepareCloudOpen, takeCloudOpen, withoutCloudOpenNonce } from '../../src/cloudProjects/navigation';
import { historyCopy } from '../../src/cloudProjects/historyCopy';
import { privateLibraryCopy } from '../../src/cloudProjects/libraryCopy';
import { LANGUAGES } from '../../src/translations';

const project: CloudProject = {
  id: '00000000-0000-4000-8000-000000000001', title: 'Private project',
  revision: 7, byteSize: 1200, createdAt: '2026-12-01T12:00:00Z',
  updatedAt: '2026-12-01T12:00:00Z', hasThumbnail: true,
};
const downgraded = {
  tier: 'free', projectCount: 7, projectLimit: 5, usedBytes: 76_000_000,
  byteLimit: 50_000_000, reservedBytes: 100_000, cleanupBytes: 200_000,
} as const;
const owner = (): CloudRequestOwner => ({
  getToken: async () => 'test-token', isCurrent: () => true, signal: new AbortController().signal,
});

test('server usage preserves over-limit projects and distinct temporary/debt bytes; malformed usage is not zero', async () => {
  assert.deepEqual(parseCloudProjectUsage(downgraded), downgraded);
  for (const broken of [
    { ...downgraded, tier: 'other' }, { ...downgraded, usedBytes: -1 },
    { ...downgraded, projectCount: 2.5 }, { ...downgraded, byteLimit: 0 },
    { ...downgraded, cleanupBytes: undefined }, { ...downgraded, reservedBytes: Infinity },
  ]) assert.throws(() => parseCloudProjectUsage(broken), /INVALID_PROJECT_RESPONSE/);
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, '/api/me/projects/usage');
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-token');
      assert.equal(init?.cache, 'no-store');
      return Response.json({ usage: downgraded });
    };
    assert.deepEqual(await getCloudProjectUsage(owner()), downgraded);
  } finally { globalThis.fetch = original; }
});

test('thumbnail is a bounded authenticated exact-revision raster read, never a public URL', async () => {
  const original = globalThis.fetch;
  const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP0XhDPAANMDEgANwcAQWQBUlRTZ6oAAAAASUVORK5CYII=', 'base64'));
  const headers = { 'Content-Type': 'image/png', 'Content-Length': String(png.length), 'X-Project-Revision': '7' };
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, '/api/me/projects/' + project.id + '/assets/thumbnail?revision=7');
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-token');
      assert.equal(init?.cache, 'no-store');
      assert.equal(init?.redirect, 'error');
      return new Response(png, { headers });
    };
    const blob = await readCloudThumbnail(owner(), project);
    assert.equal(blob.type, 'image/png');
    assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), png);
    for (const bad of [
      { ...headers, 'X-Project-Revision': '8' },
      { ...headers, 'Content-Type': 'image/svg+xml' },
      { ...headers, 'Content-Length': String(MAX_PROJECT_THUMBNAIL_BYTES + 1) },
      { ...headers, 'Content-Length': String(png.length - 1) },
      { ...headers, 'Content-Length': String(png.length + 1) },
      { ...headers, 'Content-Length': '0' },
    ]) {
      globalThis.fetch = async () => new Response(png, { headers: bad });
      await assert.rejects(readCloudThumbnail(owner(), project), /INVALID_PROJECT_RESPONSE/);
    }
    globalThis.fetch = async () => { throw new Error('must not fetch a missing thumbnail'); };
    await assert.rejects(readCloudThumbnail(owner(), { ...project, hasThumbnail: false }), /INVALID_PROJECT_RESPONSE/);
  } finally { globalThis.fetch = original; }
});

test('delete sends exactly the displayed revision and requires positive acknowledgement; conflicts never rebase', async () => {
  const original = globalThis.fetch;
  let count = 0;
  try {
    globalThis.fetch = async (url, init) => {
      count++;
      assert.equal(url, '/api/me/projects/' + project.id);
      assert.equal(init?.method, 'DELETE');
      assert.equal(new Headers(init?.headers).get('X-Project-Revision'), '7');
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-token');
      if (count === 1) return Response.json({ code: 'PROJECT_CONFLICT' }, { status: 409 });
      if (count === 2) return Response.json({ deleted: false });
      return Response.json({ deleted: true });
    };
    await assert.rejects(deleteCloudProject(owner(), project), /PROJECT_CONFLICT/);
    assert.equal(count, 1);
    await assert.rejects(deleteCloudProject(owner(), project), /INVALID_PROJECT_RESPONSE/);
    await deleteCloudProject(owner(), project);
    assert.equal(count, 3);
  } finally { globalThis.fetch = original; }
});

test('account change during thumbnail token lookup prevents any dispatch', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  let current = true;
  let resolveToken!: (token: string) => void;
  try {
    globalThis.fetch = async () => { calls++; throw new Error('must not dispatch'); };
    const read = readCloudThumbnail({
      ...owner(), isCurrent: () => current,
      getToken: () => new Promise<string>(resolve => { resolveToken = resolve; }),
    }, project);
    current = false;
    resolveToken('other-account-token');
    await assert.rejects(read, /PROJECT_REQUEST_ABORTED/);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = original; }
});

test('one-shot library handoff is account-bound, expires, and stores only nonce in router state', () => {
  let nonce = prepareCloudOpen('owner-a', project);
  assert.equal(cloudOpenNonce({ cloudOpenNonce: nonce }), nonce);
  assert.equal(cloudOpenNonce({ cloudOpenNonce: 123 }), null);
  assert.equal(pendingCloudOpenExpiry(nonce, 'owner-b'), null);
  assert.equal(pendingCloudOpenExpiry(nonce, null), null);
  assert.ok(pendingCloudOpenExpiry(nonce, 'owner-a'));
  assert.ok(pendingCloudOpenExpiry(nonce)); // auth not yet loaded
  assert.equal(takeCloudOpen(nonce, 'owner-b'), null);
  assert.equal(takeCloudOpen(nonce, 'owner-a'), null);
  assert.equal(pendingCloudOpenExpiry(nonce), null);
  nonce = prepareCloudOpen('owner-a', project);
  assert.equal(takeCloudOpen('wrong-nonce', 'owner-a'), null);
  assert.equal(pendingCloudOpenExpiry('wrong-nonce'), null);
  assert.ok(pendingCloudOpenExpiry(nonce, 'owner-a'));
  assert.deepEqual(takeCloudOpen(nonce, 'owner-a'), project);
  assert.equal(takeCloudOpen(nonce, 'owner-a'), null);
  assert.equal(pendingCloudOpenExpiry(nonce), null);
  const original = Date.now;
  try {
    Date.now = () => 1000;
    nonce = prepareCloudOpen('owner-a', project);
    assert.equal(pendingCloudOpenExpiry(nonce), 121_000);
    Date.now = () => 121_000;
    assert.equal(pendingCloudOpenExpiry(nonce), null);
    assert.equal(takeCloudOpen(nonce, 'owner-a'), null);
  } finally { Date.now = original; }
});

test('handled history nonce is removed without mutating unrelated state', () => {
  const state = { cloudOpenNonce: 'opaque', unrelated: { keep: true } };
  assert.deepEqual(withoutCloudOpenNonce(state), { unrelated: state.unrelated });
  assert.equal(state.cloudOpenNonce, 'opaque');
  assert.equal(withoutCloudOpenNonce({ cloudOpenNonce: 'opaque' }), null);
  assert.equal(withoutCloudOpenNonce(null), null);
  const other = { keep: true };
  assert.equal(withoutCloudOpenNonce(other), other);
});

test('private library and usage have all eight localized interfaces', () => {
  for (const language of LANGUAGES) {
    const copy = privateLibraryCopy[language];
    assert.deepEqual(Object.keys(copy).sort(), Object.keys(privateLibraryCopy.en).sort());
    assert.ok(Object.values(copy).every(value => typeof value === 'string' && value.trim().length > 0));
  }
});

test('version list is owner scoped and rejects mixed IDs, duplicate or unordered revisions, and false heads', async () => {
  const head = { ...project, isCurrent: true };
  const old = { ...project, revision: 3, isCurrent: false };
  assert.deepEqual(parseCloudVersions([head, old], project.id), [head, old]);
  for (const broken of [[], [old], [head, head], [head, { ...old, isCurrent: true }],
    [head, { ...old, revision: 9 }], [head, { ...old, id: '00000000-0000-4000-8000-000000000002' }]]) {
    assert.throws(() => parseCloudVersions(broken, project.id), /INVALID_PROJECT_RESPONSE/);
  }
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, '/api/me/projects/' + project.id + '/versions');
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-token');
      assert.equal(init?.cache, 'no-store');
      return Response.json({ versions: [head, old] });
    };
    assert.deepEqual(await listCloudVersions(owner(), project.id), [head, old]);
  } finally { globalThis.fetch = original; }
});

test('history mutations use displayed CAS and never rebase; restore validates acknowledgement', async () => {
  const head = { ...project, isCurrent: true };
  const old = { ...project, revision: 3, isCurrent: false };
  const original = globalThis.fetch;
  let count = 0;
  try {
    globalThis.fetch = async (url, init) => {
      count++;
      assert.equal(url, '/api/me/projects/' + project.id + '/versions/3/restore');
      assert.equal(init?.method, 'POST');
      assert.equal(new Headers(init?.headers).get('X-Project-Revision'), '7');
      if (count === 1) return Response.json({ code: 'PROJECT_CONFLICT' }, { status: 409 });
      if (count === 2) return Response.json({ project: { ...project, revision: 9 }, replayed: false });
      return Response.json({ project: { ...project, revision: 8 }, replayed: true });
    };
    await assert.rejects(restoreCloudVersion(owner(), old, head), /PROJECT_CONFLICT/);
    await assert.rejects(restoreCloudVersion(owner(), old, head), /INVALID_PROJECT_RESPONSE/);
    assert.equal((await restoreCloudVersion(owner(), old, head)).revision, 8);
    await assert.rejects(deleteCloudVersion(owner(), head, head), /INVALID_PROJECT_RESPONSE/);
    assert.equal(count, 3);
    globalThis.fetch = async (url, init) => {
      assert.equal(url, '/api/me/projects/' + project.id + '/versions/3');
      assert.equal(init?.method, 'DELETE');
      assert.equal(new Headers(init?.headers).get('X-Project-Revision'), '7');
      return Response.json({ deleted: true });
    };
    await deleteCloudVersion(owner(), old, head);
  } finally { globalThis.fetch = original; }
});

test('historical open uses immutable history path, account-bound one-shot detached intent and bounded bytes', async () => {
  const selection = { ...project, revision: 2, historical: true as const };
  const nonce = prepareCloudOpen('owner-a', selection);
  assert.deepEqual(takeCloudOpen(nonce, 'owner-a'), selection);
  assert.equal(takeCloudOpen(nonce, 'owner-a'), null);
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, '/api/me/projects/' + project.id + '/versions/2/snapshot');
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-token');
      return new Response(new Uint8Array(project.byteSize), { headers: {
        'Content-Type': 'application/octet-stream', 'X-Project-Revision': '2',
      } });
    };
    assert.equal((await readCloudProject(owner(), selection)).byteLength, project.byteSize);
  } finally { globalThis.fetch = original; }
  for (const language of LANGUAGES) {
    assert.ok(Object.values(historyCopy[language]).every(Boolean));
    assert.ok(privateLibraryCopy[language].historyUsage);
  }
});
