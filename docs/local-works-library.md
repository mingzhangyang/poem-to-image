# Local works library

Every artwork a person creates is kept in their browser, with no limit set by
InkPoem. Quotas apply only to cloud works (signed in) and public links, which
have their own storage and limits. The works page shows the three places as
tabs: **On this device** (`/library?tab=local`), **Cloud works**
(`/library?tab=private`, signed in) and **Public links** (`/library`).

## Storage

- **Database:** IndexedDB `inkpoem-local-works`, version 1, separate from the
  draft database so the draft's schema and its tests are unchanged.
  - `works/<id>`: `{ version: 1, id, createdAt, updatedAt, scene, assetIds, bytes }`.
    `scene` is the artwork with `draft-asset:<assetId>` references; editor
    session fields (`work`, `localWorkId`) are not stored.
  - `assets/[<id>, <assetId>]`: the image Blobs of one work.
- **Mirror of the draft:** the editor still edits one draft in
  `inkpoem-editor-drafts` (see [draft persistence](draft-persistence-safety.md)).
  The draft scene carries `localWorkId`. After each successful draft save,
  `saveEditorDraft` writes the whole work under that ID. The draft remains the
  authoritative copy: a failed mirror is ignored and retried by the next save.
- **Stable ID:** a save uses the editor's `localWorkId`, else the stored
  draft's, else a new one. So an editor that loaded a draft written before this
  change gets an ID on its first save and keeps it.
- **New boundaries:** starting a new artwork, or opening a cloud work or a
  local work, first flushes the current scene, then switches `localWorkId`
  (`cloud-<projectId>` for a cloud work, so reopening it updates one local copy).
- **Migration:** opening the local tab calls `ensureDraftInLibrary`, which gives
  an older draft its ID without changing its revision and copies it in once.

## Library actions

- **Continue editing:** an in-memory, one-shot nonce in router state hands the
  work ID to the editor (`localWorks/navigation.ts`), like the cloud handoff.
  The work already open in the editor just navigates back.
- **New artwork:** the same handoff with `{ kind: 'new' }`.
- **Save as file / Open file:** files use the cloud project bundle format
  (`.inkpoem`), with the same size, image-type and image checks. Chrome and
  Edge on a computer show a save dialog (File System Access); other browsers
  download the file. An opened file becomes a new local work.
- **Delete from this device:** removes the work and its assets. The work open
  in the editor cannot be deleted, because its next save would recreate it.

## Limits and risks

- The browser's own quota still applies. The tab shows `navigator.storage.estimate()`
  and asks for persistent storage once works exist.
- Browsers can clear site data (Safari after 7 days without a visit). The tab
  says so and points to saving a file or a cloud copy.
- Private browsing may refuse IndexedDB; the tab then says works cannot be kept.
- Cards show the built-in background or the background colour and first line,
  not a rendered preview.
