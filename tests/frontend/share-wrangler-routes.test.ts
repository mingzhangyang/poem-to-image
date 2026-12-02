import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

for (const path of ['wrangler.jsonc']) {
  test(`${path}: share routes are handled by Worker before SPA fallback`, () => {
    const config = JSON.parse(readFileSync(path, 'utf8')) as {
      assets?: {
        not_found_handling?: string;
        run_worker_first?: string[] | boolean;
      };
    };
    assert.equal(config.assets?.not_found_handling, 'single-page-application');
    const patterns = config.assets?.run_worker_first;
    assert.ok(Array.isArray(patterns), 'Expected explicit Worker-first route patterns');
    assert.ok(patterns.includes('/s/*'), 'Share pages and images must bypass SPA fallback');
    assert.ok(patterns.includes('/api/*'), 'Every API request must invoke the Worker before SPA assets');
  });
}

test('production deploy carries the Clerk verification variables', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as {
    keep_vars?: boolean;
    vars?: Record<string, string>;
  };
  // Without these, every account route returns 503 before verifying the token
  // (the 2026-11-28 incident). They are not secrets, so the config owns them.
  assert.equal(config.vars?.CLERK_JWT_ISSUER, 'https://clerk.inkpoem.com');
  // Both origins the Worker serves, and nothing else: a token minted on a
  // missing origin is rejected with 401, an extra origin widens the allowlist.
  const parties = (config.vars?.CLERK_ALLOWED_AUTHORIZED_PARTIES ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .sort();
  assert.deepEqual(parties, ['https://inkpoem.com', 'https://www.inkpoem.com']);
  for (const name of ['CLERK_SECRET_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'SHARE_REPORT_SECRET', 'GEMINI_API_KEY', 'OPENAI_API_KEY']) {
    assert.equal(config.vars?.[name], undefined, `${name} must stay an encrypted secret, not a plain var`);
  }
  assert.equal(config.keep_vars, true, 'Deploys must keep variables added in the Dashboard (e.g. CLERK_JWT_AUDIENCE)');
});

test('private project storage is a distinct binding from public share snapshots', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as {
    r2_buckets?: { binding: string; bucket_name: string }[];
  };
  const shares = config.r2_buckets?.find(bucket => bucket.binding === 'ARTWORKS');
  const projects = config.r2_buckets?.find(bucket => bucket.binding === 'PRIVATE_PROJECTS');
  assert.ok(shares && projects);
  assert.equal(projects.bucket_name, 'inkpoem-private-projects');
  assert.notEqual(shares.bucket_name, projects.bucket_name);
});


const sharePolicyFlags = [
  'SHARE_QUOTAS_ENABLED',
  'SHARE_WEEKLY_SUMMARY_EMAIL',
  'SHARE_BUDGET_ALERT_EMAIL',
  'SHARE_INVENTORY_ENABLED',
] as const;

const sharePolicyThresholds = {
  SHARE_NETWORK_HOURLY_LIMIT: '5',
  SHARE_NETWORK_DAILY_LIMIT: '20',
  SHARE_BUDGET_ALERT_PERCENT: '80',
  SHARE_CLEANUP_ALERT_HOURS: '24',
};

function assertSharePolicyFlags(vars?: Record<string, unknown>) {
  for (const name of sharePolicyFlags) {
    const value = vars?.[name];
    assert.ok(value === 'true' || value === 'false', `${name} must explicitly be the string true or false`);
  }
}

test('production deploy owns share policy switches and thresholds without owning dynamic site caps', () => {
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')) as {
    keep_vars?: boolean;
    vars?: Record<string, string>;
  };
  // The release config enables these flags, but an authorized config-only
  // rollback must pass the same verification without changing this test.
  assertSharePolicyFlags(config.vars);
  for (const [name, value] of Object.entries(sharePolicyThresholds)) {
    assert.equal(config.vars?.[name], value, `${name} must be explicitly version-controlled`);
  }
  assert.equal(config.keep_vars, true);
  for (const name of ['SHARE_PUBLISH_PAUSED', 'SHARE_DAILY_SHARE_LIMIT', 'SHARE_DAILY_UPLOAD_BYTES',
    'SHARE_ANONYMOUS_DAILY_LIMIT', 'SHARE_ANONYMOUS_DAILY_BYTES', 'SHARE_TOTAL_STORAGE_BYTES']) {
    assert.equal(config.vars?.[name], undefined, `${name} remains operator-managed`);
  }
});

test('share policy verification permits individual and complete config-only rollbacks', () => {
  const enabled = Object.fromEntries(sharePolicyFlags.map(name => [name, 'true']));
  assert.doesNotThrow(() => assertSharePolicyFlags(enabled));
  for (const name of sharePolicyFlags) {
    assert.doesNotThrow(() => assertSharePolicyFlags({ ...enabled, [name]: 'false' }));
  }
  assert.doesNotThrow(() => assertSharePolicyFlags(Object.fromEntries(sharePolicyFlags.map(name => [name, 'false']))));
});

test('share policy verification rejects missing or non-string boolean switches', () => {
  const enabled = Object.fromEntries(sharePolicyFlags.map(name => [name, 'true']));
  for (const name of sharePolicyFlags) {
    for (const value of [undefined, true, false, '', 'TRUE', '0', ' false ']) {
      assert.throws(() => assertSharePolicyFlags({ ...enabled, [name]: value }), new RegExp(name));
    }
  }
});
