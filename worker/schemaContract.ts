import { SCHEMA_DEFINITION_SHA256, schemaDefinitionFingerprint } from './schemaDefinitions.ts';

// Expected production schema, grouped by service. Keep in sync with schema.sql
// and migrations; the contract tests reject missing tables, columns, indexes
// and triggers. Only code-owned identifiers enter these read-only statements.
export const SCHEMA_CONTRACT = {
  account: {
    tables: {
      users: 'id, email, created_at',
      orders: 'id, user_id, stripe_session_id, stripe_payment_intent_id, package_id, amount_paid_cents, currency, credits_granted, status, fulfilled_at, fulfillment_attempted_at, fulfillment_token, failure_reason, payment_confirmed_at, created_at, updated_at',
      credit_transactions: 'id, user_id, type, amount, balance_after, related_order_id, related_request_id, provider, status, metadata_json, created_at',
      custom_templates: 'id, user_id, name, data, created_at',
      account_closure_requests: 'user_id, source, operator_ref, evidence_ref, requested_at',
      clerk_identity_deleted_events: 'event_id, user_id, instance_id, event_timestamp, received_at',
      account_closure_storage_refs: 'domain, object_id, user_id, parent_id, image_key, card_key, captured_at',
    },
    indexes: [
      'idx_credit_transactions_user_id',
      'idx_orders_user_id',
      'idx_custom_templates_user_id',
      'idx_credit_transactions_one_topup_per_order',
      'idx_credit_transactions_one_debit_per_request',
      'idx_orders_reconciliation',
      'idx_orders_paid_pending',
      'idx_orders_payment_intent',
      'idx_account_closure_requested',
      'idx_clerk_deleted_user',
      'idx_account_closure_storage_owner',
    ],
    triggers: [
      'account_closure_from_clerk',
      'account_closure_request_no_update',
      'account_closure_request_no_delete',
      'clerk_deleted_event_no_update',
      'clerk_deleted_event_no_delete',
      'account_closure_guard_1',
      'account_closure_guard_2',
      'account_closure_guard_3',
      'account_closure_guard_4',
      'account_closure_guard_5',
      'account_closure_guard_6',
      'account_closure_guard_7',
      'account_closure_guard_8',
      'account_closure_guard_9',
      'account_closure_guard_10',
      'account_closure_guard_11',
      'account_closure_guard_12',
      'account_closure_guard_13',
      'account_closure_guard_14',
      'account_closure_guard_share_attempt',
      'account_closure_capture_private',
      'account_closure_capture_public_attempt',
    ],
  },
  privateProjects: {
    tables: {
      private_projects: 'user_id, id, revision, snapshot_id, title, byte_size, created_at, updated_at, deleted_at',
      private_project_objects: 'id, user_id, project_id, base_revision, title, byte_size, digest, asset_index, state, created_at, retain_history, restored_from_revision, garbage_since',
      private_project_gc_state: 'id, last_key',
      private_storage_budget: 'id, started_day, tracked_bytes, uncertain_bytes, baseline_verified_at, inventory_revision, inventory_cursor, inventory_started_at, inventory_bytes, inventory_objects, inventory_unmatched, inventory_completed_at, inventory_completed_bytes, inventory_completed_objects, inventory_completed_unmatched, inventory_previous_bytes',
      private_budget_days: 'day, write_attempts, write_bytes',
      private_storage_uncertain: 'id, byte_size, created_at',
      private_ops_daily: 'day, snapshot_at, current_bytes, history_bytes, pending_bytes, garbage_bytes, tracked_bytes, uncertain_bytes, pending_count, garbage_count, uncertain_count, stale_pending, stale_garbage, stale_uncertain, ledger_mismatch',
      private_budget_alerts: 'day, reason_mask, sent_at, lease_until, lease_token',
      private_alert_dispatch: 'id, utc_hour',
      private_storage_debt_releases: 'debt_id, byte_size, debt_created_at, evidence_ref, released_at',
    },
    indexes: [
      'idx_private_projects_owner_live',
      'idx_private_project_pending_owner',
      'idx_private_project_current',
      'idx_private_project_objects_owner_state',
      'idx_private_project_objects_cleanup',
      'idx_private_project_saved_revision',
      'idx_private_budget_alerts_unsent',
    ],
    triggers: [
      'private_budget_uncertain_insert',
      'private_budget_uncertain_delete',
      'private_budget_track_insert',
      'private_budget_admit',
      'private_budget_track_size',
      'private_budget_uncertain_retirement',
      'private_budget_track_delete',
      'private_ops_garbage_insert',
      'private_ops_garbage_retire',
      'private_alert_dispatch_claim',
      'private_ops_invalidate_bad_ledger',
      'private_debt_release_guard',
      'private_debt_release_apply',
      'private_debt_release_no_update',
      'private_debt_release_no_delete',
    ],
  },
  sharing: {
    tables: {
      shared_artworks: 'id, title, author, image_key, image_type, card_key, delete_token_hash, content_fingerprint, created_at, published_at, revoked_at, assets_deleted_at, expiry_policy, expires_at, gallery_status, gallery_requested_at, gallery_listed_at, gallery_reviewed_at, owner_user_id, gallery_review_generation, gallery_moderation_hold, thumbnail_ready, storage_bytes, share_policy_version, byte_checked_at',
      rate_limits: 'key, bucket_start, count, expires_at',
      shared_artwork_upload_attempts: 'attempt_id, share_id, image_key, card_key, created_at, reserved_bytes, released_at, anonymous_upload',
      share_reports: 'share_id, reporter_hash, reason, created_at, review_generation',
      gallery_notifications: 'share_id, created_at, sent_at, lease_until, lease_token',
      share_budget_days: 'day, upload_attempts, anonymous_attempts, upload_bytes, anonymous_bytes, unknown_uploads, unknown_anonymous_uploads, published_count, measured_storage_snapshot, snapshot_at, alert_sent_at, alert_lease_until, alert_lease_token, outcome_samples, outcome_server_errors, outcome_quota_rejections, outcome_rate_limits, audit_stale_cleanup, audit_ledger_mismatch',
      share_storage_budget: 'id, started_day, published_bytes, published_unknown, attempt_bytes, attempt_unknown, inventory_revision, inventory_cursor, inventory_started_at, inventory_bytes, inventory_objects, inventory_completed_at, inventory_completed_bytes, inventory_completed_objects, inventory_previous_at, inventory_previous_bytes',
      share_weekly_reports: 'week_start, sent_at, lease_until, lease_token',
    },
    indexes: [
      'idx_rate_limits_expires_at',
      'idx_shared_artwork_attempts_created',
      'idx_shared_artwork_attempts_share',
      'idx_shared_artworks_unknown_bytes',
      'idx_shared_artworks_created',
      'idx_shared_artworks_cleanup_pending',
      'idx_shared_artworks_expiration',
      'idx_shared_artworks_gallery_listed',
      'idx_shared_artworks_gallery_pending',
      'idx_shared_artworks_owner',
      'idx_gallery_notifications_unsent',
    ],
    triggers: [
      'gallery_legacy_pending',
      'share_budget_daily_admit',
      'share_budget_daily_publish',
      'share_budget_published_insert',
      'share_budget_published_update',
      'share_budget_published_delete',
      'share_budget_attempt_insert',
      'share_budget_attempt_update',
      'share_budget_attempt_delete',
    ],
  },
  billing: {
    tables: {
      credit_accounts: 'user_id, balance, updated_at',
      generation_requests: 'id, user_id, provider, prompt_length, cost_credits, status, error_message, reservation_token, reserved_at, created_at, completed_at',
      billing_events: 'id, stripe_session_id, event_type, status, reason, created_at, updated_at',
      billing_risk_events: 'event_id, event_type, kind, object_id, payment_intent_id, charge_id, amount_minor, currency, observed_status, livemode, event_created, fingerprint, order_id, association, received_at',
      billing_risk_notifications: 'event_id, queued_at, sent_at',
      billing_risk_state: 'id, started_at, dispatch_hour, lease_token, lease_until',
      billing_risk_reviews: 'event_id, outcome, reviewer_ref, evidence_ref, reviewed_at',
    },
    indexes: [
      'idx_generation_requests_user_id',
      'idx_generation_requests_reconciliation',
      'idx_billing_events_reconciliation',
      'idx_billing_risk_received',
      'idx_billing_risk_notifications_unsent',
    ],
    triggers: [
      'billing_risk_queue',
      'billing_risk_events_no_update',
      'billing_risk_events_no_delete',
      'billing_risk_review_exists',
      'billing_risk_reviews_no_update',
      'billing_risk_reviews_no_delete',
    ],
  },
} as const;

export type SchemaService = keyof typeof SCHEMA_CONTRACT;
export const SCHEMA_SERVICES = Object.keys(SCHEMA_CONTRACT) as SchemaService[];

export interface SchemaProbe {
  service: SchemaService;
  sql: string;
  expectedRows: number;
  definitions?: Readonly<Record<string, string>>;
}

// These rows are required by the operational readiness readers, even when
// every migration and column exists. Probe by primary key, never scan data.
const REQUIRED_SINGLETON: Partial<Record<SchemaService, string>> = {
  privateProjects: 'private_storage_budget',
  sharing: 'share_storage_budget',
  billing: 'billing_risk_state',
};

export function schemaProbes(service: SchemaService): SchemaProbe[] {
  const group = SCHEMA_CONTRACT[service];
  // LIMIT 0 validates named columns without reading application rows.
  // D1 restricts compound SELECT terms more tightly than desktop SQLite.
  // Use one simple statement per table, executed together in the D1 batch.
  const shape = Object.entries(group.tables).map(([table, columns]) =>
    ({ service, sql: 'SELECT ' + columns + ' FROM ' + table + ' LIMIT 0', expectedRows: 0 }));
  const objects = (type: string, names: readonly string[]) =>
    names.length ? "(type = '" + type + "' AND name IN (" + names.map(name => "'" + name + "'").join(', ') + '))' : '0';
  const definitions = Object.fromEntries([...group.indexes, ...group.triggers]
    .filter(name => Object.hasOwn(SCHEMA_DEFINITION_SHA256, name))
    .map(name => [name, SCHEMA_DEFINITION_SHA256[name]]));
  const probes: SchemaProbe[] = [
    ...shape,
    { service, sql: 'SELECT name, sql FROM sqlite_master WHERE ' + objects('index', group.indexes)
        + ' OR ' + objects('trigger', group.triggers), expectedRows: group.indexes.length + group.triggers.length, definitions },
  ];
  const singleton = REQUIRED_SINGLETON[service];
  if (singleton) probes.push({ service, sql: 'SELECT 1 AS present FROM ' + singleton + ' WHERE id = 1', expectedRows: 1 });
  return probes;
}

// Both the deployment gate and runtime readiness use the same comparison.
// Counting names alone cannot detect a no-op trigger or a non-unique index.
export async function schemaProbeMatches(probe: SchemaProbe, rows: unknown[]): Promise<boolean> {
  if (rows.length !== probe.expectedRows) return false;
  if (!probe.definitions) return true;
  const byName = new Map<string, string>();
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) return false;
    const { name, sql } = row as { name?: unknown; sql?: unknown };
    if (typeof name !== 'string' || typeof sql !== 'string' || byName.has(name)) return false;
    byName.set(name, sql);
  }
  return (await Promise.all(Object.entries(probe.definitions).map(async ([name, fingerprint]) => {
    const sql = byName.get(name);
    return sql !== undefined && await schemaDefinitionFingerprint(sql) === fingerprint;
  }))).every(Boolean);
}

export async function assertServiceSchema(db: D1Database, service: SchemaService): Promise<void> {
  const probes = schemaProbes(service);
  const results = await db.batch(probes.map(probe => db.prepare(probe.sql)));
  if (results.length !== probes.length || !(await Promise.all(results.map(async (result, i) =>
    result.success && Array.isArray(result.results) && await schemaProbeMatches(probes[i], result.results)))).every(Boolean)) {
    throw new Error('Required schema objects unavailable.');
  }
}
