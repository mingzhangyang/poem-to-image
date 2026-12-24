# R2/R3 — private editable project storage

R2-A provides the backend foundation. R2-B connects signed-in editor save,
open and save-as-copy through a compact Cloud projects dialog. R2-C adds
Library management and usage presentation. Public shares and ARTWORKS are
unchanged. No automatic upload on sign-in or editing.

## Provision and release

The new binding PRIVATE_PROJECTS points to inkpoem-private-projects. In
Cloudflare, keep r2.dev and public custom-domain access **disabled**. Do not
reuse or migrate inkpoem-shared-artworks. The new bucket must be dedicated to
this feature (the reconciliation sweep owns the snapshots/ prefix).

After CI and code review, an authorized operator creates the bucket if absent,
backs up and applies additive D1 migration 0011_private_projects.sql, then
deploys through the existing process. Example commands (not executed by this PR):

    npx wrangler r2 bucket list
    npx wrangler r2 bucket create inkpoem-private-projects
    npx wrangler d1 migrations list poem-to-image --remote
    npx wrangler d1 migrations apply poem-to-image --remote

Do not recreate existing resources or enable public access. Verify the binding
and private settings in the Dashboard. Roll back Worker code if necessary,
not the migration, project objects or user data. Staging may omit the new
binding; private project routes then return 503 after authentication.

## API (all authenticated; verified owner, no client-supplied user ID)

| Method and path under /api/me/projects | Response / contract |
| --- | --- |
| GET / | projects: active metadata, newest first, no truncation on downgrade |
| GET /usage | usage: tier, projectCount, projectLimit, usedBytes, byteLimit, reservedBytes, cleanupBytes |
| GET /:id | project: id, title, revision, byteSize, createdAt, updatedAt, hasThumbnail |
| PUT /:id | application/octet-stream bundle; X-Project-Revision: 0 for create, current revision for replace. Returns project and replayed flag, 201 on new create, otherwise 200 |
| GET /:id/snapshot?revision=N | exact immutable snapshot binary, no-store |
| GET /:id/assets/:assetId?revision=N | authorized raster range from that snapshot; optional asset ID thumbnail |
| DELETE /:id | X-Project-Revision: current revision; returns deleted: true, retry of same deletion is idempotent |

The client generates a stable lowercase UUID for a new project and uses that
same ID and identical bundle for uncertain-save retries. UUIDs are scoped to
the authenticated account. No client controls an R2 key. Repeating the same
base revision and exact payload returns the committed revision if still current;
changed bytes, stale revision, a concurrent save or a deleted ID return 409.
Never silently retry against a newer revision. A tombstone retains owner, ID
and revision after deletion but no title, object pointer or document. Foreign
account reads/deletes return 404, and the same UUID in another account never
accesses the first account's object. Binary reads require a matching revision
to prevent mixing assets from different saves. Missing storage is 503.
Malformed bundles return 400; oversized uploads 413; rate limit 429.
Quota failures return 409 PROJECT_QUOTA_EXCEEDED with usage and the actual
create/replacement quota check from one D1 read. A lost reservation race
returns 409 PROJECT_CONFLICT even if the winner has already finished; retry
only with the same ID, base revision and bytes after checking the current head.
All API responses are no-store.

## Snapshot envelope v1

One R2 object per immutable revision: four unsigned big-endian bytes giving
the length of a UTF-8 JSON manifest, manifest bytes, then the raw binary assets
in manifest order. No base64. See src/cloudProjectBundle.ts for the shared
parser and limits. The manifest shape is:

    {
      "schemaVersion": 1,
      "title": "My artwork",
      "document": { "...": "canonical EditorDocument (existing EditorDraftState shape)" },
      "assets": [
        { "id": "a lowercase UUID", "mime": "image/png", "bytes": 1234 },
        { "id": "thumbnail", "mime": "image/webp", "bytes": 5678 }
      ]
    }

Every draft-asset:<uuid> image reference in background/logos must have exactly
one included asset; unreferenced assets are rejected except optional thumbnail.
Built-in /template-backgrounds/ and /ornaments/ paths are permitted; external,
device blob, data URLs and uploaded SVG are rejected. R2-B can normalize
other image formats to safe raster before saving. Validate the existing draft
shape on both sides before applying it, and hydrate with the existing asset
registry; do not interpret an unknown schema version. Limits: 16 MiB total
snapshot, 256 KiB manifest, 32 assets, 8 MiB per asset, 512 KiB thumbnail,
8192 px maximum per image dimension (1024 thumbnail), PNG/JPEG/WebP raster
signature and dimension checks. Full codec decode is a client responsibility.

D1 records the head, revision, exact bundle byte count, digest and asset byte
ranges; R2 holds document and materials together. Range reads avoid storing
a duplicate thumbnail or downloading the complete bundle just to preview it.
R3-A retains historical revisions in the same object table; every saved object
is still a complete immutable bundle. See the R3-A contract below.

## Quota and failure semantics

Initial decimal quotas: free 5 projects / 50,000,000 bytes; Creator 50 /
500,000,000 bytes. Reuse R1's verified fulfilled-order expiry SQL at both
reservation and commit. Count the exact whole binary snapshot (document,
assets, thumbnail and framing). Public shares and custom templates are separate.
Existing projects and history remain readable/deletable after expiry;
non-growing replacements remain permitted, no new project or expansion when over quota.

A conditional D1 INSERT reserves the exact bytes before uploading. One pending
write per account serializes saves across devices. An atomic D1 batch switches
the project head only after R2 acknowledges the exact byte count. The old
snapshot stays intact until that commit. Each admitted save adds at most one
tracked snapshot (16 MiB) for copy-on-write, including an equal-size
replacement at full quota. Usage exposes tracked reservedBytes and cleanupBytes
separately from usedBytes; concurrent deletions can move existing used bytes
into cleanupBytes. Do not present temporary/debt bytes as usable quota.
Further saves are blocked until tracked garbage debt is removed. DELETE makes
the head invisible before physical deletion. A project with a pending save
returns a conflict on deletion; retry after that attempt settles.

Every upload starts with a durable reservation; failed/uncertain writes retire
only unreferenced pending objects, never a canonical head. Retired keys are
terminal and never reused. Remove R2 objects before removing debt rows. The
hourly cron expires pending reservations after one hour and retries garbage
deletion. A timed-out put may nevertheless arrive after deletion and removal
of its row. Those orphan bytes are not in D1 usage and a subsequent save can
be admitted before they are reclaimed. Thus 16 MiB bounds each admitted
tracked copy-on-write addition, **not total physical R2 overhead**; repeated
late writes can accumulate additional physical bytes. The bounded sweep scans
50 keys per invocation and reclaims untracked objects at least two hours old;
this is eventual cleanup, not a hard time or byte bound. It never deletes a
tracked/referenced object. Operators should monitor actual private-bucket
storage and the aggregate `ops.private_project_orphans_reclaimed` count/bytes
log; persistent unexplained growth or failed cleanup requires investigation.
Failed cleanup leaves a durable row or scan cursor for retry; no user project
is deleted by quota expiry or reconciliation.

## Verification

D1/R2 runtime tests cover owner isolation, exact byte/range recovery, replay,
stale revisions, tombstones, quota races, Creator expiry at commit, invalid
bundles, rollback on failed puts, cleanup debt and late orphan sweep. SQL
schema consistency and route/binding checks also cover the new tables and
private endpoints. Run npm run verify and verify the actual bucket setting
before release. No production provisioning is performed by this code change.

## Editor contract — direct New and Save

- The preview toolbar exposes New and Save work to all users. Save opens
  sign-in for guests; sign-in alone never uploads. Signed-in Save creates a
  private work named from the poem title (or localized Untitled), then Save
  changes updates that work. Saved means the current scene matches the last
  acknowledged cloud snapshot, not merely a successful local autosave.
  Normal saves do not open a dialog. Open and management stay in Library.
- New clears the content, layers, styles and canvas to the defaults, removes
  the local cloud target, invalidates pending artwork mutations and resets
  history. Unmodified example/blank and confirmed clean works need no prompt.
  Dirty or uncertain work offers Save and start new, keep on this device and
  start new, or cancel. The work stays in the
  [local works library](local-works-library.md) either way.
  Save and start new only resets after acknowledgment of the current scene.
  Export and public sharing are separate actions, not editable-work saves.
- Serialize the canonical EditorDocument with prepareStoredScene and pin its
  image assets through the existing registry. Preserve original raw raster
  bytes, including dormant backgrounds and uploaded logos; optional 384 px
  preview uses the existing export renderer, is bounded/best-effort, and never
  displaces original document assets. Unsupported uploaded formats or excess
  sizes produce an explicit error; they are not silently stripped/resized.
- The account-scoped cloud ID, base revision, title and clean flag live in
  the local IndexedDB draft transaction; metadata is excluded from cloud
  bundles and the legacy artwork mirror. Before every PUT, the target and
  uncertainty are durably recorded, even when undo returns to the previous
  acknowledged scene. Reloading or navigating retains the target; another account
  cannot use it. Exact bytes of an uncertain request are retried within the
  mounted account session. After reload the same ID/base revision is used;
  if exact replay is impossible, a conflict requires explicit Library
  inspection or Save as copy. Never auto-rebase or silently create duplicates.
  No automatic cloud sync or background uploads.
- Opening downloads one exact revision with bounded bytes, validates the
  document and decodes all required raster assets before applying the existing
  restore command. Failed, cancelled or late responses leave the current
  editor untouched; a concurrent local change also prevents replacement.
  The operation uses the existing draft asset registry and independent local
  IndexedDB revisions. A successful open replaces the local draft only after
  confirmation and after the current work is kept in the local works library,
  never replaces a local copy with edits that were not uploaded, resets
  undo/redo at the new-project boundary, and invalidates pending background and
  logo changes. No automatic account-scoping or erasure
  of the existing browser-local draft on sign-out.
- History and deletion remain in Library. Historical opens stay detached
  local copies until explicitly saved. An account/project-scoped local deletion
  marker guards the matching draft before DELETE and detaches its binding on
  acknowledgement, without deleting the scene or assets. It remains protected
  by New and a subsequent Save creates a fresh project ID. A mounted editor
  reconciles the durable marker on cross-tab notifications and focus/visibility
  changes. Before any clean-work New (including Save and start new), it reads
  the marker again and requires confirmation if validation fails or the work
  changes, even if a notification was missed. The controls and exceptional
  confirmation/error dialogs support all eight app languages.

## R2-C Library and account contract

- Signed-in Library keeps existing shared-artwork collection/detail routes
  unchanged. The private tab at /library?tab=private is a distinct editable
  project collection; default /library remains shared artworks for backwards
  compatibility. Guest shares continue to work without project requests.
- Private list and usage are fetched independently from their authenticated
  APIs. Grid/list preference is shared with the existing Library. Preview
  reads request only the revision-specific thumbnail when near the viewport;
  validate MIME, exact length and revision and bound the body to 512 KiB.
  Use short-lived in-memory Blob URLs, never public URLs or persistent cache.
  Missing/failed thumbnails have a placeholder and cannot block editing.
- Continue editing carries one account-bound, two-minute, in-memory handoff
  through router navigation. History state contains only an opaque nonce.
  After local draft boot, the existing R2-B dialog asks for explicit consent
  to replace the current draft. It loads precisely the selected revision;
  no automatic overwrite, and reloads/stale or other-account intents cannot
  open content. Normal editor access and local autosave are unchanged.
- Delete requires explicit confirmation and the displayed revision. Keep
  rows on conflict or unconfirmed failure; refresh before deleting a newer
  revision. Only after authenticated deletion acknowledgement hide the row,
  release its preview and refresh authoritative usage. Published shares and
  local drafts are untouched. Physical cleanup remains R2-A's durable process.
- Account and private Library display server projectCount/projectLimit and
  usedBytes/byteLimit (decimal KB/MB), including over-limit values after
  expiry. Pending and cleanup bytes are separate, not available quota.
  Failure is not zero usage; checkout return refreshes usage and R1 benefits.
  Project count and byte caps remain enforced on the server. No migration,
  R2 binding, price change, automatic sync or historical revision UI.

## R3-A version API and retention

R3-A extends the existing private-project API without changing the R2 current
revision contract. R3-B adds the history browser and confirmation UI described below.

| Method and path under /api/me/projects/:id | Contract |
| --- | --- |
| GET /versions | versions, newest first, each with project metadata and isCurrent; updatedAt is the save time |
| GET /versions/:revision/snapshot | exact retained bundle, same binary headers as current snapshot |
| GET /versions/:revision/assets/:assetId | authenticated asset range, including thumbnail if present |
| POST /versions/:revision/restore | X-Project-Revision: current head; copy selected historical bundle as a new monotonically increasing head; returns project and replayed |
| DELETE /versions/:revision | X-Project-Revision: current head; retire only a historical revision, returns deleted: true |

All routes use the verified owner and live project. A stale head or pending
write is a conflict; current revision cannot be deleted via version DELETE.
Missing/evicted history is 404. Explicit restores are normal copy-on-write
saves: the source is validated and hashed, must still exist at reservation,
and is protected from deletion while pending. A retry with the same base and
source returns the already-committed head while it remains current, including
when the source itself was rolled out. Older retries never rebase. Viewing
history does not change the cloud head or the local draft.

Free accounts save only the latest revision; Creator keeps the current plus
the four most recent historical revisions. At the sixth effective save only
the oldest history is retired. On expiry, already retained historical
revisions remain untouched; a subsequent free save replaces the current
without adding it to history. Re-upgrading resumes normal rolling retention.
No additional history is evicted to meet quota. Usage includes every retained
full bundle; versionCount is total retained revisions and versionLimit is the
current per-project policy, not a clamp on grandfathered history. Reserved
and cleanup bytes stay separate. Over-limit accounts can read, delete and
restore when the replacement does not grow retained usage.

Migration 0012_private_project_versions.sql rebuilds the private object table
to add history state, an in-transaction retention decision, and restore-source
revision metadata. The existing current object save timestamp is backfilled
from the project head; pending/garbage age and all R2 keys are preserved.
No extra bucket or data upload is required. Back up D1, apply migration 0012
after 0011 and deploy the R3-A Worker together; briefly quiesce private writes
during rollout. Do not roll back to R2 writer code after retaining history:
it does not account for history or delete it with a whole project. Disable
private writes or roll forward with a history-aware fix instead. Never drop
retained objects or reverse the migration to roll back application code.

The D1 commit batch freezes the tier at the quota recheck, changes the head,
marks the former current as history, retires only the policy-selected rows
and promotes the reserved object. All changes commit or roll back together.
Garbage is terminal; existing cleanup and orphan sweep recognize tracked
history rows and only remove garbage/untracked objects. Deleting a whole
project retires both current and history in the same tombstone transaction.
The private snapshot envelope and editor/local IndexedDB contracts are unchanged.

## R3-B history experience

Private Library's project action menu opens a lazy-loaded, account-bound
version history dialog. The version list is validated (one current head,
strict descending revisions, same project identity); previews reuse bounded
authenticated raster range reads with ephemeral Blob URLs. Current and
historical sizes are exact snapshot bytes. Account and Library continue using
server-reported usedBytes including all retained versions, with separate
reservation and cleanup debt.

Opening the current revision uses the existing editor handoff. Opening a
historical version carries an explicit detached-copy marker in the same
account-bound one-shot in-memory intent. Router history contains only the
nonce. The editor requires confirmation after local draft boot, loads the
exact version endpoint, validates and hydrates the entire document/assets
using R2-B, then clears the cloud update binding. A future explicit cloud
save creates a new project rather than overwriting the original. No read
or open mutates the cloud head; failed/cancelled reads preserve the draft.

Restore and delete require explicit confirmation and the displayed current
revision, with no automatic rebase or automatic retry. A failed or uncertain
mutation disables further actions until the user refreshes and inspects the
server state. Even without acknowledgement, the Library project list and
usage are refreshed so closing the dialog does not leave stale metadata.
Acknowledged mutations refresh version list, project list and usage.
Restore updates cloud only, never the local editor draft. Current
version deletion is unavailable. Retention rules are displayed both in the
history dialog and before updating an existing cloud project. All added
copy supports the eight existing languages.

No new migration or storage binding is needed for R3-B; R3-A migration 0012
must already be applied before enabling the updated Worker. Unit and
desktop/mobile Playwright coverage exercise version validation, owner-scoped
immutable reads, confirmation, conflicts, refresh and detached draft opening.

R3-C1 public-share storage uses separate metadata and the existing ARTWORKS bucket; its count/byte limits, legacy measurement and cleanup do not affect PRIVATE_PROJECTS, version retention or project usage. See [public share quotas](shareable-artwork-links.md#r3-c1-public-share-quotas-staged-rollout).

## R3-E1-A: independent private site limits

All new immutable snapshots (including restore and copy) use the same
atomic pre-PUT site gate, independently of account quota. The 0017 ledger
accounts for current, historical, pending and garbage objects, plus
uncertain late-put debt. Daily attempts/bytes are charged at admission,
not successful save. No site budget or Creator expiry automatically deletes
existing works. Exact committed retries and reads/deletes remain available.
The physical ceiling is fail-closed until a verified R2 baseline and
fresh, clean inventory; see [operations runbook](operations-runbook.md#r3-e1-a-private-cloud-admission-budgets)
for configuration, migration and rollback. The initial baseline and real
production limits require owner approval; code and CI do not prove activation.

## R3-E1-B: operations audit and debt release

Daily private ledger snapshots check all object states and uncertain debt;
a mismatch invalidates physical readiness. Weekly aggregate reporting and
leased private alerts use the existing email service. Uncertain debt is
never released automatically: migration 0018 adds a guarded, immutable
operator release audit, requiring write quiescence, confirmed R2 deletion,
no references and fresh baseline verification. See the [runbook](operations-runbook.md#r3-e1-b-operating-metrics-private-alerts-and-debt-review).
