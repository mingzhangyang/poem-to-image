# InkPoem

**解决AI生成图片的文字难题：精美图像，精准文字控制**

AI生成的图片虽然精美，但文字经常出错？InkPoem让您从诗歌创建美丽图像，同时提供完全可定制的背景、排版和AI艺术，确保文字完美无误。

Turn poems into AI-generated images with precise text control. Built with React + Vite, deployed on Cloudflare Workers with a D1-backed credit billing system.

## Features

- **Public read-only artwork links**: publish immutable snapshot URLs such as `inkpoem.com/s/<id>`, with social preview, viewer download and a browser-local **My Shares** history backed by IndexedDB for link retrieval, removal-key backup, status checks and revocation. Uses D1 + a private R2 bucket; see [share setup & rollout instructions](docs/shareable-artwork-links.md).
- **Account-owned shares**: when a creator is signed in, each new share is tied to their account (and earlier anonymous shares from the same browser can be added), so they can list and remove their artworks on any device without a removal key. The default `/library` shared-artwork view offers a responsive card grid or compact list; each artwork opens an independent `/library/<id>` detail page with a large preview, link, gallery and removal actions. The collection also lists the shares this browser published, signed in or not, so they can be added to the account, checked or removed with the key saved in the browser.
- **Local works library**: every artwork is kept in the browser (IndexedDB) with no app limit, listed under `/library?tab=local`, and can be saved to or opened from an `.inkpoem` file. Quotas apply only to cloud works and public links. See [local works library](docs/local-works-library.md).
- **Private editable cloud projects (R2)**: signed-in users can explicitly save, open, or save a copy from the editor, and manage saved projects in `/library?tab=private` using the same grid/list preference. Continue editing asks before replacing the local draft; deletion is revision-checked and does not remove local drafts or published shares. Account and private Library show server-reported project and storage usage. Private previews are authenticated, not public share links. No automatic upload or sync.
- **Public gallery**: signed-in creators can opt in to show an eligible permanent share immediately at `/gallery`. Maintainers receive a notification and moderate after publication with `npm run gallery:review` (see the [operations runbook](docs/operations-runbook.md#public-gallery-review)); visitors can report any shared artwork. Held or rejected works cannot bypass moderation.
- **Ornaments** (in the Decorations & Elements panel) can be filtered by mood, snapped into place, and layered above or below the poem. Canvas padding only keeps text off the paper edge: ornaments can be dragged or snapped into it, and uploaded logos dragged into it, up to the canvas edge. Uploaded logos keep their aspect ratio within their size in both the preview and the export. PNG export uses the original artwork at the selected export scale.
- **手写 mode (personal brush handwriting)**: pick "个性手写" as the poem font, in one of eight calligraphy styles (书风), and every Chinese character is written by brush with the [hanzi](https://github.com/mingzhangyang/hanzi) module, so repeated characters differ slightly; the preview and the export draw the same writing. In vertical writing, 章法 composes the poem as one piece of calligraphy, with varied sizes, ink and spacing. See [handwriting mode](docs/handwriting-mode.md).
- AI image generation via Gemini and OpenAI
- Clerk authentication
- Stripe credit purchases
- Cloudflare D1 database for user credits and transaction history

### Adding an ornament

Place a transparent PNG or WebP of at least 1024 × 1024 pixels in `public/ornaments/`. Add a record to [the ornament manifest](src/ornaments/manifest.json) with a stable ID, Chinese and English names, category, mood tags, recommended anchor, scale and public file path. Reuse the category and mood values in the manifest; a new category or mood must also be added to [the gallery filters](src/ornaments/taxonomy.ts), which a unit test checks, with a translation key for its label in every locale under `src/i18n/locales/`. The scale is a fraction of the shorter side of the poem frame. Anchors use `tl`, `tr`, `bl`, `br` or `bc` for the four corners and bottom center. Use `ml` and `mr` to center a tall motif along the left or right edge. Vite generates 144-pixel gallery thumbnails during development and production builds. Then run `node scripts/ornament-content-bounds.mjs` to record each image's visible area as `content` in the manifest: the editor selects, drags and anchors that area rather than the transparent margin around it, so the artwork itself can reach the edge of the canvas. A unit test fails if `content` no longer matches the image.

## Credit Costs

| Model | Credits | Approx. API Cost |
|---|---|---|
| Gemini (Nano Banana 2, 1K) | 2 credits | ~$0.067/image output, plus text input and any text/thinking output |
| OpenAI (GPT Image 2.6 Flare, medium) | 1 credit | Token-based: image output $30/1M tokens + text input $5/1M tokens |

Provider prices are in USD and exclude infrastructure and payment-processing costs. OpenAI per-image cost depends on the requested size, quality, and billed tokens; consult the [image generation cost calculator](https://developers.openai.com/api/docs/guides/image-generation#calculating-costs) and response usage. See [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) and [OpenAI pricing](https://developers.openai.com/api/docs/pricing) for current rates.

## Credit Packages

The public [pricing page](https://inkpoem.com/pricing) explains free tools, one-time purchases, provider credit usage and generation failure handling. It reads package prices from the billing API; see [pricing implementation](docs/pricing.md). Creator R1 adds 12-month purchase-based benefits and 200 cloud templates (50 for free accounts). R2 implements private editable cloud projects with server-enforced account quotas; deployment requires the dedicated private R2 bucket and D1 migration 0011 described in [private cloud project setup](docs/private-cloud-projects.md). R3 adds private version history (Creator: latest five including current), explicit restore, deletion and detached historical opens from the private Library; migration 0012 is required. R3-C1 adds public-share account quotas and byte measurement (migration 0013). Production Wrangler config now enables the policy for quota-aware R3-C2 clients, subject to the R3-D release gates. Public shares remain separate from private storage. Commercial presentation changes (R4) remain separate; see the [Creator roadmap](docs/creator-entitlements-and-cloud-studio-plan.md).

| Package | Credits | Price |
|---|---|---|
| Starter | 20 | $1.99 |
| Pro | 54 | $4.99 |
| Plus | 112 | $9.99 |

## Run Locally

**Prerequisites:** Node.js 24 and a Cloudflare account with Wrangler access.

1. Install dependencies:
   ```
   npm install
   ```
2. Authenticate Wrangler:
   ```
   npx wrangler login
   ```
3. Create a local Worker env file:
   ```
   cp .dev.vars.example .dev.vars
   ```
4. Fill in `.dev.vars`:
   ```
   GEMINI_API_KEY=your_key_here
   OPENAI_API_KEY=your_key_here
   CLERK_SECRET_KEY=your_key_here
   CLERK_JWT_ISSUER=https://your-clerk-issuer
   CLERK_ALLOWED_AUTHORIZED_PARTIES=https://your-app-origin
   # Optional, only for a custom aud claim:
   CLERK_JWT_AUDIENCE=your-clerk-audience
   STRIPE_SECRET_KEY=your_key_here
   STRIPE_WEBHOOK_SECRET=your_key_here
   # Visitor reports on shared artworks; at least 32 characters (openssl rand -hex 32):
   SHARE_REPORT_SECRET=your_random_secret_here
   ```
5. Copy `.env.example` to `.env` for the frontend and set the public Clerk key:
   ```
   VITE_CLERK_PUBLISHABLE_KEY=your_publishable_key_here
   ```
6. Run the Worker API in one terminal:
   ```
   npm run dev:worker
   ```
7. Run the Vite frontend in another terminal:
   ```
   npm run dev
   ```

The Vite dev server proxies `/api/*` requests to the local Worker on port `8787`.

## Deploy

### First-time setup

1. Create a Clerk application and get your publishable key and secret key.
2. Create a Stripe account, get your secret key, and create products matching the package IDs in `worker/billing.ts`.
3. Create the D1 database:
   ```
   wrangler d1 create poem-to-image
   ```
4. Copy the `database_id` into `wrangler.jsonc`.
5. Apply the numbered database migrations:
   ```
   wrangler d1 migrations apply DB --remote --config wrangler.jsonc
   ```
6. Set Worker secrets:
   ```
   npx wrangler secret put CLERK_SECRET_KEY
   npx wrangler secret put STRIPE_SECRET_KEY
   npx wrangler secret put STRIPE_WEBHOOK_SECRET
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put OPENAI_API_KEY
   npx wrangler secret put SHARE_REPORT_SECRET   # openssl rand -hex 32
   ```
7. Set the Worker auth validation variables under `vars` in `wrangler.jsonc`. They must match your Clerk instance and frontend origins; without them every account route returns 503. Production already sets them for `inkpoem.com`:
   ```
   CLERK_JWT_ISSUER=https://your-clerk-issuer
   CLERK_ALLOWED_AUTHORIZED_PARTIES=https://your-app-origin
   # Optional, only if the session token has a custom aud claim
   # (a Dashboard variable is kept on deploy because keep_vars is true):
   CLERK_JWT_AUDIENCE=your-clerk-audience
   ```
8. Set the Stripe webhook endpoint to:
   ```
   https://<your-worker-domain>/api/billing/webhook/stripe
   ```

### Deploy

```
npm run verify
npm run audit:production
npm run deploy:dry-run
npm run deploy
```

Production uses `wrangler.jsonc`. Staging must be created from `wrangler.staging.example.jsonc` with a separate D1 database plus Clerk/Stripe test credentials; the real `wrangler.staging.jsonc` is intentionally ignored. See [docs/operations-runbook.md](docs/operations-runbook.md) for migration, recovery, reconciliation, rollback, and refund procedures.

## Verification

```sh
npm run typecheck
npm run lint
npm run test:unit
npm run test:worker
npm run test:e2e
npm run build
```

Worker tests run inside the Cloudflare Workers runtime against a real local D1 binding. The CI workflow also runs a Wrangler deployment dry run and the production dependency audit gate.

## Architecture

- React app built with Vite into `dist/`.
- A Cloudflare Worker serves static assets and exposes `/api/*` routes.
- API keys and billing logic run only inside the Worker — never shipped to the browser.
- Auth: Clerk JWT verified in the Worker via JWKS.
- Payments: Stripe Checkout with HMAC-SHA256 webhook verification (Web Crypto API).
- Database: Cloudflare D1 with numbered migrations for users, credits, orders, generation requests, custom templates, reconciliation events, and rate-limit buckets.
- Operations: structured request/billing logs, a 15-minute reconciliation schedule, and read-only diagnostic queries in `worker/queries/`.

R3-C2 presents private and public storage independently in Account and Library, uses authenticated publication and server-reported share entitlements, and places Creator storage/sharing benefits before AI credit packages on Pricing. See [staged sharing rollout](docs/shareable-artwork-links.md#r3-c2-quota-aware-client).

R3-C3 adds configurable site-wide and anonymous public share admission budgets, a pause switch, keyed IPv6-aware network limits and lightweight hourly capacity checks, daily full statistics and weekly operations email using the existing gallery recipient. Deploy the pre-0014 `RETURNING` compatibility fix before applying additive migrations 0014–0016 and rolling out the new Worker; production config explicitly enables weekly summary email, budget alert email and bounded weekly R2 inventory, and declares the existing network limits and alert thresholds. Actual activation requires an approved deployment; site-wide caps and emergency pause remain Dashboard-managed. To persistently disable weekly email, set SHARE_WEEKLY_SUMMARY_EMAIL=false in the production config and redeploy. See the [operations runbook](docs/operations-runbook.md#r3-c3-public-share-capacity-and-abuse-controls).

Customer support: the editor's desktop rail and mobile More menu include **Help & feedback**, and Account shows the copyable public email address even when signed out. The same `contact@inkpoem.com` mail link is used on About, Pricing and Privacy. No account, support API or automatic diagnostic upload is required.

R3-D release acceptance: [deployment gates and evidence checklist](docs/r3-release-acceptance.md). Run the read-only HTTP probe with `npm run release:check -- https://inkpoem.com on` after deploying the quota-enabled config (use `off` for a pre-activation or compatibility deployment); this cannot replace Cloudflare configuration and staging validation. R1–R3 code is merged; production sign-off remains separate.
