# InkPoem public, read-only artwork links

For current source module boundaries, see [Sharing modules (R5)](sharing-modules.md).

Users may publish an immutable rendered snapshot at `https://inkpoem.com/s/<id>`. Publication can be anonymous or authenticated and does not spend AI credits, upload the editor project or make an editable document public. See the staged R3-C1 policy below.

## Reader and creator flow

1. Finish a poem, open Export / Share, select **Publish shareable link** and confirm the public-content warning.
2. InkPoem renders the artwork and a 1200×630 JPEG preview. **Before any upload**, the browser generates a random 12-character share ID and 256-bit deletion capability, and commits the share ID, private removal key, metadata and exact rendered snapshot fingerprint to IndexedDB before any network upload.
3. The Worker validates the multipart request and coordinates a D1 publication reservation followed by private R2 object uploads. A conditional D1 update publishes only one immutable snapshot per ID.
4. The resulting `/s/:id` page is read-only, unauthenticated, downloadable and shareable; OG/Twitter metadata is inserted into server-delivered HTML.
5. Creators can revoke a link from the original browser or use a securely backed-up deletion key on another device. The key **must never be included in the public URL**.

The existing **Share image**, **Copy image**, **Download** and social-platform export actions remain separate and unchanged.

On iPhone and iPad an ordinary download lands in the Files app. **Save Image** in
the editor and **Download image** on `/s/:id` therefore open the system share
sheet, whose Save Image action adds the picture to Photos (`src/export/saveImage.ts`).
The sheet must open right after a tap, so an image that takes too long to prepare
is kept and the visitor is asked to tap once more. Browsers that cannot share
files fall back to the download. **Share Image** follows the same steps on every
device that can share files.

## Failure-safe publication protocol

The browser atomically stores the share ID, removal capability, metadata, content fingerprint, expiry, original publication identity (account ID or explicitly anonymous), and pending state in IndexedDB (`inkpoem-share-library` / `shares`) **before issuing POST**. Existing `inkpoem.share.pending.v1` / `inkpoem.share.owner.<id>` localStorage credentials are copied into IndexedDB before the old entries are cleared. A failed IndexedDB write stops the upload. The original capability is retained until a server-confirmed cancellation. Automatic replay requires the same original identity, fingerprint and expiry, including after a reload or account switch. Legacy records with unknown identity remain available for explicit status checks and revocation in the local library, but are never automatically replayed as a new upload.

- `POST /api/shares`: multipart `id`, `deleteToken`, `artwork`, `card`, `title`, `author`. Missing/invalid payloads are rejected. The Worker inserts a reserved D1 row before writing R2. First successful publish returns 201; an identical retry returns 200. A different fingerprint or owner token for an existing ID returns a 409 without overwriting the work.
- Each concurrent attempt uploads to distinct random R2 paths, and the D1 conditional update atomically selects one winner. **Every attempt is recorded in `shared_artwork_upload_attempts` before its first R2 write.** Successful attempts remove their tracking row; failed losing/cancelled attempts delete both R2 keys and only then remove the row. Cleanup failures remain durable for the existing hourly maintenance cron. Reconciliation waits at least 60 minutes and checks whether D1 references either key before deleting, so published snapshots cannot be accidentally removed. A pending share is never publicly visible.
- Network errors, unreadable responses, 429s and other ambiguous retry failures **never erase stored creator credentials**. The dialog displays a protected recovery state: retry the same unchanged snapshot, cancel the previous ID, or securely back up the key before closing.
- When an uncertain pending publication blocks publishing edited artwork, the creator can cancel the old ID before attempting a new share. Cancelling a request that never reached the Worker is valid and idempotent; the Worker inserts a **revocation tombstone** into D1 if necessary. Thus even an older request arriving afterward cannot reserve or publish that ID. A cancellation in the middle of R2 upload wins over the final conditional D1 update.
- `DELETE /api/shares/:id`: requires the private `X-Share-Delete-Token`. The Worker hashes the token, atomically revokes an existing reservation or published row, or records a tombstone when the ID was not seen previously; repeats using the same capability are accepted. The browser clears the matching IndexedDB capability and writes a revoked tombstone only after an acknowledged cancellation.
- `POST /api/shares/:id/verify`: **read-only** recovery check for an ambiguous upload. Requires the original `X-Share-Delete-Token` header and, for modern share records, `X-Share-Fingerprint` to prove identical content. Legacy owner-key records without a fingerprint can verify ownership using the private token but cannot be replayed as a new upload. A public GET alone cannot prove ownership when an ID collides.
- `GET /api/shares/:id`: public metadata only for fully published, not-revoked work. `GET /s/:id`: server-delivered HTML with escaped OG/Twitter/JSON-LD metadata and true 404/noindex for absent, pending or revoked IDs.
- `GET|HEAD /s/:id/image.png|jpg`, `/s/:id/card.jpg`: private R2 reads gated by the published D1 record.

Revocation immediately disables public reads and erases stored title/author. D1 retains an ID tombstone and the SHA-256 key hash so delayed publish requests and repeated deletes are handled safely. The hourly maintenance cron retries both canonical revoked-artwork deletion and abandoned upload-attempt cleanup; the two work queues are indexed and processed in bounded batches.

## Production incident checklist: publish remains uncertain, share URL returns 404

The application can persist a browser-side share ID and removal key **before any
server-side write**. Reusing that ID on retry is only evidence that browser
idempotency works, **not evidence that the artwork reached R2 or D1**.
An `Artwork unavailable` HTML response is the Worker's 404 for a share
without a fully published D1 row. A failed DELETE is separately actionable:
it should succeed even if no prior POST reached the Worker.

1. **After deploying the readiness fix**, check the read-only endpoint:
   ```sh
   curl -i https://inkpoem.com/api/health/sharing
   ```
   HTTP 200 with `{"ready":true}` confirms the live Worker can query
   the `shared_artworks`, `shared_artwork_upload_attempts`, `share_reports`
   and `rate_limits` tables (including `published_at`, the gallery columns,
   `owner_user_id` and the review generations) and access the private
   R2 bucket. The rate-limit table matters to both first-time POST and
   DELETE of an unseen ID; without it, both mutations can fail while
   a public share page still returns a normal 404. HTTP
   503 with `SHARE_DB_UNAVAILABLE`, `SHARE_SCHEMA_UNAVAILABLE` or
   `SHARE_STORAGE_UNAVAILABLE` directs the next check;
   `SHARE_REPORTS_UNCONFIGURED` means the `SHARE_REPORT_SECRET` Worker
   secret is missing or shorter than 32 characters, so visitor reports
   fail with 503 (`npx wrangler secret put SHARE_REPORT_SECRET`, with a
   value from `openssl rand -hex 32`). This is a
   **readiness probe, not a successful publish test**.
2. Confirm the production bindings and the numbered migration:
   ```sh
   npx wrangler r2 bucket list
   npx wrangler d1 migrations list DB --remote --config wrangler.jsonc
   # Confirm 0002 (rate_limits), 0005 (shared_artworks), 0007 (gallery
   # columns, review generations and share_reports) and 0008 (owner_user_id).
   # Only if numbered migrations are pending:
   npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc
   ```
   The R2 bucket should be `inkpoem-shared-artworks`, bound as
   `ARTWORKS`. Database `poem-to-image` should be bound as `DB`.
   Do not recreate an existing bucket/database or reapply already-run
   migrations by hand.
3. Investigate the failed share ID without using a removal token:
   ```sh
   npx wrangler d1 execute DB --remote --config wrangler.jsonc --command="SELECT id, published_at, revoked_at, image_key IS NOT NULL AS has_image, card_key IS NOT NULL AS has_card FROM shared_artworks WHERE id = 'IuNUygyu6ULo';"
   curl -i https://inkpoem.com/api/shares/IuNUygyu6ULo
   curl -i https://inkpoem.com/s/IuNUygyu6ULo
   ```
   No row means the Worker never durably reserved that ID (or it is
   querying a different database). A row with `published_at IS NULL`
   means the publish did not finalize. `revoked_at IS NOT NULL` means
   cancellation succeeded. If a published row exists but the public
   page is unavailable, inspect the Worker route/deployment and read
   the canonical R2 objects using their private keys; do not make the
   bucket publicly readable.
4. If readiness passes but both POST and DELETE still fail, inspect
   **only response metadata** in the browser Network panel: status,
   content type, `X-Request-ID` and `CF-Ray`. A JSON `403 Invalid origin`
   with `X-Request-ID` is a Worker origin check; a challenge/HTML
   response without the Worker header may instead indicate a Cloudflare
   security/WAF rule. Check Cloudflare Security Events before changing
   application code or repeating destructive actions. For a 500 with
   `X-Request-ID`, correlate that ID with Worker logs; for a 502
   `PUBLISH_UNCERTAIN`, investigate R2 writes and D1 finalization.
   **Do not copy request headers or multipart request bodies** because
   they contain the private deletion key. If contacting support, redact
   them completely.
5. After fixing the production deployment, publish one disposable
   **new** artwork, open the share URL anonymously, confirm both the
   artwork image and social card return 200, then revoke it. Recheck
   the page, API and image paths return 404. Do not mark the feature
   ready merely because the preflight responds 200.

Client-facing errors now distinguish `NETWORK_ERROR`, HTTP response
codes and malformed responses while preserving the original pending ID
and revocation key. On ambiguous failures the browser first attempts a
creator-authorized, non-mutating verification POST (private token and
fingerprint in headers, never in the URL) + both public R2 HEADs before
claiming an upload completed. An unverified public link is not a success.

**Never** include the private deletion token in bug reports, URLs, GET
requests, screenshots or terminal commands. Keep it in the original
browser or a secure local backup until server-confirmed revocation.
Do not repeatedly press Publish against an unhealthy deployment:
the original browser pending state can be retried after recovery.

## Browser-local My Shares library

Open **Export / Share → My Shares** on desktop or mobile. The list survives
closing the publish dialog and reloading the editor (on the same browser
profile). It includes published, pending and migrated unverified records.
Each entry offers its link, creator-authorized status verification and
token-authenticated revocation; copying the private key is tucked under a
**Back up removal key** disclosure, because creators do not need it to remove
a share from the same browser. A server-confirmed DELETE erases the local key
and keeps a revoked tombstone so old credentials are not resurrected by
migration. Clearing site data also removes IndexedDB, after which an
anonymous share can be removed only with a key backed up beforehand.
Signed-in creators avoid this: see the next section.

**Important:** The browser-held key is not encryption. Do not show or send it
in public links or browser diagnostics. The share endpoint itself stores
only the key hash, so a lost key cannot be recovered from the server.

## Shares owned by an account

Publishing stays anonymous and uses the protocol above unchanged. When the
creator is signed in, the browser then **claims** the new share for their
account: `POST /api/me/shares/claim` with `{ "shares": [{ "id", "deleteToken" }] }`
(at most 50 per request) and the Clerk bearer token. The removal key proves
ownership; the Worker stores only `owner_user_id` on the row (migration
`0008_share_owners.sql`). A share already owned by another account is left
alone, and claiming one's own share again is a no-op. The response lists
the `claimed` IDs and, among the rest, the IDs whose key matched but that
another account holds (`ownedElsewhere`); a key that does not match reveals
nothing. The browser remembers `ownedElsewhere` IDs in `localStorage` and
stops offering them in the "add to my account" banner, and re-checks the
status of any share that was neither claimed nor held elsewhere, so a
revoked or expired share also drops out of the banner.

- **My artworks.** Signed-in creators see their account's shares in **My
  Shares** and on the account page, on any device: `GET /api/me/shares?cursor=&limit=`
  lists live, published shares with their expiry and gallery status, newest
  first, 50 per page by default (at most 100), with a `nextCursor` so every
  share stays reachable; the list has a **Load more** button. They revoke
  with `DELETE /api/me/shares/:id`, which needs no removal key and deletes the
  R2 images like the key-based DELETE.
- **Earlier anonymous shares.** If this browser holds published shares that
  are not yet in the account, the list offers **Add to my account**, which
  claims them with the keys saved in IndexedDB. To tell which local shares are
  already in the account, the browser asks `POST /api/me/shares/owned` with
  `{ "ids": [...] }` (at most 500), which answers for every owned share in any
  state, independent of the list page shown. Shares published in another
  browser can only be added from that browser.
- **Failure handling.** The publish dialog shows the link as soon as the
  publication is confirmed and can be closed at once; the claim (and any
  gallery submission) runs in the background, shown as "Saving to your
  account…" until it finishes. Each request gives up after 15 seconds. If the
  claim fails or times out, the share is still published and stays in the
  browser-local list, from where it can be added later. The publish dialog
  says so. An outcome that arrives after the dialog closed, or after the next
  publication started, is not shown.
- Anonymous creators keep the browser-held key as their only way to remove a
  share; nothing about anonymous publishing changed.

## Public gallery (`/gallery`)

Creators can opt in to show a share in the public gallery. Eligible works are listed immediately after the signed-in creator opts in; maintainers review after publication. Rejected or moderation-held shares cannot bypass review. Visitors reach the gallery from the foot of the desktop navigation rail, the Settings panel and the bottom of every share page.

- **Opt-in, signed in only.** The publish dialog has an **Also publish in the public gallery** checkbox, off by default and enabled only for a signed-in creator with the expiration set to **Never**. After a confirmed publication the browser claims the share for the account, then submits it; if either step fails, the share stays published and the creator can submit it from **My Shares** or the account page, where every account share shows its gallery status with a submit or withdraw button. Anonymous shares cannot be submitted until they are added to an account.
- **Only permanent shares.** The Worker refuses requests for shares with a 7-day or 30-day expiration (`409 SHARE_NOT_PERMANENT`), and the review script will not approve them.
- **Owner endpoints.** `PUT|DELETE /api/me/shares/:id/gallery` request or withdraw a listing for a share the signed-in account owns, and return `{ status, eligible }`, where `status` is `none`, `pending`, `listed` or `rejected`. A rejected share keeps that status: neither a new request nor a withdrawal puts it back in the queue. Account endpoints are rate-limited to 30 requests a minute per user.
- **Public listing.** `GET /api/gallery?cursor=&limit=` returns publicly listed shares, newest listing first, 24 per page by default (at most 48), with an opaque `nextCursor`. Every query also requires a published, unrevoked, permanent row, so revoking a share removes it from the gallery at once. Thumbnails are the existing `card.jpg` social previews.
- **Reports.** Every share page has a **Report this artwork** control for visitors who do not hold the removal key. `POST /api/shares/:id/report` takes `{ "reason": "copyright" | "privacy" | "inappropriate" | "other" }` and returns `202` whether or not the visitor had already reported it. Each visitor counts once per share, and reports are rate-limited per network to 10 an hour and 30 a day. A visitor's network is their IPv4 address from `CF-Connecting-IP`, or the /64 of an IPv6 address, since one subscriber can pick any address in their /64. The stored reporter identifier and the rate-limit key are HMAC-SHA-256 digests keyed with the `SHARE_REPORT_SECRET` Worker secret, so they cannot be reversed by hashing every IPv4 address; without the secret (or with one under 32 characters) the endpoint returns `503 REPORTS_NOT_CONFIGURED`. A report stays open until a maintainer next reviews the share (approve, reject, remove or dismiss). Each review increments the share's `gallery_review_generation` in the same statement, and each report records the generation current when it was filed, so write order decides which reports a review resolved, even within the same second. A visitor whose report was resolved can report again. When three distinct visitors have open reports on a listed share, it goes back to `pending` and drops out of the gallery until reviewed; the share link stays up. Storing a report and checking this threshold run as one atomic D1 batch, and the check runs on every report, so a repeated report also completes a check an earlier request did not finish. The hourly maintenance run deletes resolved reports, reports of revoked shares, and open reports older than 90 days (`REPORT_RETENTION_DAYS` in `worker/gallery.ts`), so reports on shares nobody reviews are not kept indefinitely.
- **Post-publication notification.** Migration 0009 creates a durable D1 outbox. Each newly listed artwork queues one email to `contact@orangely.xyz`, containing its public link and review commands. The Worker attempts delivery in the background and retries failures on the hourly maintenance run. A mail failure never rolls back the listing. Existing eligible, never-listed, unreported pending submissions are listed and queued by the migration; reported, previously hidden and rejected works are not restored. A moderation hold survives withdrawal and re-submission. The migration also handles legacy Worker writes during rollout: new unreported opt-ins are listed and queued, and legacy hides retain a hold. A maintainer can reject a previously notified or held work even after the owner withdraws it, without revoking its share link.
- **Review.** Maintainers review with `npm run gallery:review` (see the [operations runbook](operations-runbook.md#public-gallery-review)). There is no admin API: the script runs SQL against D1 through wrangler with the maintainer's Cloudflare login. It shows each submission's account and email, and approves only account-owned shares.

## Privacy and abuse controls

- Random ID entropy: 72 bits; private revocation key: 256 bits; only a hash is saved in D1.
- Artwork max 6 MiB; social card max 1.5 MiB; total request max 9 MiB. PNG IHDR and JPEG SOF marker dimensions are validated (maximum 4096 pixels per axis); malformed, unsupported or truncated JPEG headers are rejected instead of relying solely on a three-byte signature.
- Publication is rate-limited per hashed `CF-Connecting-IP` to five attempts per hour and 20 per day. Do not bypass these limits in production.
- Normal cross-origin browser requests are rejected; localhost Vite proxy is explicitly supported for development. Private R2 buckets do not need a public custom domain.
- The creator can lose browser-held revocation access by clearing site data, or switching browsers/devices, unless they kept a separate private backup. IndexedDB records are browser-local and unencrypted. Public images downloaded by others and third-party cached social previews cannot be recalled.
- No arbitrary editor drafts, templates, original uploaded assets or AI requests are sent by the share endpoint. Publish is an explicit user action.

## Production-only deployment — no staging environment

This project does **not** require a staging Worker, staging D1 database or separate staging R2 bucket for this feature. Leave the repository's pre-existing staging example unrelated to the feature unchanged.

### Local and CI verification

```sh
npm ci
npx wrangler d1 migrations apply DB --local --config wrangler.jsonc
npm run verify
npm run test:e2e
npm run deploy:dry-run
```

Check the Worker runtime tests for reservation/cancellation races, idempotent retries, malformed and oversized JPEG/PNG uploads, durable orphan R2 cleanup retries, revocation, OG and public 404s. The frontend unit suite compares `schema.sql` table columns against the complete numbered migrations. Browser tests cover desktop and mobile publishing, lost responses, failed local storage, pending cleanup and viewer recovery.

### One-time production resources

Using the Cloudflare account that deploys InkPoem:

```sh
npx wrangler r2 bucket create inkpoem-shared-artworks
npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc
```

`wrangler.jsonc` binds the private R2 bucket as `ARTWORKS` and the existing D1 database as `DB`. Apply the `0005_shared_artworks.sql` migration **before** deploying Worker code. Confirm these bindings and migration in the Cloudflare dashboard. Provisioning has **not** been performed from GitHub.

### Controlled production launch and rollback

1. Verify all CI jobs pass and review the migration. Create the production R2 bucket and apply remote D1 migration. Then deploy using the repository's existing production release process (not as part of a PR fix).
2. Open InkPoem and explicitly publish a disposable non-sensitive sample. Validate its URL in a private browser, server HTML OG image and title, image MIME, and download.
3. Revoke that sample; confirm the public API, page and images return 404, the HTML has `noindex`, and neither title nor author remains in D1. Test idempotent cancellation of an unused ID locally; do not simulate deliberately broken uploads against production.
4. If the share feature is unhealthy, **roll back the Worker code to the prior release while leaving the additive D1 migration and private R2 bucket intact**. Do not delete R2 objects or revert the database schema during an emergency rollback; preserve existing user content and deletion capabilities. Fix and redeploy only after diagnosis.

A missing binding, unapplied migration or failed production smoke check blocks declaring the feature launched.


## R3-C1: public share quotas (staged rollout)

Migration 0013 adds nullable measured storage bytes, a legacy/new policy
marker, and durable measured attempt reservations to the existing tables.
No existing URL, removal key, expiry, gallery entry or private project changes.
The quota-aware Worker and migration are prerequisites for R3-C2. The
server-side variable `SHARE_QUOTAS_ENABLED=true` was originally left unset
for the staged C1 rollout. After C2 and R3-D, production Wrangler config
sets it to true; enforcement takes effect when that config is deployed
following the release gates. Until enabled, old clients can still publish anonymously and
claim as before; authenticated requests already bind verified ownership at
reservation, and new uploads record actual bytes. An invalid Authorization
header always fails closed. Rollback to the old Worker is schema-compatible,
but suspends enforcement; do not serve old Worker traffic with enforcement
assumed active.

When enabled:

| Tier | Expiries | Default | Active count | Decimal bytes |
| --- | --- | --- | ---: | ---: |
| Anonymous | 7d | 7d | existing publication limits | site budget (C3) |
| Free | 7d, 30d, never | 30d | 10 | 25,000,000 |
| Creator | 7d, 30d, never | never | 100 | 250,000,000 |

`GET /api/shares/entitlements` accepts no credentials for anonymous policy
or a verified Bearer token for account policy and usage. Responses are
no-store. `enforced=false` means the advertised new policy is advisory
during rollout. Account fields include tier, countLimit, byteLimit,
shareCount, usedBytes, reservedCount, reservedBytes, unknownShareCount,
unknownAttemptCount, cleanupBytes and unknownCleanupCount. Known byte totals
are lower bounds if unknown counts are nonzero; cleanup attempt bytes are
conservative upper bounds, not billable provider measurements. Gallery is
the same share, not a separate charge. Private project usage is independent.

Clients send the verified Bearer token with POST /api/shares (never an
account ID or a declared storage size). Strict anonymous POST cannot create
a longer share. D1 inserts the original ID reservation, then a conditional
INSERT reserves count and server-buffer bytes before R2 writes. One active
attempt per strict ID prevents duplicate uploads; a concurrent retry receives
PUBLISH_UNCERTAIN unless the winner is already published. Keep the original
ID/key and use the existing verification route before retrying. The final
conditional UPDATE re-evaluates the same R1 Creator expiry and quotas.
Failure after a possibly committed update retains the original attempt
record until canonical reconciliation; failure known not to have committed
releases logical capacity and retains durable cleanup debt until R2 deletion
succeeds. The existing one-hour attempt grace and maintenance retry apply.
Expired and revoked shares release logical capacity immediately.

Old published links and matching published replays remain valid, including
anonymous permanent links. Unfinished pre-enforcement reservations must
be explicitly cancelled before creating a new strict ID (SHARE_POLICY_CHANGED).
New claims of existing anonymous shares are conditional writes using the
same count and bytes limits; existing ownership stays idempotent. A claim
response can contain quotaRejected IDs (only with matching removal keys).
SHARE_QUOTA_EXCEEDED and SHARE_USAGE_PENDING are recoverable 409s; the latter
means existing bytes cannot yet be verified. SHARE_EXPIRY_NOT_ALLOWED is 403.
Unknown sizes are never counted as zero for admission. The hourly cron
measures up to 25 live unknown shares with R2 HEAD of original, social card
and deterministic thumbnail (including unconfirmed but present thumbnails).
It retries failures fairly, never downloads, rewrites or deletes these
objects. Missing required objects remain unknown. Creator expiry never
shortens or removes existing links or Gallery entries.

Deployment: apply migration 0013 with authorized operator approval before
deploying the new Worker. Verify /api/health/sharing, observe bounded legacy
measurement and test authenticated publishing in staging. Deploy C2 clients
that send authentication, respect entitlement defaults and understand the
new errors. Only then enable the switch on the new Worker after validating
that no old Worker instances serve writes. Old cached clients without
authorization will be treated as anonymous; unsupported long publishes
fail with 403, not silent downgrades. For compatibility rollback, set the version-controlled variable to false
and deploy a compatible Worker, leaving all additive schema and existing links intact.
Do not restore a pre-#110 Worker after migration 0014. Do not
drop the columns, rewrite existing links, or delete R2 data. C3 adds site
budgets, abuse controls and operational cost/health reporting; this PR does
not promise provider bill data or a global storage cap.


## R3-C2: quota-aware client

The publish dialog waits for loaded authentication and verified signed-in entitlements; anonymous publishing defaults to and only offers 7d. Free and Creator defaults come from the API. Each publication and recovery retry captures the original account and expiry, obtains its current token immediately before POST, and never downgrades a signed-in failure to anonymous. The browser retains its existing durable ID/removal key, and idempotent claims remain available for existing/rolling-deploy clients. Quota rejections retain the capability and expose localized recovery actions; claim quotaRejected results are not reported as missing links. Account and Library display authoritative active counts and decimal bytes separately from private usage; unknown values are explicitly lower bounds. Old and over-limit content remains fully manageable. Usage is refreshed after account mutations and checkout. Public pricing shows storage and sharing benefits with rollout disclosure. Deploy 0013 and the C1 Worker first, then this client. The production config declares SHARE_QUOTAS_ENABLED=true; deploy only after the compatibility and migration gates in [R3-D release acceptance](r3-release-acceptance.md) are satisfied. C3 site budgets remain separate.


## R3-C3: site-wide protection

The D1 admission gate also checks configurable UTC daily attempts/bytes, anonymous subsets and conservative physical occupancy, independently of account policy enforcement. Failed/duplicate real uploads charge daily traffic, but confirmed published replays do not. Physical cleanup debt stays reserved until R2 deletion succeeds. Pausing new uploads never changes existing link access or revocation. Daily errors use 429 and Retry-After; paused/storage/invalid configuration use 503 with safe localized recovery and the original removal key preserved. The required pre-0014 Worker compatibility release, migrations 0014–0016, lightweight hourly guard checks, daily full health reporting, weekly email and optional bounded R2 inventory are documented in [operations runbook](operations-runbook.md#r3-c3-public-share-capacity-and-abuse-controls). No automatic production activation or deletion of legacy works.
