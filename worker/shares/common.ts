import { jsonResponse } from '../http';
import type { WorkerEnv } from '../env';

const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{12}$/;
export type ShareExpiry = '7d' | '30d' | 'never';

export function available(env: WorkerEnv): boolean {
  return !!(env.DB && env.ARTWORKS);
}

// Production requests must originate from this Worker host. When running Vite
// locally, the browser's :3000 origin differs from the proxied Worker's :8787.
export function hasAllowedOrigin(request: Request): boolean {
  const rawOrigin = request.headers.get('origin');
  if (!rawOrigin) return true; // CLI clients do not always send Origin.
  const requestUrl = new URL(request.url);
  let browserOrigin: URL;
  try {
    browserOrigin = new URL(rawOrigin);
  } catch {
    return false;
  }
  if (browserOrigin.origin === requestUrl.origin) return true;
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  return requestUrl.protocol === 'http:' && browserOrigin.protocol === 'http:'
    && localHosts.has(requestUrl.hostname) && localHosts.has(browserOrigin.hostname);
}

export function isShareId(id: string): boolean {
  return SHARE_ID_PATTERN.test(id);
}

export async function tokenHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function artworkUrl(request: Request, id: string): string {
  // Vite :3000 proxies /api to Worker :8787 with changeOrigin. In local
  // development only, use the browser's validated loopback Origin so the
  // creator's localStorage token and public viewer share the same origin.
  const origin = request.headers.get('origin');
  if (origin && hasAllowedOrigin(request)) {
    const frontend = new URL(origin);
    const worker = new URL(request.url);
    const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
    if (frontend.protocol === 'http:' && worker.protocol === 'http:'
      && loopback.has(frontend.hostname) && loopback.has(worker.hostname)) {
      return new URL('/s/' + id, frontend).toString();
    }
  }
  return new URL('/s/' + id, request.url).toString();
}

export function imagePath(id: string, mime: string): string {
  return '/s/' + id + '/image.' + (mime === 'image/png' ? 'png' : 'jpg');
}

export function notFound() {
  return jsonResponse({ error: 'Artwork not found.', code: 'NOT_FOUND' }, 404);
}
