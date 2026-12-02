import { bodyErrorResponse, jsonResponse, readBoundedBytes } from './http';
import { recordIdentityDeletion } from './accountClosure';
import { logError, logInfo } from './observability';

const MAX_BODY = 64 * 1024;
const MAX_AGE_SECONDS = 300;
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const userPattern = /^user_[A-Za-z0-9_-]{1,123}$/;
const instancePattern = /^ins_[A-Za-z0-9_-]{1,124}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
function base64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}

/** Svix signs exactly id.timestamp.raw bytes. Endpoint-specific signing
 * secret is separate from the Clerk API key. Verify each v1 signature
 * using Web Crypto; do not compare encoded MACs. */
export async function verifyClerkDeletionSignature(body: Uint8Array, headers: Headers, secret: string, now = Date.now()): Promise<boolean> {
  const id = headers.get('svix-id') ?? '';
  const stamp = headers.get('svix-timestamp') ?? '';
  const signature = headers.get('svix-signature') ?? '';
  if (!idPattern.test(id) || !/^\d{1,12}$/.test(stamp) || signature.length > 4096
    || Math.abs(Math.floor(now / 1000) - Number(stamp)) > MAX_AGE_SECONDS || !secret.startsWith('whsec_')) return false;
  try {
    const rawKey = base64(secret.slice(6));
    if (rawKey.byteLength < 24) return false;
    const key = await crypto.subtle.importKey('raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const prefix = new TextEncoder().encode(id + '.' + stamp + '.');
    const message = new Uint8Array(prefix.byteLength + body.byteLength);
    message.set(prefix);
    message.set(body, prefix.byteLength);
    for (const value of signature.trim().split(/\s+/)) {
      if (!/^v1,[A-Za-z0-9+/]{43}=$/.test(value)) continue;
      if (await crypto.subtle.verify('HMAC', key, base64(value.slice(3)), message)) return true;
    }
  } catch { /* Malformed secret or signature: fail closed. */ }
  return false;
}

export async function handleClerkDeletionWebhook(request: Request, db: D1Database, secret?: string, expectedInstance?: string): Promise<Response> {
  if (!secret || !expectedInstance || !instancePattern.test(expectedInstance)) return jsonResponse({ error: 'Clerk deletion webhook not configured.' }, 503);
  let body: Uint8Array;
  try {
    body = await readBoundedBytes(request, MAX_BODY);
  } catch (error) {
    return bodyErrorResponse(error) ?? jsonResponse({ error: 'Invalid webhook body.' }, 400);
  }
  if (!await verifyClerkDeletionSignature(body, request.headers, secret)) return jsonResponse({ error: 'Invalid webhook signature.' }, 400);
  let value: unknown;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); }
  catch { return jsonResponse({ error: 'Invalid webhook JSON.' }, 400); }
  if (!isRecord(value) || value.object !== 'event' || typeof value.type !== 'string') return jsonResponse({ error: 'Invalid Clerk event.' }, 400);
  if (value.instance_id !== expectedInstance) return jsonResponse({ error: 'Unexpected Clerk instance.' }, 403);
  if (value.type !== 'user.deleted') return jsonResponse({ received: true, status: 'ignored' });
  if (!isRecord(value.data) || value.data.object !== 'user' || value.data.deleted !== true
    || typeof value.data.id !== 'string' || !userPattern.test(value.data.id)
    || typeof value.timestamp !== 'number' || !Number.isSafeInteger(value.timestamp) || value.timestamp <= 0) {
    return jsonResponse({ error: 'Invalid Clerk deletion event.' }, 400);
  }
  try {
    const result = await recordIdentityDeletion(db, {
      eventId: request.headers.get('svix-id')!, userId: value.data.id,
      instanceId: expectedInstance, eventTimestamp: value.timestamp,
    });
    if (result === 'conflict') {
      logError('account.clerk_deletion_conflict', new Error('Conflicting message identity'));
      return jsonResponse({ error: 'Conflicting event identity. Review required.' }, 409);
    }
    logInfo('account.clerk_deletion_registered', { replay: result === 'replay' });
    return jsonResponse({ received: true, status: 'closure_pending' }, 202);
  } catch (error) {
    logError('account.clerk_deletion_persist_failed', error);
    return jsonResponse({ error: 'Deletion event could not be recorded. Retry required.' }, 503);
  }
}
