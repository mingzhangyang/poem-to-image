import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../../worker/index';
import type { WorkerEnv } from '../../worker/env';

describe('Worker HTTP boundaries', () => {
  it('adds no-store and security headers to public API responses', async () => {
    const response = await SELF.fetch('https://inkpoem.test/api/billing/packages');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-request-id')).toBeTruthy();
  });

  it('fails closed at the authentication boundary', async () => {
    const response = await SELF.fetch('https://inkpoem.test/api/me');
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('returns 404 JSON for unknown API routes instead of the SPA shell', async () => {
    const response = await SELF.fetch('https://inkpoem.test/api/not-a-route');
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns an Allow header for unsupported methods', async () => {
    const response = await SELF.fetch('https://inkpoem.test/api/billing/packages', {
      method: 'POST',
    });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('bounds the unauthenticated Stripe webhook body', async () => {
    const response = await SELF.fetch('https://inkpoem.test/api/billing/webhook/stripe', {
      method: 'POST',
      body: 'x'.repeat(256 * 1024 + 1),
    });
    expect(response.status).toBe(413);
  });

  it('adds document security headers to Worker-served HTML', async () => {
    const response = await SELF.fetch('https://inkpoem.test/privacy');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(response.headers.get('x-frame-options')).toBe('DENY');
  });
});

describe('Account runtime configuration', () => {
  const routes = [
    ['/api/me', 'GET'],
    ['/api/me/entitlements', 'GET'],
    ['/api/me/projects', 'GET'],
    ['/api/me/projects/usage', 'GET'],
    ['/api/me/projects/00000000-0000-4000-8000-000000000001', 'PUT'],
    ['/api/me/projects/00000000-0000-4000-8000-000000000001', 'DELETE'],
    ['/api/me/projects/00000000-0000-4000-8000-000000000001/snapshot', 'GET'],
    ['/api/me/projects/00000000-0000-4000-8000-000000000001/assets/thumbnail', 'GET'],
    ['/api/me/shares', 'GET'],
    ['/api/me/shares/owned', 'POST'],
    ['/api/me/shares/claim', 'POST'],
    ['/api/me/shares/abcdefgh1234/gallery', 'PUT'],
    ['/api/templates', 'GET'],
    ['/api/templates', 'POST'],
    ['/api/templates/example', 'PATCH'],
    ['/api/templates/example', 'DELETE'],
    ['/api/billing/balance', 'GET'],
    ['/api/billing/history', 'GET'],
  ] as const;

  function configured(): WorkerEnv {
    return {
      ...(env as unknown as WorkerEnv),
      DB: env.DB,
      ARTWORKS: env.ARTWORKS,
      ASSETS: env.ASSETS,
      CLERK_SECRET_KEY: 'test_clerk_secret',
      CLERK_JWT_ISSUER: 'https://clerk.test',
      CLERK_ALLOWED_AUTHORIZED_PARTIES: 'https://inkpoem.test',
    };
  }

  const missing: [string, Partial<WorkerEnv>][] = [
    ['Clerk secret', { CLERK_SECRET_KEY: undefined }],
    ['Clerk issuer', { CLERK_JWT_ISSUER: undefined }],
    ['Clerk allowed origins', { CLERK_ALLOWED_AUTHORIZED_PARTIES: undefined }],
    ['empty allowed origins', { CLERK_ALLOWED_AUTHORIZED_PARTIES: ' , ' }],
    ['D1 binding', { DB: undefined as unknown as D1Database }],
  ];

  it.each(missing)('returns diagnostic 503 with no private values when %s is missing', async (_name, override) => {
    const bindings = { ...configured(), ...override };
    for (const [path, method] of routes) {
      const response = await worker.fetch(new Request('https://inkpoem.test' + path, { method }), bindings);
      expect(response.status, path).toBe(503);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('x-request-id')).toBeTruthy();
      expect(await response.json()).toEqual({
        error: 'Account service is not configured.',
        code: 'ACCOUNT_CONFIG_UNAVAILABLE',
      });
    }
  });

  it('returns 401, not 503, without a token when the required bindings are present', async () => {
    for (const [path, method] of routes) {
      const response = await worker.fetch(new Request('https://inkpoem.test' + path, { method }), configured());
      expect(response.status, path).toBe(401);
      expect(await response.json()).toMatchObject({ code: 'UNAUTHORIZED' });
    }
  });

  it('keeps public gallery reads independent of Clerk configuration', async () => {
    const override: Partial<WorkerEnv> = { CLERK_JWT_ISSUER: undefined };
    const bindings = { ...configured(), ...override };
    const response = await worker.fetch(new Request('https://inkpoem.test/api/gallery'), bindings);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ items: [] });
  });
});
