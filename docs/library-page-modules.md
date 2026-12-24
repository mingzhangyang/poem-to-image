# Library page modules (R3)

The Library route keeps its existing lazy boundary and account-keyed source
lifecycle. The following modules are internal to that route:

- `pages/LibraryPage.tsx`: metadata, top bar and authentication boundary.
- `pages/library/LocalLibrary.tsx`: works kept in this browser (`?tab=local`,
  shown signed in or not); see [local works library](local-works-library.md).
- `pages/library/LibrarySources.tsx`: anonymous and signed-in source
  composition, shared in-flight local reader, ownership reconciliation,
  pagination, claim/recovery prompts and mutation callbacks.
- `pages/library/libraryCollectionModel.ts`: typed collection projection.
  Account pages can appear before local ownership completes. Known account
  IDs deduplicate browser records, except during an in-flight claim until
  the claimed record appears in the visible account results.
- `pages/library/LibraryLayout.tsx`: stable route shell with heading, alerts,
  loading, empty/not-found and detail/collection branches.
- `pages/library/useLibraryNavigation.ts`: grid/list preference, per-history
  entry scroll and focus restoration, and return after successful removal.
  Keep it mounted across collection/detail navigation, under the same
  account key. Do not put this state inside either individual view.
- `pages/library/LibraryCollection.tsx`: view controls, grouped rows, paging
  footer and thumbnail priority/fallback; original artwork is not fetched
  in place of a confirmed thumbnail.
- `pages/library/LibraryDetail.tsx`: separate account and browser artwork
  details, full-size image lookup, link/copy actions, gallery/claim actions
  and revocation confirmation. Detail identity remains keyed by kind and ID.
- `pages/library/libraryDisplay.ts`: shared local status, date and link
  presentation.

No change to account/share hooks, Worker API, routes, storage keys,
request scheduling, CSS or thumbnail loading priorities is intended.
Private removal keys remain accessible only in the existing explicit
recovery controls. The page still uses one shared local reader per signed-in
account and restores history position before paint.

## Verification

Run `npm run verify` and the existing browser regressions:

```sh
npx playwright test tests/e2e/library-page.spec.ts tests/e2e/share-links.spec.ts tests/e2e/publish-dialog-lazy-loading.spec.ts
```

New model tests cover early account display, cross-page deduplication,
claim transitions, account-list failure and standalone artwork detail.
The existing Library browser suite covers slow ownership reconciliation,
thumbnail priority, detail lookup failures, delayed pagination/mutations,
grid/list preference, scroll/focus restoration, local claims and removal.

## Artwork removal

Both collection layouts and detail pages use the same removal actions. Permanent deletion invokes the existing authorized DELETE endpoint, then retires local credentials. Browser-only items also offer explicit local removal without a network call; the confirmation warns that a live share may remain accessible and that its private key may be lost. A forgotten record retains only an ID-only tombstone with blank metadata and credentials to prevent legacy migration and late callbacks from recreating it. Gallery withdrawal remains a distinct action that preserves the artwork and link.
