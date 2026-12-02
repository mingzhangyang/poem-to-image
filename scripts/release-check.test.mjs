/* global Response */
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRelease, releaseOrigin } from './release-check.mjs';

const origin = 'https://staging.example.test';
const accountToken = 'test-only-token';
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const anon = { tier: 'anonymous', enforced: true, allowedExpiries: ['7d'], defaultExpiry: '7d',
  countLimit: null, byteLimit: null, galleryEligible: false };
const account = { tier: 'free', enforced: true, allowedExpiries: ['7d', '30d', 'never'], defaultExpiry: '30d',
  countLimit: 10, byteLimit: 25_000_000, galleryEligible: true, shareCount: 11, usedBytes: 26_000_000,
  reservedCount: 0, reservedBytes: 0, unknownShareCount: 1, unknownAttemptCount: 0, cleanupBytes: 0, unknownCleanupCount: 0 };

function mockFetch(calls, override) {
  return async (url, options) => {
    const path = url.pathname;
    calls.push({ url, options });
    assert.equal(url.origin, origin);
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    const auth = options.headers.Authorization;
    const result = override?.(path, auth);
    if (result) return result;
    if (path === '/api/health/services') return json({ ready: true, services: { account: true, privateProjects: true, sharing: true, billing: true } });
    if (path === '/api/health/sharing') return json({ ready: true });
    if (path === '/api/gallery') return json({ items: [] });
    if (path === '/api/billing/packages') return json({ packages: [{ id: 'starter', credits: 20, priceCents: 199, currency: 'usd' }] });
    if (path === '/pricing') return new Response('<title>Pricing – InkPoem</title>https://inkpoem.com/pricing more private storage, sharing space and cloud templates', { headers: { 'Content-Type': 'text/html' } });
    if (path === '/api/shares/entitlements') {
      if (!auth) return json(anon);
      if (auth === 'Bearer ' + accountToken) return json(account);
      return json({ error: 'Unauthorized' }, 401);
    }
    if (!auth) return json({ error: 'Unauthorized' }, 401);
    assert.equal(auth, 'Bearer ' + accountToken);
    if (path === '/api/me/entitlements') return json({ entitlements: { tier: 'free', templateLimit: 50, templateCount: 51 } });
    if (path === '/api/me/projects') return json({ projects: [] });
    if (path === '/api/me/projects/usage') return json({ usage: { tier: 'free', projectLimit: 5, byteLimit: 50_000_000, versionLimit: 1,
      projectCount: 6, usedBytes: 51_000_000, versionCount: 6, reservedBytes: 0, cleanupBytes: 0 } });
    if (path === '/api/me/shares') return json({ shares: [] });
    throw new Error('Unexpected route');
  };
}

test('requires an explicit safe origin and expected policy', async () => {
  assert.equal(releaseOrigin('http://127.0.0.1:8787'), 'http://127.0.0.1:8787');
  for (const bad of ['http://example.com', 'https://user:pass@example.com', 'https://example.com/path', 'https://example.com?token=a']) {
    assert.throws(() => releaseOrigin(bad));
  }
  await assert.rejects(() => checkRelease({ origin, fetcher: mockFetch([]) }));
  await assert.rejects(() => checkRelease({ origin, expectedEnforced: true, token: accountToken, fetcher: mockFetch([]) }));
});

test('public and authenticated checks are GET-only, redact account data and accept grandfathered overages', async () => {
  const calls = [];
  const results = await checkRelease({ origin, expectedEnforced: true, token: accountToken, tier: 'free', fetcher: mockFetch(calls) });
  assert.ok(results.every(r => r.state === 'pass'), JSON.stringify(results));
  assert.ok(!JSON.stringify(results).includes(accountToken));
  assert.ok(!JSON.stringify(results).includes('26000000'));
  const authenticated = calls.filter(c => c.options.headers.Authorization === 'Bearer ' + accountToken);
  assert.equal(authenticated.length, 5);
  assert.ok(authenticated.every(c => c.url.pathname !== '/api/me' && c.url.pathname !== '/api/billing/balance'));
});

test('anonymous-only run explicitly skips signed-in checks', async () => {
  const results = await checkRelease({ origin, expectedEnforced: true, fetcher: mockFetch([]) });
  assert.equal(results.filter(r => r.state === 'skip').length, 1);
  assert.ok(results.every(r => ['pass', 'skip'].includes(r.state)));
});

test('wrong rollout flag, HTML fallback, cached API or auth downgrade fail closed', async () => {
  const results = await checkRelease({ origin, expectedEnforced: false, fetcher: mockFetch([], (path, auth) => {
    if (path === '/api/me/projects') return new Response('<html>', { status: 200 });
    if (path === '/api/gallery') return new Response('{"items":[]}', { headers: { 'Content-Type': 'application/json' } });
    if (path === '/api/shares/entitlements' && auth) return json(anon);
  }) });
  assert.equal(results.filter(r => r.state === 'fail').length, 4);
});

test('network failures are inconclusive and never dump the thrown error or token', async () => {
  const results = await checkRelease({ origin, expectedEnforced: true, fetcher: async () => { throw new Error('sensitive detail ' + accountToken); } });
  assert.ok(results.filter(r => r.state !== 'skip').every(r => r.state === 'inconclusive'));
  assert.ok(!JSON.stringify(results).includes(accountToken));
});


test('public readiness must prove every core service; old sharing-only health is insufficient', async () => {
  const results = await checkRelease({ origin, expectedEnforced: true, fetcher: mockFetch([], path => {
    if (path === '/api/health/services') return json({ ready: true, services: { account: false, privateProjects: true, sharing: true, billing: true } });
  }) });
  assert.equal(results.find(r => r.path === '/api/health/services').state, 'fail');
});
