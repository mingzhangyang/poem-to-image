# Draft Persistence & Asset Safety — Phase 1

## Scope

This change protects the single anonymous editor draft. It does **not** alter
share-publication credentials, the My Shares IndexedDB database, Cloudflare
Worker APIs, user-defined template cloud sync, editor undo semantics, or image
rendering. Those have separate owners and tests.

## Storage contract

- **Local works:** the scene also carries `localWorkId`; each successful save
  is mirrored into the browser's works library, and the copy is checked again
  before another work replaces the draft. See
  [local works library](local-works-library.md).
- **Authoritative:** IndexedDB `inkpoem-editor-drafts`, schema version 1.
  The `documents/current` record has `version: 2`, an increasing `revision`,
  and the complete serialized `scene`. `assets` stores binary image Blobs.
  Asset IDs are `draft-asset:<id>`, never ephemeral `blob:` URLs.
- **Atomic:** Each revision is one IndexedDB read/write transaction covering
  both stores. The record's revision must match the caller's expected revision,
  or the save aborts without touching either the document or resources.
- **Image restoration:** Background and Logo `blob:` or `data:` URLs are
  converted to binary assets before the transaction. On load, the asset
  references become live object URLs. Both new uploads and asynchronously
  hydrated URLs receive a synchronous staging lease before React commits a
  scene; the editor/undo history then adopts them. Replaced or cancelled
  uploads release their unadopted lease. Detached saves pin their own Blobs
  until completion. StrictMode replay cannot revoke restored images. Once
  all owners release a URL, its object URL and cached Blob are evicted; disk
  assets are pruned only in the same successful transaction as the new scene.
  Remote template URLs remain unchanged.
- **Legacy compatibility:** The old `inkpoem.editor-state.v1` JSON is read only
  when there is no IndexedDB document. Metadata-only documents still write
  a size-bounded legacy mirror as an optional fallback for older versions.
  Data URLs and blob URLs are **not** silently stripped from the authoritative
  draft or written as broken legacy pointers.
- **Short navigation window:** `inkpoem.editor-pending.v2` stores a synchronous
  metadata-only checkpoint tagged with its base revision when leaving during
  the 600 ms debounce. On load it is applied only if that base still matches
  the committed revision, then promoted once as a deliberate recovery save.
  A read-only reload of an existing draft never increases its revision. Blob-backed
  edits cannot be checkpointed synchronously; the unsaved-changes leave-page
  warning protects that window instead.
- **In-app navigation:** Client-side route changes to About/Privacy do not
  trigger `beforeunload`. The latest unsaved scene and its binary leases are
  therefore retained outside React while the detached write settles. A
  successful save releases the handoff; a failed save keeps it in memory until
  the next editor mounts, adopts the URLs, and retries. The loader first awaits
  any detached write, then checks for the retained scene **before opening
  IndexedDB again**: returning to the editor must work even while storage
  remains unavailable. Intermediate saves update the expected disk revision
  without clearing later dirty changes. The handoff does not survive process
  termination or a hard reload.
- **Recovery:** IndexedDB unavailable, malformed documents, or missing binary
  assets **block editor initialization** and offer Retry. They never cause
  an empty editor to auto-save over unread drafts. Once mounted, failed writes
  display a persistent retry action (further edits do not dismiss it);
  competing tab revisions display a non-overwriting conflict warning.
  Corrupt nested typography, decorations, stamp, logo, and signature data
  is rejected before rendering; empty `draft-asset:` IDs are also rejected
  as corruption. Supported legacy optional fields are kept.

## Implementation boundaries (R6)

The existing `src/editorDraftStore.ts` is the public entry point. Its original
exports and conflict error identity remain stable; callers and the direct
editor-route connection warmup use the same entry.

| Module under `src/editorDraft/` | Responsibility |
| --- | --- |
| `format.ts` | Storage keys, schema/record versions, types, conflict error. |
| `validation.ts` | Existing scene and stored-record validation, including legacy optional fields. |
| `assetRegistry.ts` | One shared Blob/URL registry, staged/history/save leases, hydration, asset references and serialization. |
| `navigation.ts` | One detached handoff, dirty snapshot, flush tracking and beforeunload guard; adoption coordinates with the registry. |
| `database.ts` | Connection warmup, authoritative reads, atomic optimistic-revision writes and post-commit legacy mirror. |
| `recovery.ts` | Legacy read/mirror and revision-matched metadata checkpoint. |

The entry-point loader selects a source in the existing order: wait for
the captured detached flush if present, re-read the current handoff, then
read IndexedDB, apply a matching checkpoint, or fall back to legacy only
when no authoritative record exists. Only a selected persisted scene
hydrates its assets. The ordinary load path has no additional asynchronous
handoff boundary. The database save retains its original synchronous pin
before the first await, one transaction over documents and assets, and
finally releases the pin. A newly mounted editor transfers staging
ownership before releasing a recovered navigation lease; partial adoption
never releases the handoff.

No storage migration, new persistence engine, dependency, or UI change
is part of this decomposition. The tests for asset leases, warm connections
and validation continue to exercise the original public entry point.
Additional asset regressions cover complete multi-image adoption and
re-reading the latest retained scene after a detached flush.

## Limits and known constraints

- IndexedDB durability ultimately depends on the browser and storage quota.
  Browser profile deletion, private browsing eviction, or forced termination
  may remove data. Export an image or back up projects before clearing storage.
- Very large images may hit browser storage quota; save failures are visible,
  not silently discarded.
- In-progress image saves cannot be guaranteed to complete during tab
  termination. The `beforeunload` warning is intentional in this case.
- The single metadata-only emergency checkpoint is not a multi-device sync
  mechanism. Interleaved edits from different tabs are not auto-merged.
  A revision conflict must be resolved by the user without overwriting data.
- This phase preserves the existing single-draft behavior. It is **not**
  multi-document or per-account persistence.

## Local validation

Run against the newest main before opening/merging:

```sh
npm ci
npm run typecheck
npm run lint
npm run test:unit
npx playwright test tests/e2e/editor-draft-safety.spec.ts
npx playwright test tests/e2e/editor-route-draft-safety.spec.ts
npx playwright test tests/e2e/editor-smoke.spec.ts
npm run build
```

Then manually check in desktop Chromium and iPhone Safari:

1. Create a poem with an uploaded background and a Logo; wait for the save.
   Refresh; both images, poem text, and layout must return unchanged.
2. Change to a built-in image template; refresh; its original URL, crop, and
   source attribution must still be correct.
3. Edit text and immediately refresh. A small metadata-only checkpoint should
   recover the change; a binary asset write may require confirming the leave
   warning and waiting for save.
4. Block IndexedDB before load. Confirm recovery UI appears and no default
   document gets written.
5. Block writes after editing. Confirm Retry is visible, then restore access
   and retry; the saved image and poem should remain current.
6. Open a second tab with an unchanged persisted scene: its revision must not
   increase. Then write in the first and edit a stale tab. Confirm conflict is
   displayed and the first save is intact.
7. Test restoration of a legacy draft containing a template background, plus
   malformed nested stamp/logo data, a corrupt stored record, and a missing
   asset; never overwrite these on read failure.
8. For restored uploaded background and logo assets, confirm actual image
   decoding succeeds, not just that CSS/img attributes contain a blob URL.
9. Change an artwork, block IndexedDB writes, and trigger pagehide. Check the
   emergency metadata checkpoint restores the edit against the previously
   committed revision; an asynchronous pagehide write must not mask failure.

**No deployed storage migrations:** This is a new browser-side IndexedDB.
It does not change D1 migrations, R2 buckets, share links, or the Worker.

## Review follow-up: ownership and signature rendering

- The gap between `URL.createObjectURL` and React effect commit is now an
  explicit **staged** asset state. An unrelated save completing within that
  gap cannot evict the new upload or restored image. Each staging reference is
  transferred to editor/history ownership on commit, or discarded if the
  upload is superseded or the editor is destroyed. Writes hold independent
  leases until settled.
- Signature canvas overlays own their font readiness. Each overlay requests
  the signature stylesheet and exact font face before its final redraw, even
  when the signature came from persisted state or undo. Async redraw is
  cancelled when that overlay unmounts. The canvas export path independently
  prepares signature fonts.
- Local regression coverage includes a staged-upload-vs-old-save race,
  abandoned uploads, and rehydration of a saved signature without pressing
  the Add Signature button. For the latter, browsers without network access
  may paint fallback glyphs while the font stylesheet is blocked.

## SPA navigation / missing-asset follow-up tests

1. Commit a document with an image, block IndexedDB writes, edit the artwork,
   then navigate to `/about` **without a full reload**. The detached save
   fails, yet returning to `/` restores the in-memory text and decodable
   image. Restore IndexedDB and confirm a new revision persists. Closing the
   tab while binary writes fail is not protected by this in-memory handoff.
2. Upload a background, select Solid or Paper, save and reload. Switching
   back to Image must restore the hidden image: keeping the source URL in
   editor state also lets its asset lease be adopted and eventually released.
3. Corrupt a saved background or logo URL to exactly `draft-asset:` with no
   identifier. The editor must refuse to mount and must not write over the
   invalid record.
