# R2-A — private editable project storage

Backend foundation only. R2-B will connect explicit editor save/open and
R2-C will add the Library and usage presentation. Public share links and their
ARTWORKS bucket are unchanged. No automatic upload or UI promise in R2-A.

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
R2-A retains only the current revision. R3 will need to extend the quota
accounting and retention model before keeping historical revisions.

## Quota and failure semantics

Initial decimal quotas: free 5 projects / 50,000,000 bytes; Creator 50 /
500,000,000 bytes. Reuse R1's verified fulfilled-order expiry SQL at both
reservation and commit. Count the exact whole binary snapshot (document,
assets, thumbnail and framing). Public shares and custom templates are separate.
Existing projects remain readable/deletable after expiry; equal/smaller
replacements remain permitted, no new project or expansion when over quota.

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
