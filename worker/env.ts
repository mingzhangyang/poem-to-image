export interface SecretBindings {
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  CLERK_SECRET_KEY?: string;
  /** Endpoint-specific Svix signing secret, not the Clerk API key. */
  CLERK_DELETION_WEBHOOK_SECRET?: string;
  /** Exact Clerk instance identifier; set separately in each environment. */
  CLERK_DELETION_INSTANCE_ID?: string;
  CLERK_JWT_ISSUER?: string;
  CLERK_JWT_AUDIENCE?: string;
  CLERK_ALLOWED_AUTHORIZED_PARTIES?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  /** HMAC key for visitor-report identifiers (worker/gallery.ts); at least 32 characters. */
  SHARE_REPORT_SECRET?: string;
}

// Staging, older deployments and tests may omit production settings and bindings.
// Keep runtime validation/fallbacks usable even after Wrangler type generation.
export type WorkerEnv = Omit<Env,
  | 'GALLERY_REVIEW_EMAIL' | 'GALLERY_EMAIL_FROM' | 'GALLERY_EMAIL_TO' | 'PRIVATE_PROJECTS'
  | 'SHARE_QUOTAS_ENABLED' | 'SHARE_WEEKLY_SUMMARY_EMAIL' | 'SHARE_BUDGET_ALERT_EMAIL'
  | 'SHARE_INVENTORY_ENABLED' | 'SHARE_NETWORK_HOURLY_LIMIT' | 'SHARE_NETWORK_DAILY_LIMIT'
  | 'SHARE_BUDGET_ALERT_PERCENT' | 'SHARE_CLEANUP_ALERT_HOURS'
> & SecretBindings & {
  PRIVATE_PROJECTS?: R2Bucket;
  PRIVATE_PROJECT_WRITES_PAUSED?: string;
  PRIVATE_PROJECT_DAILY_WRITE_LIMIT?: string;
  PRIVATE_PROJECT_DAILY_WRITE_BYTES?: string;
  PRIVATE_PROJECT_TOTAL_STORAGE_BYTES?: string;
  /** Defaults to enabled with the existing mail binding; false opts out independently of public alerts. */
  PRIVATE_PROJECT_BUDGET_ALERT_EMAIL?: string;
  /** Independent payment-risk notification opt-out; ingestion is never disabled by this flag. */
  BILLING_RISK_ALERT_EMAIL?: string;
  /** Production config enables this; staging/compatibility tests may override it. */
  SHARE_QUOTAS_ENABLED?: string;
  SHARE_PUBLISH_PAUSED?: string;
  SHARE_DAILY_SHARE_LIMIT?: string;
  SHARE_DAILY_UPLOAD_BYTES?: string;
  SHARE_ANONYMOUS_DAILY_LIMIT?: string;
  SHARE_ANONYMOUS_DAILY_BYTES?: string;
  SHARE_TOTAL_STORAGE_BYTES?: string;
  SHARE_NETWORK_HOURLY_LIMIT?: string;
  SHARE_NETWORK_DAILY_LIMIT?: string;
  SHARE_BUDGET_ALERT_PERCENT?: string;
  SHARE_CLEANUP_ALERT_HOURS?: string;
  SHARE_BUDGET_ALERT_EMAIL?: string;
  /** Weekly summary reuses the configured gallery email recipient. Set false to opt out. */
  SHARE_WEEKLY_SUMMARY_EMAIL?: string;
  SHARE_INVENTORY_ENABLED?: string;
  GALLERY_REVIEW_EMAIL?: SendEmail;
  GALLERY_EMAIL_FROM?: string;
  GALLERY_EMAIL_TO?: string;
};
