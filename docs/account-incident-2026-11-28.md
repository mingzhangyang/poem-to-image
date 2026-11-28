# Production account incident — 2026-11-28

Reported around 17:00 UTC: account linking, gallery submission, account listing and template refresh fail; anonymous publishing works. Root cause remains unverified without production logs or an authenticated request.

In Cloudflare Workers Logs for poem-to-image, filter api.request_completed and api.request_failed around 16:50–17:20 UTC for GET /api/me/shares, POST /api/me/shares/claim, PUT /api/me/shares/:id/gallery, GET /api/templates and GET /api/me. Compare status and requestId. 401: verify Clerk production issuer, audience, authorized parties and secret/JWKS match; 503: inspect required bindings; 500: inspect D1 errors and migration status. Do not print secrets or JWTs. Run read-only migration listing (npx wrangler d1 migrations list poem-to-image --remote) and verify schema before applying any pending migration with backup and operator approval. Do not manually assign owner_user_id from a public share ID.

After recovery, in the originating browser sign in, open My shares, add local works to account and then explicitly request gallery listing for the permanent work. Confirm pending status; do not republish or clear local storage. The owner claim is guarded by the private removal key and cannot transfer another account's share.

## Follow-up: reproduced HTTP 503

A second logged-in retest reported HTTP_503 for My works, failed local-share claim, persistent cloud-template refresh failures, and failed gallery submission despite a working new public share. PR #52 restores the local recovery entry point, not the account service itself.

### Leading cause (production confirmation pending)

The account routes and template handlers return 503 before JWT verification if the Worker lacks DB, CLERK_SECRET_KEY, CLERK_JWT_ISSUER or a non-empty CLERK_ALLOWED_AUTHORIZED_PARTIES. Clerk/JWKS validation failures in the current implementation instead return 401; uncaught D1 exceptions return 500. Successful anonymous publication makes a total D1/R2 outage less likely. A gateway-generated 503 is still possible; compare the actual response body and X-Request-ID with Worker logs.

Production Wrangler configuration previously omitted both Clerk runtime vars and keep_vars. Cloudflare documents that dashboard-managed plaintext variables can be removed on deploy unless keep_vars is true (https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth). Encrypted secrets are preserved by default. The repository now retains dashboard-managed variables on deploy; this does NOT restore already deleted values.

### Restore and validate production runtime configuration

1. Cloudflare Dashboard → Workers & Pages → poem-to-image → Settings → Variables and Secrets. Inspect **runtime** bindings on the active production deployment, not Workers Builds variables. Compare with the last working deployment or approved configuration. Verify:
   - CLERK_SECRET_KEY is present as a Secret for the same production Clerk instance as the frontend.
   - CLERK_JWT_ISSUER is the exact HTTPS issuer from that production Clerk instance (not an example or a guessed domain).
   - CLERK_ALLOWED_AUTHORIZED_PARTIES includes https://inkpoem.com and only other explicitly approved origins.
   - CLERK_JWT_AUDIENCE is set only if the production token has an expected custom audience.
   - DB and ARTWORKS target the existing production database and bucket. Do not recreate them.
2. Restore only confirmed missing or wrong settings, then deploy the corrected version. Do not print or copy secrets, bearer tokens, or private share removal keys into logs or issues. Do not rotate unrelated secrets.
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
