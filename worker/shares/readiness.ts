import { jsonResponse, methodNotAllowed } from '../http';
import type { WorkerEnv } from '../env';
import { logError } from '../observability';
import { reportsConfigured } from '../reportSecret';
import { readBudgetUsage, readShareBudgets } from './budgets';

/**
 * Read-only production sharing preflight. Avoid returning database exceptions,
 * bucket names, object keys or creator credentials to unauthenticated callers.
 * In particular, a configured D1 binding is not proof migration 0005 ran.
 */
export async function getShareReadiness(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  if (!env.DB) return jsonResponse({ ready: false, code: 'SHARE_DB_UNAVAILABLE' }, 503);
  if (!env.ARTWORKS) return jsonResponse({ ready: false, code: 'SHARE_STORAGE_UNAVAILABLE' }, 503);
  try {
    // Referencing these columns works even with an empty table and detects
    // a missing/incomplete migration before the first user tries to publish.
    // Use an explicit, exhaustive projection: SELECT * silently succeeds if
    // a column required by publish/revoke/maintenance is absent. Keep this
    // aligned with the full 0005 migration, including cleanup columns.
    await env.DB.prepare(
      `SELECT id, title, author, image_key, image_type, card_key, thumbnail_ready,
              delete_token_hash, content_fingerprint, created_at,
              published_at, revoked_at, assets_deleted_at, expiry_policy, expires_at,
              gallery_status, gallery_requested_at, gallery_listed_at, gallery_reviewed_at,
              owner_user_id, gallery_review_generation, gallery_moderation_hold,
              storage_bytes, share_policy_version, byte_checked_at
       FROM shared_artworks LIMIT 1`,
    ).all();
    // The public gallery and visitor reports (migration 0007).
    await env.DB.prepare(
      'SELECT share_id, reporter_hash, reason, created_at, review_generation FROM share_reports LIMIT 1',
    ).all();
    await env.DB.prepare(
      'SELECT share_id, created_at, sent_at, lease_until, lease_token FROM gallery_notifications LIMIT 1',
    ).all();
    await env.DB.prepare(
      `SELECT attempt_id, share_id, image_key, card_key, created_at, reserved_bytes, released_at, anonymous_upload
       FROM shared_artwork_upload_attempts LIMIT 1`,
    ).all();
    await readBudgetUsage(env.DB);
    await env.DB.prepare('SELECT week_start, sent_at, lease_until, lease_token FROM share_weekly_reports LIMIT 1').all();
    await env.DB.prepare('SELECT outcome_samples, outcome_server_errors, outcome_quota_rejections, outcome_rate_limits, audit_stale_cleanup, audit_ledger_mismatch FROM share_budget_days LIMIT 1').all();
    // Both first-time publish and cancellation of an unknown ID consume a
    // rate-limit bucket. A missing 0002 table can break both while /s/:id
    // still responds with a normal "Artwork unavailable" 404.
    await env.DB.prepare(
      'SELECT key, bucket_start, count, expires_at FROM rate_limits LIMIT 1',
    ).all();
  } catch (error) {
    logError('share.health_database_failed', error);
    return jsonResponse({ ready: false, code: 'SHARE_SCHEMA_UNAVAILABLE' }, 503);
  }
  try {
    // HEAD is read-only, and a missing object is a successful reachability test.
    await env.ARTWORKS.head('health/inkpoem-readiness-probe-nonexistent');
  } catch (error) {
    logError('share.health_storage_failed', error);
    return jsonResponse({ ready: false, code: 'SHARE_STORAGE_UNAVAILABLE' }, 503);
  }
  // Visitor reports need the HMAC secret; without it they fail with 503.
  if (!reportsConfigured(env)) return jsonResponse({ ready: false, code: 'SHARE_REPORTS_UNCONFIGURED' }, 503);
  try { readShareBudgets(env); } catch {
    return jsonResponse({ ready: false, code: 'SHARE_BUDGET_UNAVAILABLE' }, 503);
  }
  return jsonResponse({ ready: true });
}
