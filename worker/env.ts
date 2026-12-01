export interface SecretBindings {
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  CLERK_SECRET_KEY?: string;
  CLERK_JWT_ISSUER?: string;
  CLERK_JWT_AUDIENCE?: string;
  CLERK_ALLOWED_AUTHORIZED_PARTIES?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  /** HMAC key for visitor-report identifiers (worker/gallery.ts); at least 32 characters. */
  SHARE_REPORT_SECRET?: string;
}

// Missing email configuration must not prevent listing or enqueueing.
export type WorkerEnv = Omit<Env, 'GALLERY_REVIEW_EMAIL' | 'GALLERY_EMAIL_FROM' | 'GALLERY_EMAIL_TO' | 'PRIVATE_PROJECTS'> & SecretBindings & {
  PRIVATE_PROJECTS?: R2Bucket;
  /** Enable only after quota-aware clients and migration 0013 are deployed. */
  SHARE_QUOTAS_ENABLED?: string;
  GALLERY_REVIEW_EMAIL?: SendEmail;
  GALLERY_EMAIL_FROM?: string;
  GALLERY_EMAIL_TO?: string;
};
