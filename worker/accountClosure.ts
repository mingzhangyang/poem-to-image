import { jsonResponse } from './http';

export class AccountClosingError extends Error {
  constructor() { super('ACCOUNT_CLOSING'); }
}

/** A D1 BEFORE trigger is the authoritative transactional admission guard.
 * This fast check prevents even provider requests for already frozen users.
 * The durable marker is independent of the existence of a users row. */
export async function accountIsClosing(db: D1Database, userId: string): Promise<boolean> {
  return (await db.prepare('SELECT 1 AS frozen FROM account_closure_requests WHERE user_id = ?')
    .bind(userId).first<{ frozen: number }>()) !== null;
}
export class AccountStateUnavailableError extends Error {
  constructor(cause: unknown) { super('Account state unavailable.', { cause }); }
}

export async function assertAccountOpen(db: D1Database, userId: string): Promise<void> {
  let closing: boolean;
  try {
    closing = await accountIsClosing(db, userId);
  } catch (error) {
    // Never treat an unreadable freeze marker as an open account.
    throw new AccountStateUnavailableError(error);
  }
  if (closing) throw new AccountClosingError();
}
export function isAccountClosingError(error: unknown): boolean {
  // D1 wraps SQLite RAISE(ABORT) in its own error type.
  return error instanceof Error && (error instanceof AccountClosingError || /\bACCOUNT_CLOSING\b/.test(error.message));
}
export function accountClosingResponse(): Response {
  return jsonResponse({ code: 'ACCOUNT_CLOSING', error: 'Account closure is pending. Contact support. Local creation remains available.' }, 423);
}

export interface IdentityDeletionEvent {
  eventId: string;
  userId: string;
  instanceId: string;
  eventTimestamp: number;
}

/** One transaction, including the freeze marker via AFTER INSERT. Exact
 * repeated delivery is harmless, including if an operator registered first.
 * Never trust unverified payload or map by email. Never delete content here. */
export async function recordIdentityDeletion(db: D1Database, event: IdentityDeletionEvent): Promise<'recorded' | 'replay' | 'conflict'> {
  const inserted = await db.prepare(`
    INSERT INTO clerk_identity_deleted_events(event_id, user_id, instance_id, event_timestamp)
    VALUES (?, ?, ?, ?) ON CONFLICT(event_id) DO NOTHING RETURNING event_id
  `).bind(event.eventId, event.userId, event.instanceId, event.eventTimestamp).first();
  if (inserted) return 'recorded';
  const prior = await db.prepare('SELECT user_id, instance_id, event_timestamp FROM clerk_identity_deleted_events WHERE event_id = ?')
    .bind(event.eventId).first<{ user_id: string; instance_id: string; event_timestamp: number }>();
  if (!prior) throw new Error('Identity deletion persistence not confirmed');
  return prior.user_id === event.userId && prior.instance_id === event.instanceId && prior.event_timestamp === event.eventTimestamp
    ? 'replay' : 'conflict';
}
