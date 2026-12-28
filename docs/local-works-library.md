# Local works library

Every artwork a person creates is kept in their browser, with no limit set by
InkPoem. Quotas apply only to cloud works (signed in) and public links, which
have their own storage and limits. The works page shows the three places as
tabs: **On this device** (`/library?tab=local`), **Cloud works**
(`/library?tab=private`, signed in) and **Public links** (`/library`).

## Storage

- **Database:** IndexedDB `inkpoem-local-works`, version 1, separate from the
  draft database so the draft's schema and its tests are unchanged.
  - `works/<id>`: `{ version: 1, id, createdAt, updatedAt, scene, assetIds, bytes, cloud, draftRevision }`.
    `scene` is the artwork with `draft-asset:<assetId>` references; editor
    session fields (`work`, `localWorkId`) are not part of it.
    `cloud` is the draft's cloud binding (account, project, base revision and
    whether the cloud has this exact scene). It sits beside the artwork, so an
    exported file carries no account details. `draftRevision` is the draft
    revision the copy was made from.
  - `assets/[<id>, <assetId>]`: the image Blobs of one work.
- **Mirror of the draft:** the editor still edits one draft in
  `inkpoem-editor-drafts` (see [draft persistence](draft-persistence-safety.md)).
  The draft scene carries `localWorkId`. After each successful draft save,
  `saveEditorDraft` writes the whole work under that ID. The draft remains the
  authoritative copy, and a failed mirror does not fail the save.
- **Concurrent saves:** the library checks the revision for that work inside
  the same read/write transaction that replaces the scene, cloud binding and
  blobs. Older revisions fail, equal revisions leave timestamps and content
  unchanged. Imports without a revision can only create a fresh ID. A later
  draft can update an imported work and keeps its original creation date.
- **Catching up:** two databases cannot share a transaction, so a tab closed
  between the two writes, or a refused write, leaves the copy behind.
  `syncDraftToLibrary` (`localWorks/draftSync.ts`) compares `draftRevision` with
  the stored draft and copies it again when they differ. It runs when the local
  tab opens and before another work replaces the current one. A change of
  work during the repair, a conflicting copy or a deleted ID cannot confirm
  that the draft is safe to replace. Repair only covers the current draft.
- **Untouched scenes:** a blank new artwork or the first-visit example gets no
  card until it is edited (`localWorks/untouched.ts`). If there is no work
  yet, a `{ kind: 'untouched', draftRevision }` marker at its key prevents
  a delayed first edit from undoing a later reset to blank. A newer edit
  replaces this marker.
- **Stable ID:** a save uses the editor's `localWorkId`, else the stored
  draft's, else a new one. So an editor that loaded a draft written before this
  change gets an ID on its first save and keeps it.
- **Migration:** `syncDraftToLibrary` also gives an older draft its ID, without
  changing its revision, and copies it in once.

## Switching works

Starting a new artwork, or opening a cloud work or a local work, replaces the
editor's scene. Every entry point first awaits `prepareSwitch`:

- `keepCurrentWork` saves the draft and brings its library copy level. A scene
  that was not edited, or that the cloud has in full, needs no copy.
- If the browser refuses to store an edited work, `UnkeptWorkDialog` asks: try
  again, save it as a file, discard the edits, or stay. Nothing is replaced
  until the person chooses.

`restoreCloudDocument` then switches `localWorkId`:

- **New artwork, or a historical cloud version:** a new ID, with no cloud link.
- **Local work:** its own ID and its cloud link. Saving updates the same cloud
  project. A copy with edits the cloud does not have is not shown as saved, and
  if the project moved on, the usual conflict dialog appears.
- **Cloud work:** `chooseLocalCopy` looks for local works linked to the project
  in the same account. A copy the cloud has in full is replaced, so one project
  keeps one local work. A copy with edits that were never uploaded is left as a
  separate work, the opened version gets a new ID, and a message says so.

## Library actions

- **Continue editing:** an in-memory, one-shot nonce in router state hands the
  work ID to the editor (`localWorks/navigation.ts`), like the cloud handoff.
  The work already open in the editor just navigates back.
- **New artwork:** the same handoff with `{ kind: 'new' }`.
- **Save as file / Open file:** files use the cloud project bundle format
  (`.inkpoem`), with the same size, image-type and image checks. Chrome and
  Edge on a computer show a save dialog (File System Access); other browsers
  download the file. An opened file becomes a new local work.
- **Delete from this device:** the page checks the current draft again at
  confirmation. The library transaction checks the card's revision, removes
  the assets and replaces the work with the string `deleted` at its original
  key. This retains no scene, cloud details or images. The ID is never reused.
  Markers stay until site data is cleared because a suspended tab can resume
  at any time. Neither kind of marker appears in lists or cloud lookups.
  If opening a work races with deletion across databases and deletion wins,
  the draft remains recoverable, but copying it back to that ID fails. The
  existing switch dialog offers file export for unsaved edits.

## Limits and risks

- The browser's own quota still applies. The tab shows `navigator.storage.estimate()`
  and asks for persistent storage once works exist.
- Browsers can clear site data (Safari after 7 days without a visit). The tab
  says so and points to saving a file or a cloud copy.
- Private browsing may refuse IndexedDB; the tab then says works cannot be kept.
- Cards show the built-in background, or the first line on the artwork's own
  paper, gradient or colour, not a rendered preview. An uploaded background is
  not shown.
- Signing out does not remove local copies of cloud works, so anyone using this
  browser can open them.
