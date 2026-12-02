// Read-only release smoke checks. No Wrangler credentials, POST/PUT/DELETE,
// provider billing operations or content downloads. A network failure is
// inconclusive, not evidence the production service is down.
const positiveInt = n => Number.isSafeInteger(n) && n > 0;
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;
const fields = (object, keys) => !!object && keys.every(key => nonnegative(object[key]));
const noStore = response => /(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get('cache-control') ?? '');
const jsonType = response => /^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '');

export function releaseOrigin(value) {
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Use an explicit HTTPS origin (HTTP only for local loopback), without credentials, path or query.');
  }
  return url.origin;
}

function anonymousPolicy(body) {
  return body?.tier === 'anonymous' && typeof body.enforced === 'boolean'
    && body.defaultExpiry === '7d' && Array.isArray(body.allowedExpiries)
    && body.allowedExpiries.length === 1 && body.allowedExpiries[0] === '7d'
    && body.countLimit === null && body.byteLimit === null && body.galleryEligible === false;
}

function sharePolicy(body, tier, enforced) {
  const creator = tier === 'creator';
  return body?.tier === tier && body.enforced === enforced
    && body.countLimit === (creator ? 100 : 10) && body.byteLimit === (creator ? 250_000_000 : 25_000_000)
    && body.defaultExpiry === (creator ? 'never' : '30d') && body.galleryEligible === true
    && Array.isArray(body.allowedExpiries) && body.allowedExpiries.length === 3
    && ['7d', '30d', 'never'].every(value => body.allowedExpiries.includes(value))
    && fields(body, ['shareCount', 'usedBytes', 'reservedCount', 'reservedBytes',
      'unknownShareCount', 'unknownAttemptCount', 'cleanupBytes', 'unknownCleanupCount']);
}

function privatePolicy(body, tier) {
  const creator = tier === 'creator', usage = body?.usage;
  return usage?.tier === tier && usage.projectLimit === (creator ? 50 : 5)
    && usage.byteLimit === (creator ? 500_000_000 : 50_000_000)
    && usage.versionLimit === (creator ? 5 : 1)
    && fields(usage, ['projectCount', 'usedBytes', 'versionCount', 'reservedBytes', 'cleanupBytes']);
}

export async function checkRelease({ origin, expectedEnforced, token, tier, fetcher = fetch }) {
  const base = releaseOrigin(origin);
  if (typeof expectedEnforced !== 'boolean') throw new Error('Explicitly choose the expected public quota switch: on or off.');
  if (token && !['free', 'creator'].includes(tier)) throw new Error('A test-account token requires expected tier free or creator.');
  if (!token && tier) throw new Error('Expected tier requires a test-account token.');
  const results = [];
  async function check(label, path, status, validate, auth = null, kind = 'json') {
    let response;
    try {
      response = await fetcher(new URL(path, base), {
        method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000),
        headers: { Accept: kind === 'json' ? 'application/json' : 'text/html',
          ...(auth ? { Authorization: 'Bearer ' + auth } : {}) },
      });
    } catch {
      results.push({ label, path, state: 'inconclusive', detail: 'Network/timeout/redirect failure; no response verified.' });
      return;
    }
    if (response.status !== status) {
      await response.body?.cancel().catch(() => {});
      results.push({ label, path, state: 'fail', detail: 'HTTP ' + response.status + '; expected ' + status });
      return;
    }
    try {
      const typeOK = kind === 'json' ? jsonType(response) && noStore(response)
        : /^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '');
      if (!typeOK) {
        await response.body?.cancel().catch(() => {});
        results.push({ label, path, state: 'fail', detail: 'Unexpected content type or missing API no-store.' });
        return;
      }
      const body = kind === 'json' ? await response.json() : await response.text();
      const valid = validate(body);
      results.push({ label, path, state: valid ? 'pass' : 'fail',
        detail: 'HTTP ' + status + '; ' + (valid ? 'contract verified' : 'response contract mismatch') });
    } catch {
      results.push({ label, path, state: 'fail', detail: 'Response could not be validated.' });
    }
  }
  // Sequential and bounded, even if a deployment is unhealthy.
  await check('Core service schema, storage and configuration', '/api/health/services', 200,
    b => b?.ready === true && ['account', 'privateProjects', 'sharing', 'billing'].every(key => b?.services?.[key] === true));
  await check('Sharing schema, storage and configuration', '/api/health/sharing', 200, b => b?.ready === true);
  await check('Public policy and expected enforcement', '/api/shares/entitlements', 200,
    b => anonymousPolicy(b) && b.enforced === expectedEnforced);
  await check('Gallery', '/api/gallery?limit=1', 200, b => Array.isArray(b?.items));
  await check('Public credit packages', '/api/billing/packages', 200,
    b => Array.isArray(b?.packages) && b.packages.length > 0
      && b.packages.every(p => typeof p.id === 'string' && positiveInt(p.credits) && positiveInt(p.priceCents) && p.currency === 'usd'));
  await check('Pricing initial HTML', '/pricing', 200,
    html => /<title>Pricing – InkPoem<\/title>/.test(html)
      && html.includes('https://inkpoem.com/pricing')
      && html.includes('more private storage, sharing space and cloud templates'), null, 'html');

  const protectedPaths = ['/api/me', '/api/me/entitlements', '/api/templates', '/api/billing/balance',
    '/api/me/projects', '/api/me/projects/usage', '/api/me/shares?limit=1'];
  for (const path of protectedPaths) {
    await check('Anonymous access denied', path, 401, b => typeof b?.error === 'string');
  }
  await check('Invalid auth must not become anonymous', '/api/shares/entitlements', 401,
    b => typeof b?.error === 'string', 'invalid-release-check-token');
  if (token) {
    // Do not call signed-in /api/me or /api/billing/balance: they can
    // provision an account. These GETs only read scoped metadata.
    await check('Creator template entitlement', '/api/me/entitlements', 200,
      b => b?.entitlements?.tier === tier && b.entitlements.templateLimit === (tier === 'creator' ? 200 : 50)
        && nonnegative(b.entitlements.templateCount), token);
    await check('Private project metadata', '/api/me/projects', 200, b => Array.isArray(b?.projects), token);
    await check('Private storage and versions', '/api/me/projects/usage', 200, b => privatePolicy(b, tier), token);
    await check('Account share list', '/api/me/shares?limit=1', 200, b => Array.isArray(b?.shares), token);
    await check('Account public storage entitlement', '/api/shares/entitlements', 200,
      b => sharePolicy(b, tier, expectedEnforced), token);
  } else {
    results.push({ label: 'Authenticated read-only checks', path: '', state: 'skip', detail: 'Supply a disposable test-account token and expected tier separately.' });
  }
  return results;
}

export async function main(args = process.argv.slice(2), env = process.env) {
  const [origin, mode, tier, ...rest] = args;
  if (!origin || !['on', 'off'].includes(mode) || rest.length || (tier && !['free', 'creator'].includes(tier))) {
    console.error('Usage: npm run release:check -- <https-origin> <on|off> [free|creator]');
    console.error('Optional: set INKPOEM_RELEASE_TEST_TOKEN in a local environment; never paste it into a command argument, log or issue.');
    return 2;
  }
  try {
    const results = await checkRelease({ origin, expectedEnforced: mode === 'on', token: env.INKPOEM_RELEASE_TEST_TOKEN, tier });
    for (const result of results) console.log(result.state.toUpperCase() + ' ' + result.label + ' ' + result.path + ' — ' + result.detail);
    const failed = results.some(r => r.state === 'fail' || r.state === 'inconclusive');
    console.log('Manual gates remain: migration/deployment evidence, R2 privacy, budget vars, staging writes, real email delivery and payments.');
    return failed ? 1 : 0;
  } catch {
    console.error('Invalid release-check configuration. Verify the explicit origin, expected switch, token and tier.');
    return 2;
  }
}
