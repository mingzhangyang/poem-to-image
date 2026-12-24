/** One same-tab handoff from the Library to the editor, kept in memory only.
 * Browser history holds an opaque nonce; a reload or another tab cannot
 * replay it. `new` starts a fresh artwork; any other value is a work ID.
 */
export type LocalOpenRequest = { kind: 'open'; id: string } | { kind: 'new' };

interface Intent { nonce: string; request: LocalOpenRequest; expiresAt: number }
let pending: Intent | null = null;
const LIFETIME_MS = 120_000;

export function prepareLocalOpen(request: LocalOpenRequest, now = Date.now()): string {
  const nonce = crypto.randomUUID();
  pending = { nonce, request: request.kind === 'open' ? { kind: 'open', id: request.id } : { kind: 'new' }, expiresAt: now + LIFETIME_MS };
  return nonce;
}

export function takeLocalOpen(nonce: unknown, now = Date.now()): LocalOpenRequest | null {
  if (!pending || typeof nonce !== 'string' || pending.nonce !== nonce) return null;
  const intent = pending;
  pending = null;
  return intent.expiresAt > now ? intent.request : null;
}

export function localOpenNonce(state: unknown): string | null {
  if (!state || typeof state !== 'object' || !('localOpenNonce' in state)) return null;
  return typeof state.localOpenNonce === 'string' ? state.localOpenNonce : null;
}

export function withoutLocalOpenNonce(state: unknown): unknown {
  if (!state || typeof state !== 'object' || !('localOpenNonce' in state)) return state;
  const next = { ...state } as Record<string, unknown>;
  delete next.localOpenNonce;
  return Object.keys(next).length ? next : null;
}
