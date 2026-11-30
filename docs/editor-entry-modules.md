# Editor entry modules (R1)

The editor route is assembled in `src/App.tsx`. Keep feature logic in its
existing domain modules rather than adding new protocols to the route.

- `editor/EditorDraftGate.tsx`: authoritative draft load and retry UI. The
  editor mounts only after a successful load. A cancelled load releases its
  restored object URLs, and the existing revision promotion rules remain in
  the route.
- `hooks/useEditorSession.ts`: composes the existing document state owners,
  commands, canonical document, history, persistence, template manager,
  background generation and export projection. This is not a new store or a
  second copy of document state.
- `hooks/useEditorController.ts`: transient selection and dialog state,
  UI actions and the existing sidebar/preview view-model adapter.
- `editor/sceneSettlement.ts` and `hooks/useSceneSettlement.ts`: one
  coordinator per mounted editor; active interactions defer export until
  the final interaction and two animation frames, preserving the existing
  timing contract.
- `sharing/publishArtwork.ts`: image snapshot publication, credentials,
  idempotent replay and ambiguous-response recovery; no React or dialog
  dependency. The dialog continues to own account linking and gallery
  submission after publication.

## Invariants

No changes to stored drafts, the share protocol or server routes, asset
ownership, template sync, UI behavior, or existing lazy dialog boundaries.
Do not bypass the shared editor document or change the persistence order.

## Verification

Run `npm run verify` and the existing browser regressions for the
boundaries moved in this change:

```sh
npx playwright test tests/e2e/editor-draft-safety.spec.ts tests/e2e/editor-route-draft-safety.spec.ts tests/e2e/shared-editor-commands.spec.ts tests/e2e/editor-smoke.spec.ts tests/e2e/share-links.spec.ts tests/e2e/publish-dialog-lazy-loading.spec.ts tests/e2e/preview-pinch.spec.ts
```

The scene settlement unit tests additionally cover idle export and overlapping
preview interactions with multiple pending waiters.
