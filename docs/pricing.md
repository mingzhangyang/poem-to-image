# Public pricing and credit disclosures

`/pricing` is an unauthenticated, lazy-loaded page. It reads the same public
`GET /api/billing/packages` endpoint as Account; price and credit quantity
come from the server rather than localized strings. Both views reject invalid
package data and expose a retry action when the service is unavailable.
The current checkout contract is a one-time USD Stripe card payment.
Estimates of how many images a package can buy use the current editor
`CREDIT_COST` values and assume all credits are spent on one provider.

The page explains the free tools, paid AI generation, one-time purchases,
no automatic renewal, server-side credit restoration attempts on generation
failure, and that leaving the editor does not cancel an already accepted
request. It links to Account for authentication and actual checkout.
No credit expiration guarantee or cash-refund policy is asserted; contact
support for those questions until a policy is approved. Existing model
IDs, package prices, charging and Stripe/D1 fulfillment behavior are unchanged.

Creator R1 adds an authenticated account panel, separate from public pricing: any eligible one-time credit purchase unlocks or renews 12 months of Creator (200 rather than 50 cloud templates). Expiry is derived from the existing fulfilled order and verified ledger, independent of remaining credits. The account page shows the current template count and quota; subsequent stages also expose delivered private project, version and public sharing benefits. Refund/dispute event observation and human review are provided by R3-E1-C; no automatic financial adjustment policy is approved. See [Creator roadmap](creator-entitlements-and-cloud-studio-plan.md).

Entry points: About, Account (also signed out), editor Settings, AI background
controls and the onboarding pricing note. New editor navigation uses
`EditorRouteLink` to retain draft departure protection. All eight interface
locales include the disclosures; stale hard-coded onboarding prices are removed.

## Returning from Stripe Checkout

Stripe sends the customer back to the page that started checkout, with
`billing=success&session_id=<id>` or `billing=cancel`. Stripe replaces only the
literal `{CHECKOUT_SESSION_ID}` token, so `checkoutSuccessUrl`
(`worker/billing.ts`) appends it after the URL is encoded; do not set it through
`URL` or `URLSearchParams`, which percent-encode the braces.

Credits and Creator can be granted from three places, all through
`settlePaidSession`, which is exactly-once:

1. the `checkout.session.completed` webhook;
2. the account page, which polls `checkout-status` up to five times;
3. the hourly order sweep, for orders neither of those settled (see
   [Billing reconciliation](operations-runbook.md#billing-reconciliation)).

The account page then shows the outcome (`useCheckoutReturn`, `CheckoutNotice`,
`checkoutReturnCopy.ts`): payment received, not confirmed yet, held for manual
review, or canceled. The middle two show the Stripe session ID as the support
reference. "Not confirmed yet" promises automatic delivery within two hours,
which relies on the sweep: change that copy if the schedule changes. The return
parameters stay in the URL until the customer is signed in.

## Initial document metadata

`npm run build` generates `dist/pricing.html` from the built `dist/index.html`
so the entry script, stylesheet and preload references stay in sync. Cloudflare
Workers static assets serve that file at `/pricing` under the default HTML
handling rules; no Worker route or additional client bundle is needed. The
initial English title, description, canonical URL, and Open Graph/Twitter
metadata identify the pricing page even when scripts are disabled. The client
continues to localize page metadata; package prices still come from the API.
`npm run verify:build` checks the raw HTTP response through the local Wrangler
test harness, including the homepage and canonical redirects.

R3-C1 implements independent public-share count and byte quotas. Production Wrangler config now declares the policy enabled; actual enforcement still depends on deployment and the release gates. See [public sharing rollout](shareable-artwork-links.md#r3-c1-public-share-quotas-staged-rollout). AI credit pricing and private storage entitlements are unchanged.


## R3-C2: storage and sharing are Creator benefits

The public pricing page leads with a free account / InkPoem Creator comparison: private editable projects (5 / 50), private storage (50 MB / by package, see below), public share count (10 / 100) and public storage (25 / 250 MB), cloud templates (50 / 200) and normal retained versions (1 / 5, including current). Any eligible one-time credit purchase unlocks or renews 12 months of Creator; remaining credits are independent. There is no subscription, automatic renewal, package price change or requirement to use AI generation. Existing over-limit works are retained. Direct image export/copy/share remain free. The page reads only public package prices and the anonymous share policy status; while enforcement is unavailable/off, it labels the public quota rollout. All eight locales and initial English metadata describe storage and sharing. No protected account request is made by pricing.

R3-E2-A adds public links to the proposed Terms (`/terms`) and Privacy
(`/privacy`) pages. They clarify one-time payments, independently derived
Creator entitlements, credit usage, retained content and unresolved
refund/credit policy without changing checkout, pricing or entitlements.
Owner approval and an explicit formal effective date are required before
legal adoption; see [legal release review](legal-release-review.md).

## Private storage by package

Since 2026-12, private cloud storage differs by package; every other Creator
benefit (50 projects, 5 versions, sharing, 200 templates, 12 months) is the
same for all packages.

| Package | Price | Private cloud storage |
| --- | ---: | ---: |
| Free account | — | 50 MB |
| Starter | $1.99 | 250 MB |
| Pro | $4.99 | 500 MB |
| Plus | $9.99 | 1 GB |

- Each eligible purchase grants its package's storage for 12 months from
  fulfilment. With several purchases in their 12 months, the largest
  applies; when it lapses, the next largest still-active one applies.
  Creator expiry itself is unchanged (latest purchase + 12 months).
- The table lives in `src/creatorStorage.ts`, shared by the Worker
  (`CREATOR_PRIVATE_BYTES_SQL`, used by save admission, usage and the weekly
  report) and the pricing page. The tier is derived from `orders.package_id`;
  no migration or stored grant.
- There were no paying accounts when this shipped, so no earlier purchase
  needed a migration or grandfathered storage. If an account is over its
  limit (for example after its larger purchase lapses), nothing is deleted:
  works stay readable, and a save is admitted only if it frees at least as
  many bytes as it adds until usage is back under the limit.

## Creator first, credits second

Purchases are presented as Creator plans; AI credits are an included extra.
The billing model is unchanged (one-time Stripe payment per package; Creator
for 12 months; credits granted as before and usable after Creator ends).

- Pricing page: plan cards show price, "12 months of InkPoem Creator" and the
  plan's private storage first, then the included AI credits. AI per-generation
  costs sit in a separate section below the plans.
- Account page: plans are bought from the Creator benefits panel; the Credits
  panel shows only the balance and AI costs.
- Stripe Checkout and receipts name the item
  `InkPoem Creator <plan> — 12 months, <n> AI credits included`.
- The draft Terms (`termsCopy.ts`, all eight locales) describe Creator plans
  first and AI credits as an included extra (sections 1–3). Their wording
  still needs owner review before adoption, like the rest of the draft.
- Copy in all eight locales (`pricingCreatorCopy.ts`, `creatorCopy.ts`, and the
  `pricingIntro`, `pricingOneTime`, `pricingAccountAction` keys) and the static
  pricing page description follow this framing.
