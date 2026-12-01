import assert from 'node:assert/strict';
import test from 'node:test';
import { LANGUAGES } from '../../src/translations';
import { quotaCopy } from '../../src/sharing/quotaCopy';
import { pricingCreatorCopy } from '../../src/pages/pricingCreatorCopy';
import { parseShareEntitlements, shareCapacityReached, shareQuotaUnknown, formatShareBytes } from '../../src/sharing/shareEntitlements';
import { claimShares } from '../../src/sharing/accountSharesApi';

const free = { ...{ enforced: true, tier: 'free', countLimit: 10, byteLimit: 25_000_000, shareCount: 0,
    usedBytes: 0, reservedCount: 0, reservedBytes: 0, unknownShareCount: 0, unknownAttemptCount: 0,
    cleanupBytes: 0, unknownCleanupCount: 0, allowedExpiries: ['7d', '30d', 'never'], defaultExpiry: '30d', galleryEligible: true }, shareCount: 9, usedBytes: 24_000_000 };

test('validates measured usage, grandfathered overage and explicit rollout state', () => {
  assert.equal(shareCapacityReached(parseShareEntitlements(free)), false);
  assert.equal(shareCapacityReached(parseShareEntitlements({ ...free, shareCount: 11 })), true);
  assert.equal(shareCapacityReached(parseShareEntitlements({ ...free, reservedCount: 1 })), true);
  assert.equal(shareCapacityReached(parseShareEntitlements({ ...free, reservedBytes: 1_000_000 })), true);
  assert.equal(shareQuotaUnknown(parseShareEntitlements({ ...free, unknownShareCount: 1 })), true);
  assert.equal(parseShareEntitlements({ ...free, enforced: false }).enforced, false);
  assert.throws(() => parseShareEntitlements({ ...free, usedBytes: null }));
  assert.throws(() => parseShareEntitlements({ ...free, countLimit: 0 }));
  assert.throws(() => parseShareEntitlements({ ...free, defaultExpiry: 'never' }));
  assert.throws(() => parseShareEntitlements({ ...free, allowedExpiries: ['7d', '7d', 'never'] }));
  assert.equal(formatShareBytes(25_000_000, 'en'), '25 MB');
});

test('all eight locales contain complete sharing and pricing copy', () => {
  for (const language of LANGUAGES) {
    for (const copy of [quotaCopy, pricingCreatorCopy]) {
      assert.deepEqual(Object.keys(copy[language]).sort(), Object.keys(copy.en).sort());
      assert.ok(Object.values(copy[language]).every(value => typeof value === 'string' && value.trim().length > 0));
    }
  }
});

test('claim quota rejections remain distinct from unavailable and owned-elsewhere shares', async () => {
  const original = globalThis.fetch;
  const id = 'abcdefghijkl';
  try {
    globalThis.fetch = async () => Response.json({ claimed: [], ownedElsewhere: [], quotaRejected: [id] });
    assert.deepEqual(await claimShares(async () => 'token', [{ id, deleteToken: 'a'.repeat(64) }]),
      { claimed: [], ownedElsewhere: [], quotaRejected: [id] });
  } finally { globalThis.fetch = original; }
});
