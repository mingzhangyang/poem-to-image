# InkPoem Operations Runbook

The root `wrangler.jsonc` is the production configuration. Never point staging commands at it. Create staging from `wrangler.staging.example.jsonc`, store the real file as ignored `wrangler.staging.jsonc`, and replace the placeholder with a separately created staging D1 database ID.

The Clerk issuer and authorized parties are plain `vars` in `wrangler.jsonc`, so every deploy carries them. Change them there, not in the Dashboard: a deploy overwrites a Dashboard value with the same name. `keep_vars: true` keeps any other variable added in the Dashboard (for example CLERK_JWT_AUDIENCE). Keep secrets encrypted with `wrangler secret put` and out of Git. Build-time VITE_* settings are not Worker runtime bindings. See [account incident recovery](account-incident-2026-11-28.md).

## Release order

1. Record the current Worker version and D1 recovery bookmark:

   ```sh
   npx wrangler versions list
   npx wrangler d1 time-travel info poem-to-image --remote --config wrangler.jsonc
   ```

2. Run the migration preflight. Both result sets must be empty; stop and investigate any duplicate before applying migrations:

   ```sh
   npx wrangler d1 execute DB --remote --config wrangler.jsonc --file worker/queries/preflight-migrations.sql
   ```

3. Apply additive migrations before code that depends on them:

   ```sh
   npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc
   ```

4. Run the release gates and deploy:

   ```sh
   npm run verify
   npm run audit:production
   npm run audit:full
   npm run deploy:dry-run
   npm run deploy
   ```

   After deployment, check the four unauthenticated protected GETs (`/api/me`, `/api/me/shares`, `/api/templates`, `/api/billing/balance`) return JSON 401, not 503, and `/api/health/sharing` and `/api/gallery` return 200. Then verify a real signed-in account can list works and templates. A 503 ACCOUNT_CONFIG_UNAVAILABLE indicates missing account runtime configuration; correlate X-Request-ID with `api.account_configuration_missing` in Workers Logs. Do not treat a green build or anonymous publishing as proof of account service readiness.

   A deploy serves only the new build's static assets, and a missing path is answered with `index.html`. Tabs still running the previous bundle recover on the client: a failed lazy chunk reloads the page once, and a missing template thumbnail falls back to the template background.

`audit:production` is a hard gate. `audit:full` fails on high or critical findings (moderate and low findings are reported but do not fail it) and when `npm audit` does not complete; it may acknowledge only the dev-only exceptions in `scripts/audit-full-policy.ts`. The sole exception is `GHSA-fc5q-39xc-vjpf` (`picomatch <=4.0.7`): the newest published release is still inside that range, `npm audit fix --force` cannot install a patched version, and the package is reachable only through Vite and Vitest. Owner: mingzhangyang. Remove the exception by 2026-12-17, or sooner if picomatch publishes a release outside the range. As of 2026-11-19 `npm audit` no longer reports this advisory, so the exception currently matches nothing; it stays until its removal date in case the advisory returns.

For staging, use the same commands with `--config wrangler.staging.jsonc`. Staging must use Clerk and Stripe test keys and its own D1 database.

### Required compatibility release before migration 0014

The public share budget migration (0014, introduced separately in R3-C3)
adds D1 triggers that write accounting rows on share admission, publication
and legacy-byte measurement. The original Worker can mistake a successful
write for a failure because it tests `meta.changes === 1`; an ambiguous
finalization can then delete canonical R2 objects.

Before applying 0014 in any environment:

1. Deploy this compatibility release on the existing schema through 0013
   using the release gates above. It changes neither schema nor share policy.
2. Confirm the deployed version handles anonymous and authenticated
   publication, replay, asset reads and revocation. Record the version as
   the rollback target. Complete the rollout to all traffic; do not leave
   an older Worker accepting new share uploads during migration.
3. Validate the compatibility build against the migrated schema in staging.
   Apply 0014 and later required migrations only after the compatibility
   release is live and verified in production, then deploy R3-C3.
4. Roll back only to this or a later compatible Worker; do not restore the
   pre-fix Worker while the ledger triggers exist. Do not roll back schema
   or delete existing artwork to recover service.

If compatibility cannot be verified, stop the migration. A maintenance
window for new public uploads requires explicit operator approval.

## Billing reconciliation

The scheduled Worker check runs **hourly in production** (`0 * * * *` in `wrangler.jsonc`) and every **15 minutes in the staging example** (`*/15 * * * *` in `wrangler.staging.example.jsonc`). It emits `ops.reconciliation_healthy` or `ops.reconciliation_alert` with counts only; it does not log poems, tokens, webhook bodies, or image data.

Run the detailed read-only report with:

```sh
npx wrangler d1 execute DB --remote --config wrangler.jsonc --file worker/queries/billing-reconciliation.sql
```

Investigate these result classes:

- `pending` with `payment_confirmed_at`: Stripe payment was validated, but credit fulfillment has not completed. First allow normal Stripe/status retries; then replay checkout-status or the verified Stripe event through the application path. Do not edit balances directly.
- `needs_review`: compare the stored order snapshot with the Stripe session in the Stripe dashboard. Resolve the underlying mismatch before changing state.
- invariant failure: stop paid traffic. A completed order must have exactly one succeeded `topup` whose amount equals `credits_granted`.
- stale generation reservation: confirm provider outcome and ledger state before deciding whether a failed debit should be refunded.

Use the Stripe session ID as the support-safe lookup identifier. Do not copy card details, bearer tokens, full webhook payloads, or poem content into logs or tickets.

## Public gallery review

Signed-in creators who explicitly opt in publish permanent shares immediately to the public gallery at `/gallery`. Review happens after publication. Reported/held and rejected shares cannot bypass moderation. Review the queue with the script in the repository root. It runs SQL through `wrangler d1 execute`, so it needs `npm ci` and a `npx wrangler login` for the production Cloudflare account. It targets the production database unless you pass `--local`.

Before deploying migration 0009 and the new Worker, enable Cloudflare Email Service for `inkpoem.com` and verify `contact@orangely.xyz` as a destination address. Wrangler binds `GALLERY_REVIEW_EMAIL` to that fixed recipient; configure `GALLERY_EMAIL_FROM` and `GALLERY_EMAIL_TO` in Wrangler vars (currently `gallery@inkpoem.com` and `contact@orangely.xyz`). Missing or blank addresses leave notifications pending and log `missing_email_configuration`. Apply D1 migrations before deploying the Worker. On a new public listing, check the artwork is immediately visible, then check the inbox and Worker logs for `gallery.notification_sent`. The `gallery.notification_sent` event and `sent_at` mean Email Service accepted the request with a non-empty message ID, not that the recipient received it; confirm final delivery in Email Service Activity. Missing or blank message IDs log `gallery.notification_failed` with reason `missing_message_id` and leave the queue pending. Failed notifications remain in `gallery_notifications` for hourly retries (at-least-once delivery, so a provider-success/D1-failure race can duplicate mail). When the binding is configured, a notification still unsent two hours after it was queued raises `ops.reconciliation_alert` with `staleGalleryNotifications`; each failed attempt also logs `gallery.notification_failed`. Without the binding (as in staging) mail is skipped and no alert is raised. To investigate, run `SELECT share_id, created_at, lease_until FROM gallery_notifications WHERE sent_at IS NULL ORDER BY created_at`, and check that `GALLERY_EMAIL_TO` still matches `destination_address` in `wrangler.jsonc`. Use `listed`, `show`, `reject` or `remove` with the share ID in the email; `pending` is reserved for moderation-held works.

Migration 0009 installs a compatibility trigger for old Worker writes during rollout: eligible, unreported opt-ins are listed and queued atomically, while legacy moderation hides retain a hold. Use the upgraded review script after applying the migration. The new Worker drains queued notifications after deployment; `reject` remains effective for previously notified or held works even if the creator withdraws them first.

```sh
npm run gallery:review                # step through pending submissions one by one
npm run gallery:review -- pending     # list pending submissions
npm run gallery:review -- reports     # list live shares with visitor reports
npm run gallery:review -- listed      # list what the gallery shows now
npm run gallery:review -- show <id>
npm run gallery:review -- approve <id> [<id>...]
npm run gallery:review -- reject <id> [<id>...]
npm run gallery:review -- dismiss <id> [<id>...]
npm run gallery:review -- remove <id> [<id>...]
```

In the step-through review, each submission shows its title, author, owning account and email, times, any reports and the share page URL. Press `o` to open the page in a browser, then `a` to approve, `r` to reject, `s` to skip, `d` to take the share down or `q` to stop.

- **approve** lists a pending, permanent, live share that belongs to an account. If it came back to review after reports, it keeps its original place, and the reports filed so far are resolved. An ID that is not pending, such as one already listed, is left untouched together with any new reports.
- **reject** keeps a pending share out of the gallery, or takes a listed one out. The share link stays up and the creator cannot resubmit it.
- **dismiss** resolves reports judged unfounded without changing the listing.
- **remove** is a takedown for content that must not stay public at all, such as infringing or illegal material. It revokes the share as the creator's removal would: the link returns 404 at once, the title and author are cleared, and the hourly maintenance run deletes the images from R2. It asks for confirmation unless you pass `--yes`.

A listed share that three distinct visitors report goes back to `pending` automatically, so check `reports` and the pending queue regularly. Visitors are counted per IPv4 address or IPv6 /64. Open reports are deleted after 90 days, so act on them within that time. Reports need the `SHARE_REPORT_SECRET` Worker secret (at least 32 characters, e.g. `openssl rand -hex 32`); `/api/health/sharing` returns `SHARE_REPORTS_UNCONFIGURED` while it is missing. Rotating it makes earlier reporters count as new visitors on shares they already reported. Titles and authors are visitor-supplied: the script strips control characters before printing them, but judge the artwork from its page rather than its title.

## Refunds and disputes

Refund and dispute events are not automatically converted into credit reversals. Credits already granted remain until an operator reviews the account and records an explicit, auditable adjustment. Never assume a Stripe refund changed the D1 balance. Product/legal owners still need to approve the customer-facing refund and credit-expiration policy before commercial launch.

## Rollback and recovery

- Worker rollback: identify a known-good version with `npx wrangler versions list`, then run `npx wrangler rollback <version-id> --message "reason"`.
- The migrations in this release are additive. Normally roll back Worker code without reversing schema.
- If database recovery is required, use the bookmark shown by `d1 time-travel info` and follow the confirmation flow from `npx wrangler d1 time-travel restore poem-to-image --remote --config wrangler.jsonc`. Confirm the target time/bookmark and affected database before restoring.
- After any rollback or restore, rerun the reconciliation query and one low-value Stripe test-mode purchase before reopening paid traffic.

## Alert ownership

Configure Cloudflare log alerts for `ops.reconciliation_alert`, sustained `api.request_failed`, and repeated `ai.generation_failed`. The on-call owner should review reconciliation at least daily and immediately during a release window. Alert destinations are account-level operational state and must be configured in Cloudflare before production sign-off.
