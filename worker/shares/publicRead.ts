import { applySecurityHeaders, jsonResponse, methodNotAllowed } from '../http';
import type { WorkerEnv } from '../env';
import { available, artworkUrl, imagePath, notFound } from './common';
import { lookupShare, type ShareRecord } from './records';
import { thumbnailKey } from './cleanup';

function publicShare(request: Request, row: ShareRecord) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    url: artworkUrl(request, row.id),
    imageUrl: imagePath(row.id, row.image_type),
    cardUrl: '/s/' + row.id + '/card.jpg',
  };
}

export async function getShareApi(request: Request, env: WorkerEnv, id: string): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  if (!available(env)) return jsonResponse({ error: 'Sharing is not configured.' }, 503);
  const row = await lookupShare(env.DB, id);
  return row ? jsonResponse(publicShare(request, row)) : notFound();
}

export async function getShareImage(request: Request, env: WorkerEnv, id: string, variant: 'image' | 'card' | 'thumb'): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed(['GET', 'HEAD']);
  if (!available(env)) return jsonResponse({ error: 'Sharing is not configured.' }, 503);
  const row = await lookupShare(env.DB, id);
  if (!row) return notFound();
  const read = (key: string) => request.method === 'HEAD' ? env.ARTWORKS.head(key) : env.ARTWORKS.get(key);
  const useThumbnail = variant === 'thumb' && row.thumbnail_ready === 1;
  const key = variant === 'card' ? row.card_key : useThumbnail ? thumbnailKey(row.card_key) : row.image_key;
  let type = variant === 'card' || useThumbnail ? 'image/jpeg' : row.image_type;
  let object = await read(key);
  if (!object && useThumbnail) {
    // A confirmed derivative may still be missing in R2. Only then fall back.
    // Legacy and failed-thumbnail shares go directly to the original.
    object = await read(row.image_key);
    type = row.image_type;
  }
  if (!object) return notFound();
  const headers = new Headers({
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Content-Disposition': 'inline',
  });
  return applySecurityHeaders(new Response(request.method === 'HEAD' ? null : (object as R2ObjectBody).body, { headers }));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]!);
}

function upsertMeta(html: string, kind: 'name' | 'property', key: string, value: string): string {
  const tag = '<meta ' + kind + '="' + key + '" content="' + escapeHtml(value) + '" />';
  const pattern = new RegExp('<meta\\s+' + kind + '="' + key + '"[^>]*>', 'i');
  if (pattern.test(html)) return html.replace(pattern, () => tag);
  return html.replace('</head>', tag + '\n</head>');
}

export async function getShareHtml(request: Request, env: WorkerEnv, id: string): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed(['GET', 'HEAD']);
  if (!available(env)) return jsonResponse({ error: 'Sharing is not configured.' }, 503);
  const row = await lookupShare(env.DB, id);
  const shell = await env.ASSETS.fetch(new Request(new URL('/', request.url), { method: 'GET' }));
  if (!shell.ok) return applySecurityHeaders(new Response('App shell unavailable', { status: 503 }));
  if (!row) {
    // Serve the localized viewer's unavailable state even on a direct navigation.
    const unavailable = upsertMeta(await shell.text(), 'name', 'robots', 'noindex')
      .replace(/<title>[\s\S]*?<\/title>/i, '<title>Artwork unavailable · InkPoem</title>');
    return applySecurityHeaders(new Response(request.method === 'HEAD' ? null : unavailable, {
      status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    }));
  }
  const url = artworkUrl(request, id);
  const title = row.title + ' · InkPoem';
  const description = row.author ? row.title + ' — ' + row.author + ' · InkPoem' : row.title + ' · Made with InkPoem';
  const cardUrl = new URL('/s/' + id + '/card.jpg', request.url).toString();
  let html = await shell.text();
  const head = [
    ['name', 'description', description],
    ['name', 'robots', 'index, follow'],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', url],
    ['property', 'og:image', cardUrl],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:type', 'article'],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:image', cardUrl],
  ] as const;
  for (const [kind, name, value] of head) html = upsertMeta(html, kind, name, value);
  html = html.replace(/<title>[\s\S]*?<\/title>/i, () => '<title>' + escapeHtml(title) + '</title>');
  html = html.replace(/<link\s+rel="canonical"[^>]*>/i, () => '<link rel="canonical" href="' + escapeHtml(url) + '" />');
  // The stock app's WebApplication JSON-LD remains. Add this page's artwork data.
  const structured = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'VisualArtwork', name: row.title,
    creator: row.author, image: cardUrl, url,
  }).replace(/</g, '\\u003c');
  html = html.replace('</head>', () => '<script type="application/ld+json">' + structured + '</script>\n</head>');
  return applySecurityHeaders(new Response(request.method === 'HEAD' ? null : html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  }));
}
