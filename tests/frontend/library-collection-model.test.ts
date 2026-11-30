import test from 'node:test';
import assert from 'node:assert/strict';
import type { AccountShare } from '../../src/sharing/accountSharesApi';
import type { LocalShare } from '../../src/sharing/shareLibrary';
import { projectSignedInCollection } from '../../src/pages/library/libraryCollectionModel';

function account(id: string): AccountShare {
  return {
    id, title: id, author: '', publishedAt: '2026-11-27 10:00:00',
    expiresAt: null, permanent: true, galleryStatus: 'none',
    url: '/s/' + id, imageUrl: '/s/' + id + '/image.jpg', cardUrl: '/s/' + id + '/card.jpg',
  };
}

function local(id: string): LocalShare {
  return {
    id, title: id, author: '', deleteToken: 'a'.repeat(64), fingerprint: null, state: 'published',
    createdAt: '2026-11-27T10:00:00.000Z', updatedAt: '2026-11-27T10:00:00.000Z',
  };
}

const first = account('ACCOUNT00001');
const older = account('ACCOUNT00002');
const firstLocal = local(first.id);
const olderLocal = local(older.id);
const browserOnly = local('BROWSER00001');
const input = {
  shares: [first], detailShare: null, accountIds: null,
  localRecords: [firstLocal, olderLocal, browserOnly], localLoaded: true, busy: '',
};

test('confirmed first page stays visible before local ownership reconciliation', () => {
  const result = projectSignedInCollection({ ...input, localLoaded: false });
  assert.deepEqual(result.visibleShares, [first]);
  assert.equal(result.collectionPending, true);
  assert.deepEqual(result.localOnly, [firstLocal, olderLocal, browserOnly]);
  assert.equal(projectSignedInCollection(input).collectionPending, true);
});

test('ownership lookup deduplicates local shares across all account pages', () => {
  const result = projectSignedInCollection({ ...input, accountIds: new Set([first.id, older.id]) });
  assert.equal(result.collectionPending, false);
  assert.deepEqual(result.visibleShares, [first]);
  assert.deepEqual(result.localOnly, [browserOnly]);
});

test('a claim preserves the local artwork until the account result includes it', () => {
  const claiming = { ...input, accountIds: new Set([first.id, older.id]), busy: 'claim' };
  assert.deepEqual(projectSignedInCollection(claiming).localOnly, [olderLocal, browserOnly]);
  const loaded = projectSignedInCollection({ ...claiming, detailShare: older });
  assert.deepEqual(loaded.visibleShares, [first, older]);
  assert.deepEqual(loaded.localOnly, [browserOnly]);
});

test('failed account list and standalone detail are represented independently', () => {
  const failed = projectSignedInCollection({ ...input, shares: null, accountIds: new Set<string>() });
  assert.equal(failed.visibleShares, null);
  assert.deepEqual(failed.localOnly, input.localRecords);
  const detail = projectSignedInCollection({ ...input, shares: null, detailShare: older, accountIds: new Set([older.id]) });
  assert.deepEqual(detail.visibleShares, [older]);
  assert.deepEqual(detail.localOnly, [firstLocal, browserOnly]);
});
