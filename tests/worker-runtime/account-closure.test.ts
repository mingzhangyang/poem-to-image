import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { accountIsClosing, assertAccountOpen, recordIdentityDeletion } from '../../worker/accountClosure';
import { handleClerkDeletionWebhook } from '../../worker/clerkDeletionWebhook';
import worker from '../../worker/index';
import type { WorkerEnv } from '../../worker/env';
import { ensureUser, createPendingStripeOrder, fulfillStripeOrder, getBalance, getCreatorEntitlements,
  createUserTemplate, reserveGeneration, finalizeGenerationSuccess } from '../../worker/db';
import { reserveSnapshot, commitSnapshot, abandonSnapshot, type ProjectCandidate } from '../../worker/privateProjects/store';
import { reserveShareAttempt, finalizeShare } from '../../worker/shares/quotas';
import { readShareBudgets } from '../../worker/shares/budgets';

const uid = () => 'user_' + crypto.randomUUID();
const uuid = () => crypto.randomUUID();
const instance = 'ins_fixture';
const secretBytes = new TextEncoder().encode('fixture-not-a-real-signing-key-123456');
const secret = 'whsec_' + btoa(String.fromCharCode(...secretBytes));
const db = env.DB;

function payload(userId: string, eventType = 'user.deleted', instanceId = instance) {
  return { object: 'event', type: eventType, instance_id: instanceId, timestamp: Date.now(),
    data: { object: 'user', id: userId, deleted: true, email: 'private-fixture@example.test' } };
}
async function signed(value: unknown, messageId = 'msg_' + uuid(), age = 0, keyBytes = secretBytes) {
  const body = JSON.stringify(value);
  const stamp = String(Math.floor(Date.now() / 1000) - age);
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(messageId + '.' + stamp + '.' + body));
  return new Request('https://inkpoem.test/api/account/webhook/clerk', {
    method: 'POST', body, headers: {
      'svix-id': messageId, 'svix-timestamp': stamp,
      'svix-signature': 'v1,' + btoa(String.fromCharCode(...new Uint8Array(mac))),
    },
  });
}
async function send(value: unknown, id?: string, age?: number, key?: Uint8Array<ArrayBuffer>) {
  return handleClerkDeletionWebhook(await signed(value, id, age, key), db, secret, instance);
}
async function freeze(userId: string) {
  return db.prepare("INSERT INTO account_closure_requests(user_id,source,operator_ref,evidence_ref) VALUES (?,'operator','fixture-operator','fixture-ticket')")
    .bind(userId).run();
}
async function order(userId: string) {
  return createPendingStripeOrder(db, { userId, stripeSessionId: 'cs_test_' + uuid(),
    packageId: 'starter_20', amountPaidCents: 199, currency: 'usd', creditsGranted: 20 });
}
const candidate = (userId: string): ProjectCandidate => ({
  userId, projectId: uuid(), baseRevision: 0, objectId: uuid(), byteSize: 64,
  title: 'fixture', digest: 'fixture-digest', assetIndex: {},
});
function attempt(userId: string | null) {
  const id = uuid().replaceAll('-', '').slice(0, 12), key = uuid();
  const prefix = 'shares/' + id + '/' + key + '/';
  return { userId, id, attempt: key, imageKey: prefix + 'artwork.jpg', cardKey: prefix + 'card.jpg', bytes: 64 };
}
const identity = { title: 'fixture', author: '', deleteHash: 'f'.repeat(64), fingerprint: 'a'.repeat(64), expiry: 'never' as const };
const budgets = readShareBudgets({} as WorkerEnv);

describe('E2-B1 account closure admission and identity events', () => {
  it('requires correct signature, recent timestamp, correct Clerk instance and actual deletion object', async () => {
    const user = uid(), event = payload(user);
    const wrong = new TextEncoder().encode('wrong-signing-key-for-fixture-123456');
    expect((await send(event, undefined, 0, wrong)).status).toBe(400);
    expect((await send(event, undefined, 301)).status).toBe(400);
    expect((await send(event, undefined, -301)).status).toBe(400);
    expect((await send(payload(user, 'user.deleted', 'ins_other'))).status).toBe(403);
    expect((await send({ ...event, data: { ...event.data, deleted: false } })).status).toBe(400);
    expect((await send(payload(user, 'user.updated'))).status).toBe(200);
    expect(await accountIsClosing(db, user)).toBe(false);
    const configured = { ...env, CLERK_DELETION_WEBHOOK_SECRET: secret, CLERK_DELETION_INSTANCE_ID: instance } as WorkerEnv;
    expect((await worker.fetch(await signed(event), { ...configured, CLERK_DELETION_WEBHOOK_SECRET: undefined })).status).toBe(503);
    const oversized = new Request('https://inkpoem.test/api/account/webhook/clerk', { method: 'POST', body: 'x'.repeat(65537) });
    expect((await worker.fetch(oversized, configured)).status).toBe(413);
    expect((await worker.fetch(await signed(event), configured)).status).toBe(202);
    expect(await accountIsClosing(db, user)).toBe(true);
  });

  it('deduplicates concurrent delivery, rejects conflicting event ID, preserves operator evidence and prevents late account provisioning', async () => {
    const user = uid(), other = uid(), event = payload(user), message = 'msg_' + uuid();
    await freeze(user);
    const responses = await Promise.all(Array.from({ length: 5 }, () => send(event, message)));
    expect(responses.every(r => r.status === 202)).toBe(true);
    expect(await db.prepare('SELECT source, operator_ref, evidence_ref FROM account_closure_requests WHERE user_id = ?').bind(user).first())
      .toMatchObject({ source: 'operator', operator_ref: 'fixture-operator', evidence_ref: 'fixture-ticket' });
    expect(await db.prepare('SELECT COUNT(*) AS n FROM clerk_identity_deleted_events WHERE event_id = ?').bind(message).first()).toMatchObject({ n: 1 });
    expect(JSON.stringify(await db.prepare('SELECT * FROM clerk_identity_deleted_events WHERE event_id = ?').bind(message).first())).not.toContain('private-fixture@example.test');
    expect((await send(payload(other), message)).status).toBe(409);
    expect(await accountIsClosing(db, other)).toBe(false);
    await expect(ensureUser(db, user, 'fixture@example.test')).rejects.toThrow(/ACCOUNT_CLOSING/);
    expect(await db.prepare('SELECT id FROM users WHERE id = ?').bind(user).first()).toBeNull();
    await expect(db.prepare('DELETE FROM account_closure_requests WHERE user_id = ?').bind(user).run()).rejects.toThrow();
  });

  it('rolls back a deletion observation if the freeze cannot be persisted; retries safely', async () => {
    const user = uid(), event = payload(user), id = 'msg_' + uuid();
    await db.prepare("CREATE TRIGGER fixture_fail_closure BEFORE INSERT ON account_closure_requests BEGIN SELECT RAISE(ABORT, 'fixture'); END").run();
    try {
      expect((await send(event, id)).status).toBe(503);
      expect(await accountIsClosing(db, user)).toBe(false);
      expect(await db.prepare('SELECT event_id FROM clerk_identity_deleted_events WHERE event_id = ?').bind(id).first()).toBeNull();
    } finally {
      await db.prepare('DROP TRIGGER fixture_fail_closure').run();
    }
    expect((await send(event, id)).status).toBe(202);
  });

  it('blocks new templates, orders, debit admissions, and private writes but honors existing financial obligations', async () => {
    const user = uid(), other = uid();
    await ensureUser(db, user, 'fixture@example.test');
    await ensureUser(db, other, 'other@example.test');
    const paid = await order(user);
    await fulfillStripeOrder(db, paid.stripe_session_id, 'pi_' + uuid());
    const pending = await order(user);
    const gen = await reserveGeneration(db, user, uuid(), 'gemini', 8, 1);
    const tpl = await createUserTemplate(db, user, 'retained', '{}');
    const head = candidate(user);
    expect(await reserveSnapshot(db, head)).toBe(true);
    // Snapshot the actual retained state immediately before closure.
    const prior = await getCreatorEntitlements(db, user);
    expect(prior).toMatchObject({ tier: 'creator', templateCount: 1 });
    await freeze(user);
    await expect(assertAccountOpen(db, user)).rejects.toThrow('ACCOUNT_CLOSING');
    await expect(ensureUser(db, user, 'changed@example.test')).rejects.toThrow(/ACCOUNT_CLOSING/);
    await expect(createUserTemplate(db, user, 'blocked', '{}')).rejects.toThrow(/ACCOUNT_CLOSING/);
    await expect(order(user)).rejects.toThrow(/ACCOUNT_CLOSING/);
    await expect(reserveGeneration(db, user, uuid(), 'gemini', 8, 1)).rejects.toThrow(/ACCOUNT_CLOSING/);
    await expect(commitSnapshot(db, head)).rejects.toThrow(/ACCOUNT_CLOSING/);
    expect(await db.prepare('SELECT id FROM private_projects WHERE user_id = ?').bind(user).first()).toBeNull();
    expect(await db.prepare('SELECT id FROM custom_templates WHERE id = ?').bind(tpl.id).first()).not.toBeNull();
    expect(await getCreatorEntitlements(db, user)).toEqual(prior);
    await abandonSnapshot(db, head.objectId);
    // A simulated completed physical deletion retains ownership evidence
    // even though the ordinary cleanup removes the metadata row.
    await db.prepare("DELETE FROM private_project_objects WHERE id = ? AND state = 'garbage'").bind(head.objectId).run();
    expect(await db.prepare('SELECT user_id, parent_id FROM account_closure_storage_refs WHERE domain = ? AND object_id = ?')
      .bind('private_snapshot', head.objectId).first()).toMatchObject({ user_id: user, parent_id: head.projectId });
    await expect(reserveSnapshot(db, candidate(user))).rejects.toThrow(/ACCOUNT_CLOSING/);
    expect(await finalizeGenerationSuccess(db, user, gen.requestId, gen.transactionId)).toBe(19);
    expect((await fulfillStripeOrder(db, pending.stripe_session_id, 'pi_' + uuid())).status).toBe('completed');
    expect((await fulfillStripeOrder(db, pending.stripe_session_id, 'pi_' + uuid())).status).toBe('already_completed');
    expect(await getBalance(db, user)).toBe(39);
    expect(await createUserTemplate(db, other, 'other', '{}')).toBeTruthy();
    expect(await reserveSnapshot(db, candidate(other))).toBe(true);
    expect(await accountIsClosing(db, other)).toBe(false);
  });

  it('blocks signed-in share creation, claims and finalization in both quota modes without consuming rejected traffic', async () => {
    const user = uid(), other = uid();
    await ensureUser(db, user, 'fixture@example.test');
    const old = attempt(user);
    expect(await reserveShareAttempt(db, old, false, identity, true, budgets)).toBe(true);
    const anonymous = attempt(null);
    expect(await reserveShareAttempt(db, anonymous, false, identity, true, budgets)).toBe(true);
    expect(await finalizeShare(db, anonymous, 'image/jpeg', 0, 64, identity.deleteHash, identity.fingerprint, false)).toBe(true);
    await freeze(user);
    const before = await db.prepare("SELECT upload_attempts, upload_bytes FROM share_budget_days WHERE day = date('now')").first();
    for (const enforced of [false, true]) {
      const next = attempt(user);
      await expect(reserveShareAttempt(db, next, enforced, identity, true, budgets)).rejects.toThrow(/ACCOUNT_CLOSING/);
      expect(await db.prepare('SELECT id FROM shared_artworks WHERE id = ?').bind(next.id).first()).toBeNull();
      expect(await db.prepare('SELECT attempt_id FROM shared_artwork_upload_attempts WHERE attempt_id = ?').bind(next.attempt).first()).toBeNull();
    }
    expect(await db.prepare("SELECT upload_attempts, upload_bytes FROM share_budget_days WHERE day = date('now')").first()).toEqual(before);
    await expect(finalizeShare(db, old, 'image/jpeg', 0, 64, identity.deleteHash, identity.fingerprint, false)).rejects.toThrow(/ACCOUNT_CLOSING/);
    await expect(db.prepare('UPDATE shared_artworks SET owner_user_id = ? WHERE id = ?').bind(user, anonymous.id).run()).rejects.toThrow(/ACCOUNT_CLOSING/);
    expect(await db.prepare('SELECT owner_user_id, revoked_at FROM shared_artworks WHERE id = ?').bind(anonymous.id).first()).toMatchObject({ owner_user_id: null, revoked_at: null });
    // Existing cleanup may retire the attempt; exact keys stay available to
    // the later verifier. No R2 DELETE is performed in this fixture.
    await db.prepare('DELETE FROM shared_artwork_upload_attempts WHERE attempt_id = ?').bind(old.attempt).run();
    expect(await db.prepare('SELECT user_id, parent_id, image_key, card_key FROM account_closure_storage_refs WHERE object_id = ?').bind(old.attempt).first())
      .toMatchObject({ user_id: user, parent_id: old.id, image_key: old.imageKey, card_key: old.cardKey });
    expect(await reserveShareAttempt(db, attempt(other), false, identity, true, budgets)).toBe(true);
  });

  it('freezes a share-only account without provisioning D1 users or revoking existing content', async () => {
    const user = uid(), a = attempt(user);
    expect(await reserveShareAttempt(db, a, false, identity, true, budgets)).toBe(true);
    expect(await finalizeShare(db, a, 'image/jpeg', 0, 64, identity.deleteHash, identity.fingerprint, false)).toBe(true);
    expect(await recordIdentityDeletion(db, { eventId: 'msg_' + uuid(), userId: user, instanceId: instance, eventTimestamp: Date.now() })).toBe('recorded');
    expect(await accountIsClosing(db, user)).toBe(true);
    expect(await db.prepare('SELECT id FROM users WHERE id = ?').bind(user).first()).toBeNull();
    expect(await db.prepare('SELECT revoked_at, published_at FROM shared_artworks WHERE id = ?').bind(a.id).first())
      .toMatchObject({ revoked_at: null, published_at: expect.any(String) });
    await expect(db.prepare("UPDATE shared_artworks SET gallery_status = 'listed' WHERE id = ?").bind(a.id).run()).rejects.toThrow(/ACCOUNT_CLOSING/);
  });
});
