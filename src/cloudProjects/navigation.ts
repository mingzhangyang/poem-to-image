import type { CloudProject } from './api';

interface OpenIntent {
  nonce: string;
  accountId: string;
  project: CloudProject;
  expiresAt: number;
}
let pending: OpenIntent | null = null;

/** Store one intentional same-tab handoff in memory only. Browser history
 * contains an opaque nonce, never the project title, asset or account ID.
 * Reloads, other tabs and expired/consumed intents cannot open a project.
 */
export function prepareCloudOpen(accountId: string, project: CloudProject): string {
  const nonce = crypto.randomUUID();
  pending = { nonce, accountId, project: { ...project }, expiresAt: Date.now() + 120_000 };
  if (typeof window !== 'undefined') window.setTimeout(() => {
    if (pending?.nonce === nonce) pending = null;
  }, 120_000);
  return nonce;
}

export function takeCloudOpen(nonce: unknown, accountId: string): CloudProject | null {
  if (!pending || pending.nonce !== nonce) return null;
  const intent = pending;
  pending = null;
  return intent.accountId === accountId && intent.expiresAt > Date.now() ? intent.project : null;
}

export function cloudOpenNonce(state: unknown): string | null {
  if (!state || typeof state !== 'object' || !('cloudOpenNonce' in state)) return null;
  return typeof state.cloudOpenNonce === 'string' ? state.cloudOpenNonce : null;
}
