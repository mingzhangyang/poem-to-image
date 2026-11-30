# Sharing modules (R5)

This refactor separates the existing share protocol without changing its
routes, response contracts, persistence, permissions, or rendering.

## Worker

`worker/shares.ts` retains all existing exports. Internal modules import
each other directly, not the public barrel.

- `shares/common.ts`: availability, validated origin, identifier, token hash,
  public path and not-found response.
- `shares/records.ts`: live-public versus reservation/ownership row lookups.
  Do not use public metadata as proof of ownership.
- `shares/uploadValidation.ts`: existing request and image constraints.
- `shares/publish.ts`: the complete publication transaction across D1
  reservation, unique R2 attempt keys, conditional D1 finalization, replay
  and ambiguous-write reconciliation.
- `shares/recovery.ts`: authenticated read-only recovery confirmation.
- `shares/revoke.ts`: capability-checked cancellation, durable tombstone and
  post-revocation reread before deleting assets.
- `shares/cleanup.ts`: shared deterministic derivative key, asset deletion,
  bounded revocation and orphan-attempt reconciliation.
- `shares/publicRead.ts`: live public metadata, GET/HEAD assets, thumbnail
  fallback, crawler HTML/JSON-LD and security headers.
- `shares/readiness.ts`: read-only schema/R2/report preflight.

Do not split the publication workflow into independently committed
operations. D1 owns the canonical image keys; a lost finalization response
must never lead to deleting a potentially canonical object. R2 attempt keys
are unique and recorded before PUT; cleanup only removes noncanonical
attempts. Revoke establishes the D1 tombstone before R2 cleanup.

## Editor dialog

`src/sharing/PublishDialog.tsx` remains the same lazy-loaded entry.
`usePublishDialogController.ts` owns the dialog state and lifecycle, one
in-flight gate, credential recovery, account intent and stale-result
tickets. It also owns the existing dialog accessibility and local share
hook. The four presentation components under `sharing/dialog/` handle
options, the library, unresolved recovery and the confirmed result.
They do not duplicate publication state or make new network requests.
The original `publishArtwork.ts`, local IndexedDB share library and account
share hooks remain unchanged. The dialog stays mounted when closed as
before; closing or starting a new publication invalidates old account
outcome notices. An uncertain publication retries the original account
intent and credentials, and a confirmed server revoke precedes removal
of the local key.

See [Shareable artwork links](shareable-artwork-links.md) for the protocol.

## Verification

Run `npm run verify` and the existing browser regressions:

```sh
npx playwright test tests/e2e/share-links.spec.ts tests/e2e/publish-dialog-recovery.spec.ts tests/e2e/publish-dialog-lazy-loading.spec.ts tests/e2e/library-page.spec.ts tests/e2e/public-gallery.spec.ts
```

Retain all D1/R2 runtime tests in `shares.test.ts` and `gallery.test.ts`.
New module-boundary tests cover facade identity and the original validation
and deterministic key rules. No production bindings or migrations are
required for these tests.
