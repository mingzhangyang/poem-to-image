import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCreatorEntitlements } from '../../src/creatorEntitlements';
import { creatorCopy } from '../../src/pages/creatorCopy';
import { LANGUAGES } from '../../src/translations';

test('validates account identity, tier, UTC expiry and server quota without truncating expired accounts', () => {
  const free = { tier: 'free', expiresAt: '2025-01-01T00:00:00Z', templateCount: 200, templateLimit: 50 };
  const payload = { userId: 'user_a', entitlements: free };
  assert.deepEqual(parseCreatorEntitlements(payload, 'user_a'), free);
  assert.throws(() => parseCreatorEntitlements(payload, 'user_b'), /INVALID_ENTITLEMENTS_RESPONSE/);
  for (const invalid of [
    { tier: 'premium' }, { templateCount: -1 }, { templateLimit: 0 }, { expiresAt: 'bad' },
    { tier: 'creator', expiresAt: null }, { templateLimit: '200' },
  ]) {
    assert.throws(() => parseCreatorEntitlements({ ...payload, entitlements: { ...free, ...invalid } }, 'user_a'), /INVALID_ENTITLEMENTS_RESPONSE/);
  }
  const active = { tier: 'creator', expiresAt: '2028-01-01T00:00:00Z', templateCount: 50, templateLimit: 200 };
  assert.deepEqual(parseCreatorEntitlements({ userId: 'user_a', entitlements: active }, 'user_a'), active);
});

test('Creator account disclosures exist in all eight languages', () => {
  for (const language of LANGUAGES) {
    const copy = creatorCopy[language];
    assert.ok(copy.heading && copy.free && copy.expires && copy.loadFailed && copy.retry && copy.overLimit);
    assert.match(copy.upgrade, /12/);
    assert.match(copy.upgrade, /200/);
  }
});
