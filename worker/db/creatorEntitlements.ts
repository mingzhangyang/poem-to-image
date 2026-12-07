import type { CreatorEntitlements } from '../../src/creatorEntitlements';
import { privateStorageBytesSqlCase } from '../../src/creatorStorage';

export const FREE_TEMPLATE_LIMIT = 50;
export const CREATOR_TEMPLATE_LIMIT = 200;

/**
 * The existing fulfilled order and matching succeeded ledger entry are the
 * entitlement record. Both are written by the same D1 fulfillment batch.
 * Derive expiry from that immutable completion timestamp, not the time of a
 * retry or webhook delivery. A verified legacy top-up supplies the timestamp
 * when its order predates fulfilled_at. No separate grant can be lost or
 * duplicated, and the most recent eligible expiry wins.
 *
 * This exact scalar query is also used inside the atomic template INSERT.
 * SQLite CURRENT_TIMESTAMP and datetime() use UTC.
 */
export const CREATOR_EXPIRY_SQL = `
  SELECT MAX(datetime(COALESCE(o.fulfilled_at, t.created_at), '+12 months')) AS expires_at
  FROM orders o
  JOIN credit_transactions t ON t.related_order_id = o.id AND t.type = 'topup'
    AND t.user_id = o.user_id AND t.status = 'succeeded' AND t.amount = o.credits_granted
  WHERE o.user_id = ? AND o.status = 'completed'
    AND o.amount_paid_cents > 0 AND o.credits_granted > 0
    AND datetime(COALESCE(o.fulfilled_at, t.created_at)) <= CURRENT_TIMESTAMP
`;

/**
 * Private storage of the largest package among eligible purchases still in
 * their 12 months, or NULL when none is. Same eligibility as
 * CREATOR_EXPIRY_SQL, so a non-NULL value implies an active Creator tier.
 */
export const CREATOR_PRIVATE_BYTES_SQL = `
  SELECT MAX(${privateStorageBytesSqlCase('o.package_id')}) AS private_bytes
  FROM orders o
  JOIN credit_transactions t ON t.related_order_id = o.id AND t.type = 'topup'
    AND t.user_id = o.user_id AND t.status = 'succeeded' AND t.amount = o.credits_granted
  WHERE o.user_id = ? AND o.status = 'completed'
    AND o.amount_paid_cents > 0 AND o.credits_granted > 0
    AND datetime(COALESCE(o.fulfilled_at, t.created_at)) <= CURRENT_TIMESTAMP
    AND datetime(COALESCE(o.fulfilled_at, t.created_at), '+12 months') > CURRENT_TIMESTAMP
`;

export async function getCreatorEntitlements(db: D1Database, userId: string): Promise<CreatorEntitlements> {
  const row = await db.prepare(`
    SELECT CASE WHEN expires_at > CURRENT_TIMESTAMP THEN 'creator' ELSE 'free' END AS tier,
        strftime('%Y-%m-%dT%H:%M:%SZ', expires_at) AS expiresAt,
        (SELECT COUNT(*) FROM custom_templates WHERE user_id = ?) AS templateCount
        FROM (${CREATOR_EXPIRY_SQL})
  `).bind(userId, userId).first<Pick<CreatorEntitlements, 'tier' | 'expiresAt' | 'templateCount'>>();
  if (!row) throw new Error('Unable to read Creator entitlements.');
  return {
    ...row,
    templateLimit: row.tier === 'creator' ? CREATOR_TEMPLATE_LIMIT : FREE_TEMPLATE_LIMIT,
  };
}
