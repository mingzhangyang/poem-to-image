# R3-D: release acceptance and operational handoff

Status at baseline (2026-12-01): R1–R3 implementation PRs #101–#109 and
compatibility PR #110 are merged; #109 and #110 PR CI succeeded. Baseline
main: 63fae63cb7c098c9a57fb0b4568450ff2b93d73b. No open PR at review start.
This is **not** evidence of deployment. Production read-only HTTP probes
could not obtain a response in the authoring environment (DNS failure);
no production outage is inferred. Cloudflare deployment versions, migration
history, dashboard variables, R2 access and mail activity were not available.
No production database, objects, configuration, payment or email was changed.

## 1. Compatibility-first release (blocking)

Use the [operations runbook](operations-runbook.md#required-compatibility-release-before-migration-0014)
and a separately configured staging environment with test-mode Clerk/Stripe.
Record deployed versions and D1 recovery bookmark before any approved change.
Do not apply a migration automatically as part of this check.

- [ ] Confirm 0011 private project schema and 0012 version schema were deployed
  using their documented private-write quiescence and rollback requirements.
- [ ] Confirm schema 0013 and the #110 compatibility Worker
  (main merge 5f6f0ae6997207188f0906fe54fe0318e5f41075) were deployed and
  verified on all production traffic **before** 0014. Record the version ID.
  If 0014 is already applied, verify that no incompatible old Worker remains.
  If ordering cannot be established, stop further migration/deployment and
  investigate; an approved new-public-upload maintenance window is the fallback.
- [ ] Test #110 against migrated staging schema and current main against
  0014–0016. After approval, apply missing migrations in order and deploy the
  verified build. Roll back only to a version compatible with the installed
  schema and private history; never roll back to the original pre-0014 code
  or reverse migrations/delete R2 to recover.
- [ ] Verify current main CI (typecheck, lint, unit, Worker, build budget,
  dry-run, audits and browser shards). Dry-run is not a real deploy.

For authorized **read-only** inventory, use the explicit config:

```sh
npx wrangler versions list --config wrangler.jsonc
npx wrangler d1 migrations list DB --remote --config wrangler.jsonc
npx wrangler d1 time-travel info poem-to-image --remote --config wrangler.jsonc
npx wrangler d1 execute DB --remote --config wrangler.jsonc --file worker/queries/r3-release-audit.sql
```

Run the audit only after 0011–0016 are installed. Use staging config and
its own database name for staging. Expect one ledger row and all four ledger
deltas zero. Unknown sizes are not zero; wait for measurement/cleanup and
investigate stale attempts before enabling a physical cap. Weekly records
are expected only after an eligible completed week. Compare daily snapshot
freshness with 09:00 UTC and cron invocation logs. This SQL is read-only and
returns aggregate counts/timestamps, not user metadata.

## 2. Read-only HTTP release probe

```sh
npm run release:check -- https://inkpoem.com on
# For pre-activation or compatibility deployments only:
npm run release:check -- https://inkpoem.com off
# Staging: substitute its actual HTTPS origin.
```

Explicitly supply the origin and expected switch, never default to production.
The probe verifies JSON status/shape/no-store, sharing readiness, policy,
Gallery, packages, raw pricing metadata, protected routes returning 401,
and invalid authorization failing closed. It reports status and fixed
diagnostic text, not response payloads. Network, timeouts and redirects are
inconclusive and exit nonzero. No publishing, account provisioning, object
download, checkout, migration or configuration change is attempted.

For authenticated checks, use a disposable **existing** test account with a
short-lived Clerk token supplied privately via the environment variable
INKPOEM_RELEASE_TEST_TOKEN (not a command-line argument or pasted into a
chat/issue/log). Pass `free` or `creator` as the third argument, run once per
tier, then unset the token. Never send a production token to staging or an
untrusted origin. This checks template entitlement, private listing/usage
and account share listing/usage, including over-limit response shapes.
It does not fetch private images, mutate a project, or prove R2 privacy.
Without a token authenticated checks are explicitly skipped, not passed.

- [ ] Public checks pass on staging and production.
- [ ] Authenticated read-only checks pass for free and Creator test accounts.
- [ ] Record actual deployment ID/date and sanitized results for both origins.

## 3. Storage, safety and configuration (operator evidence)

- [ ] PRIVATE_PROJECTS binding targets a dedicated bucket; disable r2.dev
  and public custom domains, and verify access only through authenticated
  Worker requests. ARTWORKS uses the intended separate bucket.
- [ ] Confirm Clerk issuer/authorized parties and runtime secrets (presence,
  not values), Stripe environment and email binding. No secrets in evidence.
- [ ] Confirm C2 clients, the new Worker and required migrations 0011–0016
  are ready before deploying the production config with
  SHARE_QUOTAS_ENABLED=true. Verify the expected state via the probe.
  The version-controlled setting takes effect on deployment, not merge.
  To revert this policy, deploy a compatible Worker with the config set to
  false; do not rely on an out-of-band Dashboard override surviving a deploy.
- [ ] Confirm site caps in the Dashboard, including total/day/anonymous
  count and byte limits. Repository defaults are unset, not actual caps.
  Choose limits from observed traffic and costs with owner approval; allow
  a complete UTC day after migration and resolve unknown physical entries.
  Validate emergency pause and rollback in staging before activation.
- [ ] Confirm existing edge rules protect publishing/auth endpoints without
  blocking read/revoke/export/private access; avoid Turnstile until justified.
- [ ] Check Workers logs, D1/R2/Clerk provider usage and real invoices
  separately. Do not treat internal counters as actual bill amounts.

## 4. Staging end-to-end acceptance (approved disposable fixtures)

Use two distinct test accounts; do not use live user works or live charges.
Record pass/fail and clean up only the disposable fixtures created for this
test. CI covers isolated cases but does not replace this exercise.

- [ ] Signed-out create/export/direct share remain free; anonymous link
  default/only 7d; old permanent anonymous fixture remains readable/revocable.
- [ ] Free and Creator account share defaults/limits, Gallery eligibility,
  repeat/replay, quota refusal, unchanged existing over-limit links.
- [ ] Concurrent uploads and failed writes do not over-admit; physical debt
  is retained until deletion; site pause leaves existing links readable.
- [ ] Save, open on another device, restore/delete an old version, revision
  conflict, detached historical copy; account B cannot access A's project,
  assets or versions. Inspect private response no-store.
- [ ] Stripe test-mode purchase, webhook replay, expiry and existing balance;
  verify exactly one fulfilled topup and the Creator benefit. Refund/dispute
  automation remains out of scope; approve a documented manual policy before
  paid promotion. Never use real card payments for this test.
- [ ] Desktop/mobile and eight languages: pricing leads with storage/share
  rights; Account/Library present independent usage; feedback is accessible
  while signed out. Test mobile image export.
- [ ] Validate legacy share URL/card/removal capability and Gallery moderation.

## 5. Mail and maintenance

- [ ] Hourly maintenance and cheap threshold checks are running; full
  `share.budget_health` appears daily after 09:00 UTC, without hourly full scans.
- [ ] Production config declares SHARE_BUDGET_ALERT_EMAIL=true; verify a staging alert
  without intentionally exhausting production budget. Confirm actual receipt,
  not only `sent_at` or accepted message ID.
- [ ] Weekly summary uses the existing gallery sender and configured recipient
  contact@orangely.xyz. Production config explicitly enables
  SHARE_WEEKLY_SUMMARY_EMAIL; a config change and redeploy persistently disables it.
  Confirm the next eligible weekly report and Email Service Activity.
- [ ] Verify SHARE_INVENTORY_ENABLED=true and a completed bounded R2 sweep;
  its observed bytes are not a point-in-time snapshot or a provider bill.
  Verify the 5/hour and 20/day network limits and the 80% / 24-hour alert thresholds.
- [ ] Send a harmless manually approved test to contact@inkpoem.com, confirm
  forwarding/receipt and reply path. This is distinct from outgoing ops mail.

## 6. Sign-off and R4 handoff

All checkboxes above require operator evidence. Attach date, environment,
version ID, sanitized status codes/aggregate counts and receipt confirmation
to the release record; no user data or credentials. If any blocking item is
unverified, R3-D remains open even if the release-check script exits zero.
In particular, do not advertise activated capacity enforcement before
verifying the runtime flag and caps. R4 can reuse the completed pricing,
account, localized copy and monitoring work; its remaining focus is
positioning, onboarding, discovery/acquisition, conversion, actual unit
economics and refund/dispute policy. No new pricing tiers or production
operations are authorized by this document.

## R3-E1-A additional release gates

- [ ] Block private PUT/restore at ingress and drain older writers before 0017.
  Confirm the migration and budget-aware Worker with `RETURNING id` reservation
  handling before reopening writes; preserve GET and DELETE. Rehearse rollback
  with the write gate maintained.
- [ ] Verify the three private site caps and independent pause in the Dashboard;
  Git contains no production caps. Verify migration-day daily warm-up.
- [ ] Complete a quiesced R2 baseline verification and independent D1 ledger
  sums per the runbook before enabling the physical limit; missing or
  unmatched inventory is not zero.
- [ ] In staging prove cross-account concurrent admission, copy/overwrite/
  restore, failed PUT traffic, retained debt, exact replay, read/delete and
  local drafts when paused or at a cap. Confirm eight-language errors.
- [ ] Confirm hourly aggregate logs and a completed bounded private R2 sweep.
  Verify E1-B and E1-C gates below.

## R3-E1-B additional release gates

- [ ] Before 0018, verify and fully roll out a 0017-aware rollback Worker
  with the `deleteProjectVersion` RETURNING-based fix backported. Verify
  history deletion on both schemas and rehearse rollback without reversing
  migrations. Apply 0018 only through authorized deployment.
- [ ] Confirm daily private audit after 09 UTC, indexed hourly checks, stale
  debt alert, ledger mismatch invalidation, and no repeat full scan on retry.
- [ ] Confirm existing weekly message includes business/AI/Creator/payment
  and private budget metrics with correct cohort and unknown-data labels;
  review test fixtures against D1, no personal data or provider bill claims.
- [ ] Confirm independent private alert flag, retry across midnight,
  overlapping lease safety, and actual Email Service delivery.
- [ ] Rehearse guarded debt release in staging: stale or referenced metadata
  rejected, exact release audited once, no daily refund, fresh inventory and
  operator re-attestation required. Do not delete production data as a test.

## R3-E1-C additional release gates

- [ ] Verify additive 0019 after 0018, then deploy and drain old Workers
  before enabling the new Stripe snapshot event subscriptions. Check
  account/mode/signing secret compatibility, no secrets in evidence.
- [ ] In staging/test mode prove signed full/partial refund and dispute
  create/update/close, invalid/stale signature, duplicate/out-of-order event,
  wrong or missing intent, ambiguous order, mode mismatch and D1 failure
  retry. Confirm no changes to credits, paid order status, Creator expiry
  or works; normal checkout still fulfills exactly once.
- [ ] Verify durable queue and retry with the existing email binding,
  bounded hourly delivery and privacy-safe weekly metrics. Confirm actual
  delivery rather than only accepted message ID. Review historical coverage.
- [ ] Rehearse restricted read-only review and immutable disposition with
  test data. Refund/dispute/credit policy and retention require owner
  approval, not automatic enforcement. Document rollback/replay gaps.

## R3-E2-A additional release gates

- [ ] Owner/legal review of all eight languages, explicit legal identity,
  contact, refund/dispute, credit expiry, retention and other mandatory
  disclosures; confirm E2-B/C implementation and actual provider settings.
- [ ] Keep previous approved live notice until approved replacement; choose
  formal effective dates distinct from the revision date. Verify that
  merging main cannot publish an unapproved revision, or obtain approval
  before merge if deployment is automatic. See [legal release review](legal-release-review.md).
- [ ] Public /privacy and /terms raw HTML and client metadata, no Clerk
  initialization or protected requests, language selection, draft status,
  support/pricing cross-links and mobile/desktop visual acceptance.
- [ ] Verify editor Settings and mobile More links honor unsaved-draft
  protection. No clickwrap, forced agreement, pricing or entitlement changes.

## R3-E2-B1 additional release gates

- [ ] Verify additive 0020 after 0019; active account behavior and existing
  ledger/cleanup triggers remain compatible. Deploy and drain old Workers
  before registration or event subscription. Rollback requires explicit
  ingress and delivery protection.
- [ ] Verify actual Clerk instance settings and disable self-service deletion
  during the transition; prove signed staging user.deleted delivery, correct
  instance, invalid signature/stale timestamp, duplicate and retry behavior.
  Check historical missing identities independently.
- [ ] Test freeze across new and existing account resources, stale sessions,
  concurrent private/public commits, cross-account claims, payment settlement
  and AI finalization. Verify account guidance in eight languages.
- [ ] Use the restricted read-only review queue and verify retained owner
  references for cleanup races. B2 cleanup and identity/physical deletion
  verification remain mandatory before any completion claim. No real account
  freeze, deletion, or payment mutation as a test.


## R3-E3-A additional release gates

- [ ] Confirm 0020 is installed (and all compatibility requirements for
  0014–0020 were met). `npm run deploy:check` must pass against production.
- [ ] Confirm Cloudflare's actual deploy entry point uses the production
  gate or automatic deployment is disabled; never assume CI dry-run protects
  remote D1.
- [ ] `GET /api/health/services` and `GET /api/health/sharing` return 200,
  all four core service readiness flags are true; configure uptime alert.
- [ ] `npm run deploy:verify` passes with disposable signed-in free and
  Creator accounts (fresh token and matching tier in environment). A
  nonzero exit after upload is a failed acceptance, not an automatic rollback.
- [ ] Verify approved staging and production canary operations including
  publish/revoke and private save/reopen. No production migration, R2
  mutation, payment or account freeze is performed by the release probes.

## R3-E2-C planned release gates (deferred; not passed)

See the [E2-C design and owner deferral](r3-e2-c-backup-disaster-recovery-plan.md). This is a future implementation/acceptance checklist, not a statement of current backup coverage. Product refinement may continue without starting E2-C; re-evaluate these gates before formal commercial release and handling real user data, and establish recovery protection before B2 irreversible cleanup.

- [ ] C1: verify independent private backup access controls, complete D1 export and R2 manifest/object digest verification; demonstrate coordinated writer/cleanup protection and no complete marker for failed backup.
- [ ] C2: restore only to isolated resources first; reconcile schema, object references, budgets, Stripe ledger and independently protected post-backup deletion/revocation/closure evidence. Refuse recovery that resurrects removed data or enables cross-account access.
- [ ] C3: verify backup scheduling, retries, stale/failed backup alerts, reviewed retention and an end-to-end isolated drill; measure proposed 24-hour RPO / 4-hour RTO rather than claim an SLA.
- [ ] Approve actual backup/data-deletion retention and legal/payment/credit policies; confirm B2 coordination and owner sign-off. No automatic production restore, destructive production test, or policy adoption implied.
