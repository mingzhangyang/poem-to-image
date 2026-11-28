# Production account incident — 2026-11-28

Reported around 17:00 UTC: account linking, gallery submission, account listing and template refresh fail; anonymous publishing works. The root cause is below under "Root cause (confirmed 2026-11-28)".

In Cloudflare Workers Logs for poem-to-image, filter api.request_completed and api.request_failed around 16:50–17:20 UTC for GET /api/me/shares, POST /api/me/shares/claim, PUT /api/me/shares/:id/gallery, GET /api/templates and GET /api/me. Compare status and requestId. 401: verify Clerk production issuer, audience, authorized parties and secret/JWKS match; 503: inspect required bindings; 500: inspect D1 errors and migration status. Do not print secrets or JWTs. Run read-only migration listing (npx wrangler d1 migrations list poem-to-image --remote) and verify schema before applying any pending migration with backup and operator approval. Do not manually assign owner_user_id from a public share ID.

After recovery, in the originating browser sign in, open My shares, add local works to account and then explicitly request gallery listing for the permanent work. Confirm pending status; do not republish or clear local storage. The owner claim is guarded by the private removal key and cannot transfer another account's share.

## Follow-up: reproduced HTTP 503

A second logged-in retest reported HTTP_503 for My works, failed local-share claim, persistent cloud-template refresh failures, and failed gallery submission despite a working new public share. PR #52 restores the local recovery entry point, not the account service itself.

### Root cause (confirmed 2026-11-28)

The account routes and template handlers return 503 before JWT verification if the Worker lacks DB, CLERK_SECRET_KEY, CLERK_JWT_ISSUER or a non-empty CLERK_ALLOWED_AUTHORIZED_PARTIES. Clerk/JWKS validation failures return 401 instead; uncaught D1 exceptions return 500.

Read-only checks against production confirmed the gate was failing:

- Unauthenticated `GET /api/me`, `/api/me/shares`, `/api/templates` and `/api/billing/balance` on both `inkpoem.com` and `www.inkpoem.com` returned the Worker's own JSON 503 (`Auth not configured.` and similar) with an X-Request-ID, so the response came from the Worker, not a gateway. `/api/health/sharing` and `/api/gallery` returned 200, so DB and ARTWORKS were fine.
- `wrangler secret list` showed CLERK_SECRET_KEY present.
- `wrangler versions view` of every retained version (2026-11-19 to 2026-11-28) showed **no** plain-text variables at all. CLERK_JWT_ISSUER and CLERK_ALLOWED_AUTHORIZED_PARTIES were missing from every one of them, so this was not a regression of one deploy. The gate has required both since March 2026.

### Fix

The two variables are not secrets, so `wrangler.jsonc` now sets them under `vars` and every deploy carries them:

- `CLERK_JWT_ISSUER = https://clerk.inkpoem.com`. This is the Frontend API host encoded in the production publishable key (`VITE_CLERK_PUBLISHABLE_KEY`, `pk_live_…`), and it matches the `issuer` in `https://clerk.inkpoem.com/.well-known/openid-configuration`.
- `CLERK_ALLOWED_AUTHORIZED_PARTIES = https://inkpoem.com,https://www.inkpoem.com`, the two origins the Worker serves.

`keep_vars: true` stays, so a variable added only in the Dashboard (for example CLERK_JWT_AUDIENCE) survives deploys. A Dashboard value with the same name as one in `vars` is overwritten on deploy; change these two in `wrangler.jsonc`. `tests/frontend/share-wrangler-routes.test.ts` fails if they are removed or if a secret is moved into `vars`.

### Validate after deploying

1. Check the runtime bindings of the new version: `npx wrangler versions view <version-id>` must list CLERK_JWT_ISSUER and CLERK_ALLOWED_AUTHORIZED_PARTIES as plain text and CLERK_SECRET_KEY as a secret. DB and ARTWORKS must target the existing production database and bucket. Do not recreate them.
2. Do not print or copy secrets, bearer tokens, or private share removal keys into logs or issues. Do not rotate unrelated secrets.
3. From a browser without a session or terminal without any token, run these read-only probes:
   ```sh
   curl -i https://inkpoem.com/api/me
   curl -i https://inkpoem.com/api/me/shares
   curl -i https://inkpoem.com/api/templates
   curl -i https://inkpoem.com/api/billing/balance
   curl -i https://inkpoem.com/api/health/sharing
   curl -i https://inkpoem.com/api/gallery
   ```
   The four protected GETs must return JSON 401 UNAUTHORIZED, not 503; this proves the pre-auth configuration gate is satisfied, not that a real token or database operation works. ACCOUNT_CONFIG_UNAVAILABLE plus X-Request-ID identifies the new application-side 503. Filter Cloudflare Workers Logs for api.account_configuration_missing and the same requestId; the four presence flags identify the missing binding without revealing values. A gateway HTML 503 or a response with no matching Worker log requires separate route/gateway investigation. Sharing readiness must be 200; its existing schema check covers migrations 0005–0008 and R2. The public gallery GET must be 200 (an empty approved list is valid).
4. If sharing readiness reports a schema error, list remote migrations and inspect the schema read-only first. Apply pending additive migrations only after the standard release preflight and backup; do not overwrite or reset D1.
5. Finally, in the originating signed-in browser, confirm account info, My works, and template listing succeed; claim the existing local share using the private removal key already stored in that browser; confirm it appears in My works; explicitly submit the permanent share to the gallery; verify status pending and the maintainer queue. The public gallery stays empty until approval. No need to republish or clear browser storage.
