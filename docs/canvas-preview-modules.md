# Canvas preview modules (R2)

`src/components/CanvasPreview.tsx` composes the editor's preview without
owning the individual pointer, artwork or modal implementations.

- `preview/useViewportGestures.ts` owns viewport measurement, pointer capture,
  pan, pinch, wheel zoom, the one overlay cancellation registry, queued
  animation-frame zoom and Fit reset. Both the toolbar and artwork use this
  same instance. A second touch cancels active overlay edits before zooming.
- `preview/previewViewportMath.ts` owns the zoom constants, clamp and CSS-pixel
  pan bounds derived from fit scale and preview zoom.
- `preview/CanvasViewport.tsx` renders the pointer surface and artwork using
  the existing background/poem layers. It consumes the gesture instance and
  retains the exact unscaled artwork geometry and interaction provider.
- `preview/PreviewToolbar.tsx` owns the controls for history, zoom, Fit and
  the selected element. It receives commands, not independent zoom state.
- `preview/PreviewExportDialog.tsx` owns the desktop export trigger, modal,
  animation and existing focus trap. It delegates export actions and settings
  to the existing SidebarFooter and editor controller. Mobile export remains
  owned by the Sidebar.

This is a structural refactor only. No changes to editor document state,
drafts, share protocol, preview/export geometry, CSS classes, DOM hierarchy,
pointer event phase, zoom limits or export timing are intended. Keep the
R1 scene settlement coordinator as the single editor-level interaction gate.

## Verification

Run `npm run verify` and the focused browser regressions:

```sh
npx playwright test tests/e2e/editor-smoke.spec.ts tests/e2e/preview-pinch.spec.ts tests/e2e/preview-geometry.spec.ts tests/e2e/shared-editor-commands.spec.ts tests/e2e/share-links.spec.ts tests/e2e/publish-dialog-lazy-loading.spec.ts
```

The new viewport math unit tests cover fit scale, independent pan axes and
clamps. The editor smoke test covers toolbar-to-viewport Fit reset and
Escape/focus restoration in the desktop export dialog.
