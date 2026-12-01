import type { CloudOpenProject } from './api';

interface OpenIntent {
  nonce: string;
  accountId: string;
  project: CloudOpenProject;
  expiresAt: number;
}
let pending: OpenIntent | null = null;

/** Store one intentional same-tab handoff in memory only. Browser history
 * contains an opaque nonce, never the project title, asset or account ID.
 * Reloads, other tabs and expired/consumed intents cannot open a project.
 */
export function prepareCloudOpen(accountId: string, project: CloudOpenProject): string {
  const nonce = crypto.randomUUID();
  pending = { nonce, accountId, project: { ...project }, expiresAt: Date.now() + 120_000 };
  if (typeof window !== 'undefined') window.setTimeout(() => {
    if (pending?.nonce === nonce) pending = null;
  }, 120_000);
  return nonce;
}

/** Non-consuming check for onboarding while auth/the editor is booting. */
export function pendingCloudOpenExpiry(nonce: string | null, accountId?: string | null): number | null {
  if (!pending || pending.nonce !== nonce || pending.expiresAt <= Date.now()) return null;
  if (accountId !== undefined && pending.accountId !== accountId) return null;
  return pending.expiresAt;
}

export function takeCloudOpen(nonce: unknown, accountId: string | null): CloudOpenProject | null {
  if (!pending || pending.nonce !== nonce) return null;
  const intent = pending;
  pending = null;
  return intent.accountId === accountId && intent.expiresAt > Date.now() ? intent.project : null;
}

export function cloudOpenNonce(state: unknown): string | null {
  if (!state || typeof state !== 'object' || !('cloudOpenNonce' in state)) return null;
  return typeof state.cloudOpenNonce === 'string' ? state.cloudOpenNonce : null;
}

/** Remove only the handled nonce, not unrelated router state. */
export function withoutCloudOpenNonce(state: unknown): unknown {
  if (!state || typeof state !== 'object' || !('cloudOpenNonce' in state)) return state;
  const next = { ...state } as Record<string, unknown>;
  delete next.cloudOpenNonce;
  return Object.keys(next).length ? next : null;
}
