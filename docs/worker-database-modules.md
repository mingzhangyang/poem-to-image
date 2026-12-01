# Worker database modules (R4)

`worker/db.ts` is the stable entry point for existing Worker handlers and
tests. Its public exports retain their names, signatures and error identities.
The actual operations live under `worker/db/`, grouped by business domain.

| Module | Responsibility |
| --- | --- |
| `accounts.ts` | Ensure user and credit account, read balance and succeeded transaction history. |
| `stripeOrders.ts` | Order snapshots, payment confirmation, reconciliation records and exactly-once fulfillment. |
| `generation.ts` | Reserve credits, finalize success, refund failure and typed generation errors. |
| `rateLimits.ts` | Fixed-window consumption and pruning expired buckets. |
| `operationalHealth.ts` | Read-only cross-domain reconciliation metrics. |
| `creatorEntitlements.ts` | Derive Creator expiry and cloud-template quota from verified fulfilled orders and their matching top-ups. |
| `customTemplates.ts` | User-scoped cloud template CRUD and atomic entitlement-aware creation quota. |
| `ids.ts` | Internal UUID helper shared by the domains that already used it. |

## Dependency direction and transaction boundaries

Stripe orders and generation depend directly on the account balance reader
and ID helper. Custom templates depend on the ID helper and the Creator entitlement query. Health and rate
limits have no domain-module dependencies. No domain module imports the
entry-point barrel.

The database schema, migrations, bindings and SQL are unchanged. Domain
modules own complete transactional workflows, even when their SQL spans
several tables. Do not split Stripe fulfillment into separate commits for
order, ledger and balance, or split generation reservation/finalization
into separate commits for request, ledger and balance. Preserve the batch
statement order, predicates, result checks, retry and error semantics.

Creator R1 replaces the separate count check and insert with one conditional SQL write using the same entitlement query as the account API. Reads are not quota-limited, so expired accounts retain access to every existing template. Creator needs no new D1 tables: eligibility is a projection of the transactional order and credit ledger. Private projects use a separate domain in `worker/privateProjects/` (not the shared-artworks persistence). See [R2-A storage](private-cloud-projects.md) for the reservation/CAS transaction and R2 reconciliation. Sharing and gallery persistence remain independent.

## Verification

Run `npm run verify` and the D1 runtime suite:

```sh
npm run test:worker
```

Keep the existing billing rollback, replay and concurrent fulfillment tests,
generation reservation/refund/concurrency tests, reconciliation checks,
routing and sharing tests. New `db-domains-d1.test.ts` covers the stable
entry point, account creation, transaction history, template ownership and
limit, and rate-limit bucket rollover. These are local test bindings and
require no production database access or migration.
