# InkPoem Operations Runbook

The root `wrangler.jsonc` is the production configuration. Never point staging commands at it. Create staging from `wrangler.staging.example.jsonc`, store the real file as ignored `wrangler.staging.jsonc`, and replace the placeholder with a separately created staging D1 database ID.

The Clerk issuer, authorized parties and fixed production share policy/monitoring settings are plain `vars` in `wrangler.jsonc`, so every deploy carries them. Change them there, not in the Dashboard: a deploy overwrites a Dashboard value with the same name. `keep_vars: true` keeps any other variable added in the Dashboard (for example CLERK_JWT_AUDIENCE). Keep secrets encrypted with `wrangler secret put` and out of Git. Build-time VITE_* settings are not Worker runtime bindings. See [account incident recovery](account-incident-2026-11-28.md).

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
   npm run deploy:check
   npm run deploy
   ```

   R3-E3-A makes the production `npm run deploy` command fail closed **before**
   uploading a Worker when the remote migration ledger or schema differs from
   this checkout. It repeats the read-only check immediately before deployment.
   A successful Wrangler upload is followed by read-only HTTP verification.
   Without a valid disposable signed-in test account the command reports
   *deployed, not release-verified* and exits nonzero; obtain a fresh token
   and run `npm run deploy:verify` (see the incident and acceptance notes below).
   Never put the test token in Git, command arguments, or build logs.

   After deployment, check the four unauthenticated protected GETs (`/api/me`, `/api/me/shares`, `/api/templates`, `/api/billing/balance`) return JSON 401, not 503, and `/api/health/sharing` and `/api/gallery` return 200. Then verify a real signed-in account can list works and templates. A 503 ACCOUNT_CONFIG_UNAVAILABLE indicates missing account runtime configuration; correlate X-Request-ID with `api.account_configuration_missing` in Workers Logs. Do not treat a green build or anonymous publishing as proof of account service readiness.

   A deploy serves only the new build's static assets, and a missing path is answered with `index.html`. Tabs still running the previous bundle recover on the client: a failed lazy chunk reloads the page once, and a missing template thumbnail falls back to the template background.

`audit:production` is a hard gate. `audit:full` fails on high or critical findings (moderate and low findings are reported but do not fail it) and when `npm audit` does not complete; it may acknowledge only the dev-only exceptions in `scripts/audit-full-policy.ts`. The sole exception is `GHSA-fc5q-39xc-vjpf` (`picomatch <=4.0.7`): the newest published release is still inside that range, `npm audit fix --force` cannot install a patched version, and the package is reachable only through Vite and Vitest. Owner: mingzhangyang. Remove the exception by 2026-12-17, or sooner if picomatch publishes a release outside the range. As of 2026-11-19 `npm audit` no longer reports this advisory, so the exception currently matches nothing; it stays until its removal date in case the advisory returns.

For staging, use explicit `--config wrangler.staging.jsonc` on Wrangler commands (including `npx wrangler deploy --config wrangler.staging.jsonc` after building and verifying staging). The npm production deploy entry point intentionally does not accept config overrides. Staging must use Clerk and Stripe test keys and its own D1 database.

### Required compatibility release before migration 0014

The public share budget migration (0014, introduced separately in R3-C3)
adds D1 triggers that write accounting rows on share admission, publication
and legacy-byte measurement. The original Worker can mistake a successful
write for a failure because it tests `meta.changes === 1`; an ambiguous
finalization can then delete canonical R2 objects.

Before applying 0014 in any environment:

1. Deploy the pre-R3-C3 compatibility release (PR #110) on schema 0013
   using the release gates above. It changes neither schema nor share policy.
2. Confirm the deployed version handles anonymous and authenticated
   publication, replay, asset reads and revocation. Record the version as
   the rollback target. Complete the rollout to all traffic; do not leave
   an older Worker accepting new share uploads during migration.
3. Validate the compatibility build against the migrated schema in staging.
   Apply 0014 and later required migrations only after the compatibility
   release is live and verified in production, then deploy R3-C3.
4. Roll back only to the #110 compatibility release or a later compatible Worker; do not restore the
   pre-fix Worker while the ledger triggers exist. Do not roll back schema
   or delete existing artwork to recover service.

If compatibility cannot be verified, stop the migration. A maintenance
window for new public uploads requires explicit operator approval.

## Billing reconciliation

The scheduled Worker check runs **hourly in production** (`0 * * * *` in `wrangler.jsonc`) and every **15 minutes in the staging example** (`*/15 * * * *` in `wrangler.staging.example.jsonc`). It emits `ops.reconciliation_healthy` or `ops.reconciliation_alert` with counts only; it does not log poems, tokens, webhook bodies, or image data.

Each run first asks Stripe about up to 20 orders that are still `pending` between 15 minutes and 3 days after checkout started, least recently checked first (`worker/orderSweep.ts`). A paid one is granted through the same exactly-once path as the webhook; an unpaid one stays `pending`, which is normal for an abandoned checkout. Two counts in the log can raise the alert:

- `recoveredPaidOrders`: customers had paid but neither the webhook nor the return page settled the order. They now have their purchase (`billing.paid_order_recovered` names each Stripe session), but check in the Stripe Dashboard that the live webhook endpoint exists, subscribes to `checkout.session.completed`, and is not failing. A single recovery can also be a payment made moments before the run.
- `failedOrderChecks`: Stripe could not be read or the order could not be settled (`billing.order_check_failed`), so a customer may have paid without receiving the purchase. The order is retried every run until it is 3 days old; after that, look it up in Stripe by its session ID. Repeated failures usually mean a wrong or revoked `STRIPE_SECRET_KEY`. `null` in either count means the sweep itself failed (`billing.order_sweep_failed`).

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

Refund and dispute events are observed and queued for human review by E1-C (see below). They never automatically change order status, credits, Creator entitlements or stored content. The review disposition is not a financial adjustment. Product/legal owners still need to approve refund, dispute, credit and retention policy before any financial or entitlement adjustment is implemented.

## Rollback and recovery

- Worker rollback: identify a known-good version with `npx wrangler versions list`, then run `npx wrangler rollback <version-id> --message "reason"`.
- The migrations in this release are additive. Normally roll back Worker code without reversing schema.
- If database recovery is required, use the bookmark shown by `d1 time-travel info` and follow the confirmation flow from `npx wrangler d1 time-travel restore poem-to-image --remote --config wrangler.jsonc`. Confirm the target time/bookmark and affected database before restoring.
- After any rollback or restore, rerun the reconciliation query and one low-value Stripe test-mode purchase before reopening paid traffic.

## Alert ownership

Configure Cloudflare log alerts for `ops.reconciliation_alert`, sustained `api.request_failed`, and repeated `ai.generation_failed`. The on-call owner should review reconciliation at least daily and immediately during a release window. Alert destinations are account-level operational state and must be configured in Cloudflare before production sign-off.


## R3-C3: public share capacity and abuse controls

Migrations 0014–0016 are additive. Before installing 0014, deploy and verify the
pre-R3-C3 compatibility release (PR #110), as specified in the [required
compatibility release](#required-compatibility-release-before-migration-0014)
section above. It uses SQL `RETURNING` rows rather than `meta.changes === 1`
for share admission, finalization and byte measurement.
D1 change counts can include writes from the new ledger triggers; an unpatched
older Worker can reject successful writes and leave reservations behind. If a
compatibility build is unavailable, use an explicitly approved maintenance
window blocking new POST /api/shares at the edge until the new Worker is ready.
Keep existing link reads and revocations available. Apply the migrations in
order after 0013 (authorized operator only), then
deploy the Worker. The migration scans D1 metadata once to initialize the
physical reservation ledger; it never reads, rewrites or deletes R2 content.
Existing URLs, removal keys, expiry and private project data are unchanged.
Production Git-owned settings and Dashboard-managed caps are listed below.
All numbers are **decimal bytes or counts**, not commercial promises or
Cloudflare billing amounts.

| Worker runtime variable | Default if unset | Production config / ownership | Purpose |
| --- | --- | --- | --- |
| SHARE_PUBLISH_PAUSED | false | Dashboard (dynamic) | Refuse new upload attempts; existing matching published replays, reads and revokes continue |
| SHARE_DAILY_SHARE_LIMIT | unset | Dashboard (dynamic) | Site-wide UTC daily admitted upload attempts (upper bound on new shares) |
| SHARE_DAILY_UPLOAD_BYTES | unset | Dashboard (dynamic) | Site-wide daily reserved upload bytes |
| SHARE_ANONYMOUS_DAILY_LIMIT | unset | Dashboard (dynamic) | Anonymous subset of daily admitted attempts |
| SHARE_ANONYMOUS_DAILY_BYTES | unset | Dashboard (dynamic) | Anonymous subset of daily reserved bytes |
| SHARE_TOTAL_STORAGE_BYTES | unset | Dashboard (dynamic) | Conservative physical reservation ceiling |
| SHARE_NETWORK_HOURLY_LIMIT | 5 | `5` (Git) | Actual upload attempts per IPv4 or IPv6 /64, including signed-in requests |
| SHARE_NETWORK_DAILY_LIMIT | 20 | `20` (Git) | Same network, UTC day |
| SHARE_BUDGET_ALERT_PERCENT | 80 | `80` (Git) | Alert at or above configured capacity percentage |
| SHARE_CLEANUP_ALERT_HOURS | 24 | `24` (Git) | Alert on older cleanup/attempt records |
| SHARE_BUDGET_ALERT_EMAIL | false | `true` (Git) | Send capacity alerts via existing fixed gallery email binding |
| SHARE_WEEKLY_SUMMARY_EMAIL | enabled when mail binding exists | `true` (Git) | Send weekly aggregate summary to the same recipient; set false to disable |
| SHARE_INVENTORY_ENABLED | false | `true` (Git) | Optional read-only bounded R2 inventory sweep |

The production config also sets SHARE_QUOTAS_ENABLED=true. Weekly reports,
budget alerts and weekly bounded R2 inventory are explicitly enabled on the
next authorized deployment; actual email delivery, R2 access and cron health
still require production acceptance. The alert thresholds and network limits
are unchanged from their code defaults. Staging/tests may override them.
To disable a Git-owned feature persistently, edit the config and redeploy;
a Dashboard override of the same name may be overwritten on a later deploy.
The five global/anonymous caps remain unset in Git (not necessarily unset
in the Dashboard), and emergency pause stays operator-controlled. Do not
interpret this monitoring configuration as an actual global spending cap.

Only exact true/false flags and non-negative safe decimal integer limits
are accepted (network and health thresholds must be positive). A cap of
zero blocks new admissions in that category. Missing optional caps are
unlimited; malformed configuration fails closed for new publication and is
reported by readiness, without touching existing shares. Keep the
SHARE_REPORT_SECRET configured (at least 32 characters); the publish and
unknown-cancel buckets now use domain-separated HMAC instead of reversible
plain IP hashes. Existing known-share revocation does not require this key.

Choose values after measuring real volume and storage, not based on an
unverified price estimate. An example **staging-only exercise**, not a
production recommendation, is a site limit of 20 attempts/50,000,000 bytes
per UTC day, anonymous 5 attempts/10,000,000 bytes, and 100,000,000 bytes
physical ceiling. Set the staged values in a separate staging config and
verify 429/503 behavior. Because pre-migration failed uploads cannot be
reconstructed, configured daily budgets fail closed on the migration UTC
day (429 SHARE_BUDGET_WARMING_UP); they are fully usable from the next UTC
day. Allow old Worker traffic to finish before relying on enforcement:
old code writes are accounted for by triggers but cannot enforce new
limits. Independent SHARE_QUOTAS_ENABLED is the C1/C2 policy switch.
Production Wrangler config declares it true; deploy after the R3-D gates
and verify /api/shares/entitlements returns enforced=true. Keep dynamic
site caps and emergency pause outside the config (keep_vars=true). To
roll back account policy, set the version-controlled switch to false and
deploy a schema-compatible Worker, not the pre-#110 release.

The admission statement checks the account and site caps before R2 PUT.
D1 triggers atomically charge reservations on insertion, without a table
scan per publication. A real retry/failed upload consumes daily attempt
and byte budget; deletion never refunds historical daily traffic. A matching
published replay uses no new reservation. Counts refer to UTC admission
day; an already-admitted upload may commit across midnight. Actual successful
new publications are also counted on their commit day.

Physical accounting deliberately includes all undeleted canonical snapshots
(including expired/revoked cleanup debt) and all tracked attempts, including
released and stale records. A canonical attempt can transiently be counted
twice until its durable attempt record is removed; this may block admission
early but cannot grant extra capacity. Unknown physical bytes fail closed
if a total ceiling is configured; run the legacy HEAD backfill and cleanup
before enabling it. Never assume missing sizes are zero or delete a legacy
link to clear a metric. Failed R2 deletion does not free the physical
reservation. An admitted upload is allowed to finish; pause is not an
in-flight kill switch. Account usage, Gallery and private projects are not
modified by these site caps.

Hourly cron retains expiry/cleanup, payment reconciliation, notification
retry, legacy size measurement, and a lightweight indexed two-row budget
threshold check. The expensive complete share/Creator/cleanup scan and
independent ledger audit run only once per UTC day, on the first successful
invocation at or after 09:00 UTC. The daily snapshot suppresses further full
scans that day; a failed scan or snapshot write retries next hour without
blocking threshold alerts or inventory. Duplicate overlapping invocations
may repeat the read-only scan, but email delivery is leased.
The daily share.budget_health event includes current anonymous/free/Creator
live counts; temporary/permanent counts; known live and undeleted canonical
bytes; reservation, cleanup and unknown counts/bytes; stale cleanup and
attempts; daily attempted and successful counts; bytes and percent for each
configured cap; measured canonical change since the last previous-day
snapshot; independent D1 ledger consistency check. Threshold alerts can
still be raised hourly; detailed cleanup/ledger audits are daily. The audit
reasons are saved with the snapshot and retried hourly if alert email is
pending, without another full scan. The share.publish_outcome
event contains only status, safe error code and anonymous flag. Compute
publish failures (5xx / all POSTs), site/account quota rejection rates
(code / all POSTs), and new publication/replay rates (201/200) from these
events; do not treat rejected invalid requests as successful uploads.
Authentication failures rejected before the publish handler remain in the
existing api.request_completed log. Query logs over a consistent sample;
avoid interpreting sampled counts as exact. Aggregate daily rows are retained
for 90 days. No per-user content, keys, raw IP or tokens are included.
Alert on share.budget_alert, share.budget_health_failed and inventory
failures, in addition to existing billing alerts. Optional email uses the
same configured sender/recipient, one accepted alert/day with a retry lease;
logs remain the source of detail.

### Weekly operations summary

The first successful daily report on Monday at or after 09:00 UTC sends an
English email to the existing fixed Gallery recipient (currently
contact@orangely.xyz). No new mail binding, secret or external service.
It covers the previous completed Monday–Sunday UTC week, with a separately
labeled current health/storage snapshot. The message contains exact durable
admission and successful publication counts, known bytes, historical peak
daily usage compared with current limits, live free/Creator/anonymous mix,
private project creations and active/retained/pending/cleanup storage, known
public storage trend, optional last R2 inventory, and outstanding cleanup
and ledger risk. Partial migration-week coverage and unknown bytes are
explicitly disclosed. It never reports an estimated provider invoice.
For failure and quota-rejection trends, sample 10% of POST outcomes reaching
the publish handler into aggregate day counters (only while weekly email is
enabled and its binding exists). The sample may miss traffic or failed
counter writes, excludes auth/edge rejection, can overlap error categories,
and displays counts rather than a rate with fewer than 20 samples.
This is a deliberate small additional D1 write cost, not a full request
census; detailed logs remain the source for investigations. No per-request
records, user IDs, IPs, titles or credentials are stored for the report.
The migration creates share_weekly_reports, keyed by completed week start.
A durable 15-minute lease coordinates retries; if a send fails, the next
daily report retries the latest completed week, not an unlimited backlog.
A non-empty message ID is required before marking it sent. Provider
acceptance is not final delivery; a provider-success/D1-failure race can
duplicate mail. share.weekly_summary_sent / failed are safe diagnostic
events. The report does not depend on the optional budget alert email flag.
Set SHARE_WEEKLY_SUMMARY_EMAIL=false in the production config and redeploy
(to stop weekly delivery and sampling persistently).
If the previous week predates accounting entirely, no report is sent.
Aggregate reporting rows are pruned after 90 days.

Optional R2 inventory starts a new sweep no more often than every seven
days, LISTing at most 1,000 keys under shares/ per hourly cron until that
sweep completes. A durable cursor and revision CAS prevent overlapping cron
runs from counting a page twice. A completed sweep logs observed
bytes/object count, sweep start and change since the previous completed
sweep. Large buckets take multiple hours; this is not a point-in-time snapshot, not a billing
measurement, and is never used to delete or admit objects. No R2 GET of
image contents. For real billing, inspect Cloudflare R2 storage metrics
and Class A/B operations, Workers requests/CPU, D1 rows read/written and
storage, log ingestion/sampling, and Clerk monthly retained users (MRU)
in the respective provider dashboards. R2 tracked reservations cannot
account for manually uploaded or untracked objects; use inventory/provider
metrics to detect that discrepancy. Budget caps constrain application
admissions, not a hard cap on provider bills, reads, WAF traffic or auth.

Cloudflare edge WAF/rate rules on POST /api/shares should remain the first
line for malformed or unauthenticated flood traffic (do not restrict
GET /s/*, DELETE of existing links or private APIs). Review actual ingress,
D1 write amplification, and Clerk abuse before changing sampling or
introducing Turnstile. No additional service, dashboard, WAF changes or
Turnstile is automatically enabled here. Unknown-ID cancellation tombstones
still use bounded per-network limits; highly distributed attacks can still
consume D1 rows and require edge protection. Do not bulk-prune tombstones
without a separately approved retention protocol.

Rollback: prefer SHARE_PUBLISH_PAUSED=true if write admission is unsafe.
Unset or adjust individual caps only after reviewing telemetry. Roll back only
to a Worker with the `RETURNING` compatibility fix, not the original pre-0014
build. That compatible rollback disables the new gates even though triggers
continue bookkeeping. Do not roll back schema or delete public objects.
If share_storage_budget is missing or the independent audit reports a
mismatch, pause new shares, investigate and reconcile metadata in a reviewed
maintenance window; do not overwrite live counters concurrently.

## R3-D release acceptance

Follow [R3-D release acceptance](r3-release-acceptance.md) for the compatibility-first order, explicit staging/production checks, read-only HTTP probe and aggregate D1 audit. A green CI or successful public readiness response does not prove that private R2 is inaccessible publicly, caps are configured, or mail is delivered. No new deployment automation or remote mutation is introduced.

## R3-E1-A: private cloud admission budgets

Migration 0017 is additive: it adds three tables and triggers to the existing
immutable snapshot metadata. It does not rebuild the private object table,
change the old writer's INSERT columns, touch R2, or change account quotas.
It initializes tracked bytes from **all** object states and daily admitted
attempts from installation onward. A failed admission consumes nothing; a
successful reservation consumes the full bytes and count even if the PUT or
commit fails. Deletion does not refund daily traffic. Normal cleanup removes
tracked physical bytes only after the existing R2 delete succeeds. Expired
or abandoned pending writes and pre-migration garbage also reserve separate
uncertain debt (conservatively double-counted while the garbage row exists)
because a late PUT can arrive after a deletion. No automatic debt release or
automatic eviction of existing user works is introduced.

Dynamic Dashboard vars (none set in Git; keep_vars=true):

| Variable | Meaning |
| --- | --- |
| PRIVATE_PROJECT_WRITES_PAUSED | Exact true pauses new private reservations; false/unset permits them |
| PRIVATE_PROJECT_DAILY_WRITE_LIMIT | Maximum admitted snapshot attempts across all accounts per UTC day |
| PRIVATE_PROJECT_DAILY_WRITE_BYTES | Maximum admitted snapshot bytes per UTC day |
| PRIVATE_PROJECT_TOTAL_STORAGE_BYTES | Conservative physical ceiling, requires verified initial R2 baseline |

All caps are optional nonnegative safe decimal integers, and zero blocks
new admission. An invalid setting fails closed on new saves; exact
successful replays, reads, downloads, deletion and local drafts are not
gated. All save/copy/overwrite/restore paths share the existing atomic
reserve statement. Daily caps fail closed on migration day; set them only
after a complete UTC day. 429 includes Retry-After; 503 is recoverable.
Already admitted writes may finish: Dashboard rollout is not an in-flight
kill switch. Keep these controls independent of the five public caps
(SHARE_DAILY_SHARE_LIMIT, SHARE_DAILY_UPLOAD_BYTES,
SHARE_ANONYMOUS_DAILY_LIMIT, SHARE_ANONYMOUS_DAILY_BYTES,
SHARE_TOTAL_STORAGE_BYTES). All five remain absent from Wrangler Git
configuration; Dashboard settings must be checked by the owner. No
production limits are proposed or configured by this PR.

**Deployment order:** Review staging and CI; back up D1; verify the existing
R3-D/0014 compatibility gates. Before applying additive 0017, block new private
PUT and history restore requests at ingress and drain old writers/in-flight
PUTs. Although their INSERT columns are unchanged, the new triggers increase
D1's change count: pre-E1 workers using `meta.changes === 1` can incorrectly
report a conflict after admitting a reservation. They also bypass site caps.
Keep the ingress write gate in place while applying 0017 and deploying the
budget-aware Worker, with caps unset. Verify that only the new Worker receives
writes and that reservations use `RETURNING id` before reopening writes.
Preserve reads and deletion. If rollback is needed, leave 0017 and the R2
bucket intact; keep or reestablish the ingress write gate and drain in-flight
writes before reverting to a pre-E1 Worker, or roll forward. Do not reopen
private writes on that Worker while 0017 triggers are active. Never roll back
to pre-history writers or reverse migrations to fix capacity.

**Physical readiness:** tracked bytes are not a proof of actual R2 capacity.
The hourly job advances at most one 1,000-object LIST page of the entire
dedicated bucket, comparing each observed key/size against tracked and
uncertain metadata via indexed ID lookups. A revision CAS prevents counting
overlapping cron pages twice. Clean sweeps retain the weekly cadence. A
completed sweep with unmatched objects can start a recovery sweep after a
six-hour backoff, with the same one-page-per-invocation limit. Totals are
observations over time, not invoices or an atomic snapshot. Unexpected
objects/sizes are counted as unmatched (including a possible concurrent
cleanup); no object is deleted by inventory. The cap fails closed if
baseline_verified_at is NULL, the latest complete sweep is missing or older
than 14 days, or either completed or in-progress inventory has unmatched
objects. It does not subtract the latest observed R2 total from the ledger.

Before enabling the physical ceiling, the authorized operator must block
new private writes, drain old writers and ambiguous in-flight PUTs, inspect
actual R2 keys/size against the D1 ledger, complete a clean sweep, and run
the independent read-only sums below (in staging first):

    SELECT tracked_bytes, uncertain_bytes, baseline_verified_at, inventory_completed_at,
      inventory_completed_bytes, inventory_completed_unmatched, inventory_unmatched
    FROM private_storage_budget WHERE id = 1;
    SELECT COALESCE(SUM(byte_size), 0) FROM private_project_objects;
    SELECT COALESCE(SUM(byte_size), 0) FROM private_storage_uncertain;

Both independent sums must agree with the corresponding counters.
Review unknown and late-put risk; the clean sweep alone is insufficient.
Only with explicit owner authorization and recorded evidence of a verified
quiesced baseline may an operator set baseline_verified_at to
CURRENT_TIMESTAMP in the singleton row. This is a manual gate, not
automatically set by cron. An unmatched or stale sweep blocks further
configured-cap writes until investigated and a clean sweep completes.
Uncertain debt is deliberately retained even after normal garbage cleanup;
do not manually remove it based solely on a LIST observation. Use the guarded E1-B procedure below for any approved debt release. The hourly `private.budget_health` and `private.budget_alert` events
contain only aggregate counts, bytes, readiness and percent (80% threshold),
not keys, users or contents. Missing inventory is null, never zero.
No production migration, deployment, write, or mail delivery is authorized.

## R3-E1-B: operating metrics, private alerts and debt review

Apply additive migration 0018 after 0017 and before deploying E1-B. It adds
daily snapshots, a leased aggregate alert outbox, and an immutable debt release
audit, and garbage-entry timestamps. It does not change 0017 reservation/
commit triggers, but its retirement trigger adds a D1 write to history deletion.
Before applying 0018, prepare, test and fully roll out a 0017-aware Worker
with the E1-B `deleteProjectVersion` RETURNING-based fix backported; keep
that verified version as the minimum rollback target. The unpatched E1-A
Worker can retire history but incorrectly report a conflict after 0018.
Do not revert migrations; after rolling back E1-B, private report/alert
delivery pauses until roll-forward. Never release debt while writers are
unquiesced. No production operations are authorized here.

- The existing hourly cron keeps bounded R2 inventory and indexed day/ledger
  checks. After 09:00 UTC, one daily D1 aggregate records current/history,
  pending/garbage/uncertain counts and bytes, stale pending (1h), cleanup queue
  age (24h from retirement; pre-existing garbage starts a 24h grace period
  at migration) and debt (24h),
  and independent sums against both counters. Drift invalidates the physical
  baseline in the same transaction. Re-attestation requires investigation,
  not merely a later good scan. Failed daily audits retry next hour.
- Private capacity, unknown/stale inventory, uncertain debt, stale cleanup,
  audit/config failures and ledger drift produce aggregate alerts using the
  existing fixed Email Service binding and sender/recipient. Threshold 80%.
  `PRIVATE_PROJECT_BUDGET_ALERT_EMAIL=false` disables private alert email
  independently (default enabled when the binding exists). One accepted
  message per UTC day; later reasons remain in logs. Unsent alerts survive
  midnight and retry the oldest unsent day first, at most one dispatch attempt
  per UTC hour across invocations. The durable shared hour slot and per-day
  lease are claimed atomically; a successful acceptance is acknowledged by
  lease token even if new reasons arrived during delivery. Provider acceptance plus
  lost D1 acknowledgment can duplicate delivery. Check Email Service Activity
  for actual receipt, not just sent_at. No raw R2 keys, email addresses,
  user IDs, content, Stripe identifiers or error strings appear in the body.
- Existing weekly summary/recipient/lease and last-completed UTC week are
  retained. It adds new D1 account rows (not Clerk registrations/MRU),
  current derived Creator accounts and latest eligible expiry in the week
  (excludes subsequently renewed accounts), distinct over-quota accounts
  across private project count/retained bytes, active published share
  count/known bytes and templates (unknown share sizes separately; no
  pending reservations or grandfathered version-count penalty). Completed
  orders must still be completed and have a same-account matching succeeded
  topup; report gross USD only, non-USD count separately, not net income.
  AI counts are terminal stored requests by completion time, credits are
  matching successful debits, not all provider attempts or invoices.
  Current paid-pending/review/refunded record and ledger mismatch counts
  are application records, not Stripe refund/dispute totals. E1-C adds separate signed event observations.
  Private week traffic includes failed admitted writes, migration coverage
  is explicit, trends need at least two daily snapshots, and physical usage
  is unknown unless ready. Current caps compared with historical peaks are
  not historical cap utilization. Missing aggregates are labeled unavailable
  without preventing the existing public report. No new mail service.
- Daily private aggregate and sent alert rows have 90-day rolling retention;
  unsent alerts and immutable debt release records are not auto-pruned.

### Guarded private capacity debt release (authorized operator only)

There is no automatic timeout, HEAD-only, or sweep-only forgiveness.
A late provider PUT may arrive after deletion; absent a defensible proof
that all relevant writers have drained, retain the debt indefinitely.
Perform in staging with test objects first. For a small batch of individual
keys, use these steps; do not copy keys or private data into reports:

1. Explicit owner approval, block private PUT/restore at ingress, pause new
   writes, drain all old/new Worker versions and ambiguous in-flight PUTs.
   Verify no pending snapshot rows. The Dashboard pause alone is insufficient.
2. In the authorized D1 console for the **same** environment, list at most
   20 debt candidates (restricted operational output):

       SELECT d.id, d.byte_size, d.created_at FROM private_storage_uncertain d
       WHERE NOT EXISTS (SELECT 1 FROM private_project_objects o WHERE o.id = d.id)
         AND NOT EXISTS (SELECT 1 FROM private_projects p WHERE p.snapshot_id = d.id)
       ORDER BY d.created_at, d.id LIMIT 20;

   If there is any current/history/pending/garbage or head reference, stop.
   Recheck each candidate immediately before acting. Confirm the exact
   server-generated snapshots/<id> key in PRIVATE_PROJECTS (never ARTWORKS).
3. Only for an explicitly approved, unreferenced candidate after writers
   are demonstrably drained, obtain confirmed R2 deletion and subsequent
   absence. An absent HEAD alone does not establish deletion or drain.
   Record operator identity, environment, exact key/size, drain and
   deletion evidence in a restricted change record, referenced by an opaque
   ticket slug. If any evidence is unavailable or ambiguous, do not release.
4. Use a single guarded insert (substitute only the exact selected ID,
   integer byte size and created_at, and an opaque approved ticket slug;
   no raw account or payment data):

       INSERT INTO private_storage_debt_releases
         (debt_id, byte_size, debt_created_at, evidence_ref)
       VALUES ('<exact id>', <exact bytes>, '<exact created_at>', '<ticket slug>');

   The trigger rechecks the exact debt and absence of references and any
   pending writer, atomically removes only the debt row, and invalidates the
   baseline and in-progress inventory revision. The audit is immutable;
   a replay fails safely rather than releasing twice. This never modifies
   R2, daily traffic, user projects, payments or entitlements. SQL cannot
   prove ingress pause, provider drain or R2 deletion: operator evidence
   is mandatory. Never bypass the audit by deleting debt directly.
5. While still quiesced, complete a fresh clean R2 sweep, independently
   reconcile both ledger sums, then record authorized baseline attestation
   per E1-A before reopening writes or relying on the physical cap. If a
   late object appears, investigate before any re-attestation. Keep the
   release record; do not reverse/delete the audit. No real deletion or
   release is performed by the deployment or maintenance job.

## R3-E1-C: Stripe refund and dispute review

Migration 0019 adds independent immutable event/review tables, a durable
notification queue and one dispatch slot; no existing financial or private
storage write triggers change. The nonunique payment-intent index deliberately
allows legacy duplicates to be recognized as ambiguous, not silently merged.
Apply 0019 after 0018, deploy the new Worker, verify staging first. The
0018-compatible Worker remains schema compatible, but **old Workers silently
acknowledge these events as ignored**. Do not configure new Stripe event
subscriptions until the E1-C Worker is verified and older instances drained.
If rolling back, preserve 0019 and record the precise coverage gap; route
risk events to a compatible Worker or temporarily fail webhook delivery
rather than silently acknowledge lost events. Reconcile all missing events
from the Stripe Dashboard and resend signed events through the normal
endpoint after roll-forward. Do not synthesize production events or bypass
signature verification. Preserve existing checkout.session.completed.

In the Stripe Dashboard select these **snapshot** events on the existing
/api/billing/webhook/stripe endpoint in the correct test/live environment:

- refund.created, refund.updated, refund.failed (legacy charge.refund.updated
  also recognized; no need to subscribe twice), charge.refunded;
- charge.dispute.created, charge.dispute.updated, charge.dispute.closed,
  charge.dispute.funds_withdrawn, charge.dispute.funds_reinstated.

References: [event types](https://docs.stripe.com/api/events/types),
[refund object](https://docs.stripe.com/api/refunds/object),
[dispute object](https://docs.stripe.com/api/disputes/object).
Confirm the endpoint signing secret and Stripe API key belong to the same
account and mode; this application does not support connected-account
payments. Do not copy keys or signing secrets into evidence.

The existing bounded raw-body HMAC with a 300-second timestamp window
runs before parsing. Each recognized, structurally valid signed event ID
is atomically inserted with its outbox row; an exact normalized replay
cannot change a review or enqueue another alert. Conflicting normalized
payload for the same ID is refused; a persistence failure returns 503 to
request retry. Unknown order, missing intent, duplicate payment-intent
mapping, mode/currency/amount mismatch and unsupported connected-account
context remain unlinked for review, not falsely assigned to a user.
Association requires a unique stored payment intent and matching session
and configured mode, amount bounds, and currency; refunds can be partial.
Early events or historical orders without an intent may require manual
Stripe Checkout/charge/PaymentIntent verification. No automatic backfill
or order reassignment. Each distinct signed event is an immutable
observation, not a current provider status: delivery can be out of order.
No raw webhook bodies, user emails, card details, metadata or dispute
evidence are stored. The audit stores provider reference IDs and minimal
amount/status snapshots in restricted D1 only.

The existing hourly cron drains up to 20 queued observations in one
aggregate email per UTC hour, via the fixed existing Email Service
binding/addresses. Set BILLING_RISK_ALERT_EMAIL=false to opt out (ingestion
continues). Lease and hour-slot CAS coordinate overlapping runs. Missing
message ID, failed send or lost D1 acknowledgement leave records pending;
next eligible hour retries, including across midnight. Provider acceptance
is not proof of delivery; check Email Service Activity. A provider-success/
D1-failure race may duplicate a message. Unsent >2h logs
billing.risk_alert_backlog. No payment IDs, amounts, user identifiers or
payloads appear in new alert or weekly bodies. Weekly risk figures are
received event counts, separate distinct observed refund objects, refunded
charge summaries and disputes; charge and refund counts can overlap and
must not be added. Coverage starts with 0019 but depends on verified event
subscriptions and historical delivery. Never sum event amounts or present
them as refunds, dispute losses, net revenue or Stripe invoices.

### Operator review (no financial action)

Use authorized, explicitly selected staging or production D1 console and
the restricted read-only query worker/queries/payment-risk-review.sql.
The output contains provider IDs, so keep it out of shared logs, email
and public release evidence. Review oldest 50 at a time. Locate the exact
Stripe event and current refund/dispute, Checkout Session, charge and
PaymentIntent in the correct Stripe mode. Compare stored order snapshot,
account ownership, currency and amount; do not trust event metadata as an
account identity. For unlinked/ambiguous/mismatched events, record evidence
of resolution without changing order links. If evidence is incomplete or
a decision is still required, leave the event unreviewed. A new update or
closure event remains separately reviewable even if an earlier event was
reviewed. Record operator reference, evidence/change-ticket slug, observed
provider status, and the approved nonfinancial disposition in a restricted
record. Only an authorized operator may insert:

    INSERT INTO billing_risk_reviews(event_id, outcome, reviewer_ref, evidence_ref)
    VALUES ('<exact evt id>', 'verified_no_action', '<operator slug>', '<restricted ticket slug>');

Allowed outcomes: verified_no_action (observation verified and no automatic
action), unrelated (verified not this app), duplicate_notice (verified
redundant notification, reference earlier evidence in ticket). These
describe **review of an event**, not resolution of a dispute or approval of
refund policy. Guarded primary key and immutable review prevent accidental
reopening on replay. No self-service API or admin dashboard is added.
For correction or additional findings record a new restricted evidence
record and keep the original; retention/correction policy awaits E2.
Never edit orders, Stripe state, balances or Creator entitlements using
this procedure. Do not automatically remove credits, even if a refund or
dispute is verified. If further financial action is needed, escalate to the
owner for separate policy and authorized implementation. Existing payment
fulfillment behavior is unchanged, including events arriving before
fulfillment; E1-C is an observation layer, not an automatic purchase hold.
No production Stripe operation, email or database change is authorized.

## R3-E2-A: privacy notice and proposed service terms

The public /privacy and /terms pages contain complete eight-language
revisions with independent updated and formal-effective dates. Both
revisions are pending owner review; the terms page is public but noindex.
Do not deploy an unapproved replacement of the live privacy notice or
represent the proposed terms as binding. Check whether merging main
triggers production deployment. See [legal release review](legal-release-review.md)
for explicit policy and owner sign-off gates, including refund, credit,
legal identity, retention, provider settings, and E2-B/C deletion/backup.
Support remains contact@inkpoem.com; no new consent mechanism, mail service,
account mutation or billing policy is introduced.

## R3-E2-B1: account-closure admission and identity-deletion intake

**Phase B1 registers and freezes only.** It does not perform account
deletion, revoke existing links, remove objects, alter balances, cancel
Stripe sessions, or delete Clerk identities. B2 must implement and test
authorized cleanup and final verification before claiming closure is complete.
Do not register a real closure merely to test the system: the freeze is
durable and there is deliberately no ordinary unfreeze or self-service API.

### Clerk controls and deployment

Clerk documents a self-service account deletion option in its Dashboard
and a `user.deleted` webhook; identities can also be deleted through the
Dashboard or Backend API. The application uses Clerk's UserButton without
its own coordinated deletion mechanism. Inspect the actual Clerk instance's
user/profile settings and disable self-service account deletion during
this transition; verify the resulting profile UI with a staging account.
Do not assume this is configured correctly merely from source code.
See https://clerk.com/docs/guides/users/managing and
https://clerk.com/docs/guides/development/webhooks/syncing.

Apply additive migration 0020 after 0019 and before the new Worker. BEFORE
admission triggers do not add writes for active accounts; capture triggers
only affect deletion of existing storage records for frozen accounts.
Deploy and drain older Workers before registering closures or configuring
Clerk's webhook. Older Workers do not check the freeze at authentication
and cannot process the new webhook; do not roll back to them while closure
requests exist unless account ingress is independently blocked and Clerk
deliveries are preserved/replayed. Do not drop the migration or audit data.
Test on staging and verify existing billing, private saves, shares, and
cleanup first.

Configure the Clerk webhook endpoint for `user.deleted` only:
`POST /api/account/webhook/clerk`. Set the endpoint-specific
`CLERK_DELETION_WEBHOOK_SECRET` (Svix whsec_ secret, distinct from Stripe
and Clerk API keys) and exact `CLERK_DELETION_INSTANCE_ID` in the appropriate
environment; do not commit credentials or substitute another instance.
Verify a real signed staging delivery before accepting production requests.
The receiver bounds the body, validates the raw-byte Svix HMAC and signed
timestamp within 300 seconds, verifies the configured instance and deletion
object, and atomically persists the event and freeze keyed by Clerk user ID.
Replays do not duplicate a freeze or overwrite operator evidence. A
conflicting message ID returns 409; persistence failures return 503.
An identity deletion can precede account creation or affect a share-only
owner without a D1 users row. Never associate by email. Only a verified
event can register a freeze, not authorize destruction.

### Authorized operator registration

Receive and independently verify the account owner's deletion request,
identity and exact Clerk user ID; obtain explicit authorization, confirm
the environment, communicate the effect of the irreversible freeze, and
confirm backup/export needs **before** registration. A user should open
and export current/historical works, download public images, save local
drafts and secure anonymous removal keys before requesting closure. Use
the existing Account support contact; do not ask for passwords, session
tokens, card details or private removal keys.

Use an authorized D1 console with the exact verified user ID and opaque
operator and evidence ticket slugs:

    INSERT INTO account_closure_requests(user_id, source, operator_ref, evidence_ref)
    VALUES ('<verified Clerk user ID>', 'operator', '<operator slug>', '<restricted ticket slug>');

The request is immutable and uniquely keyed by user ID. Re-read the row on
an ambiguous result or duplicate; never overwrite evidence. The restricted
read-only query `worker/queries/account-closure-review.sql` reports the
oldest 50 registrations with account/resource and payment blocker counts.
Do not copy identifiers or raw evidence into shared logs or emails.
This is not an administrative HTTP endpoint.

### Concurrency and unresolved resources

The authenticated API returns 423 ACCOUNT_CLOSING for a frozen identity,
including still-valid signed sessions. Authentication gating alone is
insufficient: D1 guards reject new users/credit accounts, orders, AI
reservations and debits, private snapshots and canonical commits, templates,
share reservations/finalization/claims and new Gallery submissions even
if a request passed authentication before freeze. Existing work and public
links remain intact in B1; anonymous local creation is independent.
Existing admitted Stripe orders/topups and AI finalization are intentionally
not blocked or reversed; an already issued checkout may still settle.
A provider request already in flight may create a session or finish a PUT
after freeze. Do not mistake admission freeze for ingress drain; reconcile
open sessions, payment reviews and pending generations before completion.
No checkout URL is issued when a frozen order cannot be persisted, but
provider-side sessions require independent reconciliation. Do not modify
real Stripe state as part of this phase.

Ordinary cleanup remains enabled. Private garbage/attempt records removed
after registration preserve owner-specific exact storage references in
account_closure_storage_refs for B2 verification (including ambiguous late
PUTs). These records are not proof of deletion and do not release budget
debt. Existing private uncertain debt without an ownership reference and
untracked public objects that predate registration must be reconciled
separately using bucket inventory; never attribute an orphan to a user
without evidence. B2 must use owner-scoped guarded cleanup, verify R2
deletion and absence after writers are drained, preserve financial
and minimal audit records, scrub personal information, handle Clerk identity
deletion last when possible, and record durable completion. Existing public
copies and third-party caches cannot be recalled. Review actual Clerk
delivery history and reconcile historical missing identities; lack of a
webhook is not proof that an identity exists. B1 has no automatic deletion
deadline, worker-driven purge, or production mutation authorization.


## R3-E3-A: production migration safety and release verification

The 2026-12-02 incident: #117 introduced an unconditional authenticated
account-closure lookup before protected API routes. Production D1 lacked
0020, so logged-in sharing, private Library and other account APIs failed
while local editing still worked. The owner confirmed 0020 had not been
applied. A CI dry-run does not validate the remote database.

- Production deploy must use `npm run deploy` from the intended release
  checkout, not a direct `wrangler deploy`, dashboard upload, or unchecked
  automatic deployment. **Operator action:** verify Cloudflare Workers Builds
  deploy command uses this gate or disable automatic deployments until a
  controlled release path is configured. Repository code cannot block a
  dashboard/API deployment that bypasses it. CI uses dry-run, not remote D1.
- `npm run deploy:check` reads the production migration ledger
  (`d1_migrations`) and explicit schema contract via Wrangler JSON, no writes.
  Pending, unknown/newer, out-of-order, malformed, inaccessible migrations
  or missing required columns/indexes/triggers prevent deployment. The gate
  also checks required budget/risk singleton rows and fingerprints all named
  triggers and explicit unique-index definitions against the checkout.
  Non-unique indexes are checked for presence; this is not a full schema or
  data-integrity audit. Even equivalent SQL rewrites may require an explicit
  reviewed contract update. Missing credentials or network errors are
  failures, not successful checks.
- Apply approved additive migrations separately, following recovery bookmark,
  compatibility release, writer drain, and preflight requirements above
  (including 0014, 0017, 0018 and 0020). Do not apply automatically, alter the
  migration ledger, or reset D1 to satisfy the gate. If the checkout is older
  than production, use a specifically verified compatible rollback version
  and the runbook; do not force the normal deployment gate.
- `GET /api/health/services` reports bounded, no-store readiness for account,
  private projects, sharing, and billing, including the closure guards and
  R2 HEAD reachability. `/api/health/sharing` also requires account schema.
  These are read-only schema/config checks, not proof of provider connectivity
  or successful writes. Billing readiness checks Stripe binding presence, not
  a live payment. Configure an uptime check for HTTP 200 on the new endpoint.
- `DATABASE_SCHEMA_UNAVAILABLE` / `ACCOUNT_STATE_UNAVAILABLE` (503) and
  `api.dependency_unavailable` are actionable diagnostics. Correlate
  X-Request-ID, path and code in Workers Logs; no raw SQL errors, tokens or
  user identifiers are printed. Actual frozen accounts still receive 423.
  Monitor 503s separately from 401/423 and normal quota rejections.
- Immediately after upload, the deploy command runs read-only release probes.
  If no token was supplied or it expired, the upload is not automatically
  undone, but the release remains unverified (nonzero exit). Use a **fresh**
  disposable existing account token, privately supplied in the shell
  environment as `INKPOEM_RELEASE_TEST_TOKEN` with
  `INKPOEM_RELEASE_TEST_TIER=free` or `creator`, then run
  `npm run deploy:verify`. Never print the token; unset it afterward.
  This command derives expected quota policy from the committed production
  config and only sends the token to the fixed production HTTPS origin.
  Test both tiers and complete manual staging write/recovery and production
  canary acceptance per the release checklist before declaring success.
  A failed post-deploy probe requires investigation; it does not justify
  automatic rollback across migration/closure/payment compatibility boundaries.

## R3-E2-C: backup and disaster recovery (deferred design)

Owner decision, 2026-12-02: prioritize product refinement while there are no actual users (owner report). The proposed joint D1/R2 backup architecture, retention, recovery and anti-resurrection safeguards, cost assumptions, C1/C2/C3 implementation plan and acceptance criteria are recorded in [R3-E2-C design](r3-e2-c-backup-disaster-recovery-plan.md). No backup resources, jobs, new retention policy, or recovery tooling have been provisioned by this documentation change. Existing Time Travel, deployment preflight, compatibility, rollback and account freeze requirements remain in force; do not use a D1-only restore as proof of full recovery. Revisit before formal commercialization and handling real user data, and before B2 irreversible resource cleanup. The legal/operating retention and refund decisions remain unapproved.
