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

The public pricing page leads with a free account / InkPoem Creator comparison: private editable projects (5 / 50), private storage (50 / 500 MB), public share count (10 / 100) and public storage (25 / 250 MB), cloud templates (50 / 200) and normal retained versions (1 / 5, including current). Any eligible one-time credit purchase unlocks or renews 12 months of Creator; remaining credits are independent. There is no subscription, automatic renewal, package price change or requirement to use AI generation. Existing over-limit works are retained. Direct image export/copy/share remain free. The page reads only public package prices and the anonymous share policy status; while enforcement is unavailable/off, it labels the public quota rollout. All eight locales and initial English metadata describe storage and sharing. No protected account request is made by pricing.

R3-E2-A adds public links to the proposed Terms (`/terms`) and Privacy
(`/privacy`) pages. They clarify one-time payments, independently derived
Creator entitlements, credit usage, retained content and unresolved
refund/credit policy without changing checkout, pricing or entitlements.
Owner approval and an explicit formal effective date are required before
legal adoption; see [legal release review](legal-release-review.md).
