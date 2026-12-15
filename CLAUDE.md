# SnapSteal — project context for Claude Code

SnapSteal (formerly SnapFit): snap or upload a photo of an outfit, the app tags each garment and gives shop searches for the best match, cheaper lookalikes and pre-loved options. Owner: Kips (kipergil). Countries: UK and Türkiye.

## Live
- Production: https://www.snapsteal.xyz (apex and snapsteal.vercel.app redirect to www via Vercel domain / vercel.json; Vercel project `snap-fit`, team `kipergils-projects`, auto-deploys on push to `main`)
- Also published as a claude.ai artifact (same `index.html`; uses the claude.ai runtime for AI + storage there)

## Architecture
- Brand: **SnapSteal**. Logo is "Snap" + a ticker that rolls between "Steal" and "Style" (CSS-only, paused under reduced motion). Internal ids keep the old name on purpose: `snapfit:*` localStorage keys, `SNAPFIT_MODEL` env, repo `snap-fit`, Vercel project `snap-fit`.
- `index.html` — the whole app: vanilla JS, no build step, no dependencies. Fonts from Google Fonts.
  - Views: Scan, Saved, History, Settings (bottom tabs on mobile, top tabs ≥900px). Item detail is a bottom sheet (mobile) / right drawer (desktop).
  - Take a photo: phones use the native camera (`<input capture>`); on desktop (no coarse pointer) `Cam` opens a `<dialog>` with a `getUserMedia` preview and shutter (switch camera when there are several). Blocked or missing camera shows the reason and "Upload instead".
  - AI: on claude.ai uses `claude.use('sample')`; elsewhere POSTs `{kind, region, dept, image, scanId}` to `/api/scan` and the server builds the prompt. Prompts: `scanPrompt()` (whole outfit → JSON items with boxes, faces, quality) and `onePrompt()` (single drawn crop); the hosted copies are in `shared/prompts.ts` — keep both in step.
  - Storage: claude.ai `db` per-user docs when available; on the hosted site the SnapSteal account (`/api`, Directus) when signed in; else `localStorage` (`snapfit:*` keys). Faces are pixelated before a scan is saved to history.
  - Shops: `R.uk.shops` / `R.tr.shops` — 25 each. Each shop: `id, n (name), grp, u (URL template with {q}, or 'site:domain' → Google site search), price(min,max) URL suffix, asc (cheapest-first suffix), cheap, def (on by default), tiers`. Tiers: `best` / `less` / `used`.
  - Settings: country, department, min/max price slider (per country), shop on/off toggles (per country).
  - Shopping intent (`event`/`thrift`/`resell`/`browse`): asked once in a card after the first live scan, changeable in Settings. `snapfit:intent` locally ('skip' = dismissed), `snapsteal_users.intent` when signed in (the account wins). Thrift/resell put the Pre-loved tier first. First-touch `utm_source`/`utm_campaign` are kept in `snapfit:utm` and copied to the account once. Every event carries `intent` + `utm_source` for KPI splits.
  - Out of scans (402): `openPaywall()` shows their waiting photo, one lead offer and the other as a second choice: thrift/resell lead with Plus, other intents with the Pass, unknown intent by the A/B `snapfit:variant` (`pass`|`plus`, sent on every event). First Plus subscription gets a `PLUS_TRIAL_DAYS` (3) free trial (`trial_used_at`, `trialAvailable`). "Not now" keeps the photo; the scan tab shows "Unlock · 1 scan waiting". Events: `paywall_view`, `paywall_dismiss`, `limit_hit`, `checkout_start`.
  - Showing value: under scan results a strip says how many of their switched-on shops each piece is searched in. Settings has "Your SnapSteal this month" (scans, shop searches, saved, most-visited shop): signed in from `GET /api/me/stats` (Directus aggregates, cached 10 min per user), guests from local history plus a `snapfit:stats` shop-click counter.
  - Paid perks (`isPaidPlan`: pass/basic/premium): **deep scan** (`SNAPFIT_EFFORT_PAID`=medium, `SNAPFIT_MAX_TOKENS_PAID`=12000, optional `SNAPFIT_DEEP_MODEL`; `/api/scan` returns `deep`, logged on `snapsteal_ai_calls.deep`), 3 "add item" per photo (Free `ITEM_CALLS_FREE`=1), full history and unlimited saved. Free keeps `FREE_HISTORY_DAYS`=7 of history (older scans kept but hidden; `/api/scans` returns `hiddenCount`, History shows "N older scans · Unlock") and `FREE_SAVED_LIMIT`=20 saved (402 `{needs:'upgrade', perk}`). Free results show "✨ Run a deep scan", which opens the paywall (`openPaywall('deep')`) and rescans after upgrading.
  - Occasion lists ("Sarah's wedding", "Ibiza"): Saved tab has list chips (All, each list, + New list); a filtered list can be copied as text or deleted (pieces stay saved). Saving while a list is selected puts the piece in it; the item detail has a list picker. Stored as `lists` (local `snapfit:lists`, account `snapsteal_lists` + `snapsteal_saved_items.list` = list client id). Free gets `FREE_LIST_LIMIT`=1 (402 `{needs:'upgrade', perk:'lists'}`), paid unlimited.
  - Real products (roadmap #1, P0 built): when `/api/config` says `catalogue`, the item sheet shows "In stock now" product cards (Best match / For less; not Pre-loved) above the shop links, from `POST /api/match {region, dept, min, max, item}`. Cards link to `GET /api/go/:id?s&i&t`, which logs a click and 302s to the affiliate link with the click id as Awin `clickref`. Events `product_view`, `product_click` (`shop` = `p:<productId>`). Disclosure line under the cards.
  - Search query is built client-side from refine chips (brand, colour, material, fit, keywords + noun); department words and attribute language follow the country (Turkish for TR).
- Backend (TypeScript, ESM, patterns copied from github.com/kipergil/pintogather):
  - `api/index.ts` → `server/app.ts`: one Express app behind one Vercel function; `vercel.json` rewrites `/api/(.*)` to it. Local: `npm run dev` (serves `index.html` too).
  - `server/config.ts`: every env var, zod-parsed. Credentials are optional at boot; missing ones switch the feature off. See `.env.example`.
  - `server/clerkAuth.ts`: `@clerk/express` middleware + JIT user upsert. Browser sends `Authorization: Bearer <Clerk session token>`. Without Clerk keys everyone is a guest and **no limits are enforced** (calls are still logged).
  - `server/services/`: `users` (snapsteal_users), `usage` (quota from snapsteal_ai_calls: reserve `pending` → settle ok/empty/failed; failed doesn't count), `history` (scans + items + saved, keyed by the browser's `client_id`), `events` (KPIs).
  - `server/webhooks/`: Clerk (user sync) and Stripe (`subscription-sync.ts` → `plan`). Both verify signatures over the raw body.
  - Routes: `GET /api/config`, `GET|PATCH|DELETE /api/me`, `GET /api/me/stats`, `POST /api/scan` `{kind:'outfit'|'item', region, dept, image, scanId}` (prompts are server-side in `shared/prompts.ts`; 402 `{quota, needs:'signin'|'upgrade'|'wait'}` when out), `GET|PUT|DELETE /api/scans[/:id]`, `GET /api/saved`, `PUT|DELETE /api/saved/:id`, `GET /api/lists`, `PUT|DELETE /api/lists/:id`, `POST /api/events`, `POST /api/billing/checkout {plan:'pass'|'basic'|'premium', interval:'month'|'year'}`, `POST /api/billing/portal`.
  - `shared/`: enums, plans/limits, quota and time maths, prompts, Directus row types. Used by the server and the `directus/` tooling.
- Plans: Guest 2 scans total (+10/IP/day), Free 3/day, **7-day Pass** £1.99/₺69 one-off (25/day while `snapsteal_users.pass_until` is in the future; buying again adds days; Stripe Checkout `mode: payment`, granted by the webhook once per session via `pass_session_id`), **Plus** (internal id `basic`) £3.99/mo or £29.99/yr, 10/day. Premium (£5.99, 10/hour) still works for anyone on it but is hidden. `effectivePlan()` in `shared/plans.ts` gives the plan whose limits apply ("pass" while a Pass runs, except for Premium). Daily = local midnight (London/Istanbul); hourly = rolling 60 min. "Add item" calls are free, 3 per scan. All limits overridable by env. TRY display prices in `shared/plans.ts` are placeholders. `BILLING_MOCK=true` (on in Vercel for now) makes checkout approve at once with no payment: any plan, including back to Free; the subscription id is `mock_<userId>` (`server/lib/mock-billing.ts`), the app shows a Test badge. Reset those rows before real Stripe goes live.
- Affiliate catalogue (`catalogue/`): its **own Postgres** (`CATALOGUE_DATABASE_URL`, not Directus) with `products` (full-text `search` column), `price_history`, `clicks`, `feed_runs` (`catalogue/schema.sql`, `npm run catalogue:migrate`). `npm run catalogue:ingest` streams Awin CSV feeds from `AWIN_FEEDS` ("<uk|tr> <url>" per line, gzip auto-detected), normalises rows (`shared/catalogue.ts`: category/gender words in English and Turkish, prices, stock), upserts by (network, merchant, sku), logs price changes and marks products missing from a merchant's feed out of stock. Nightly via `.github/workflows/catalogue-ingest.yml` (repo secrets `CATALOGUE_DATABASE_URL`, `AWIN_FEEDS`). Matching (P0) = Postgres full-text OR query filtered by country/currency/category/gender/price/in stock, re-ranked on Claude's attributes (`rankMatches`: best = one per merchant first; less = ≤60% of the median best price). P1 = image embeddings (pgvector) and conversion postbacks. Tests: `TEST_CATALOGUE_URL=postgres://… npm test` also runs the real-DB ingest test.
- Directus (shared instance, also used by other projects): SnapSteal only uses its own `snapsteal_*` collections (users, scans, scan_items, saved_items, lists, ai_calls, events) via the "SnapSteal Service" role's static token. Never touch `directus_users` or other projects' collections. Schema lives in `directus/` (`npm run schema:plan|schema:apply|permissions:apply`, admin creds in gitignored `directus/.env`); create-only and idempotent, except that dropdown fields get missing choices appended (never removed).
- Hosted client: guests keep data in localStorage + a random `snapfit:guest` id (`X-Guest-Id`, hashed server-side). Signed in, `Store.api` reads/writes the account; local data is imported once. Clerk JS (Core 3: `clerk-js@6` + `@clerk/ui@1`, passed to `Clerk.load({ui:{ClerkUI}})`) is loaded from the publishable key's frontend API. claude.ai mode is unchanged.

## Known gaps / risks
- Premium (10/hour) has a worst case far above £5.99 of model cost; Basic's worst case is close to revenue. Watch `snapsteal_ai_calls` tokens and tune limits by env.
- Clerk production instance must use the snapsteal.xyz domain (frontend API clerk.www.snapsteal.xyz); `*.vercel.app` hosts work with development keys only.
- Many shop links are Google `site:` searches; links are searches, not matched products; no prices shown.
- Env vars for previews must be set separately from Production.

## Workflow
- Branch → PR → squash merge into `main` → Vercel deploys. Commit messages end with Co-Authored-By trailer.
- `npm install --legacy-peer-deps` (vitest peer quirk), `npm run ci` (tsc + vitest), `npm run dev` with a `.env`.
- Never commit `.env` / `directus/.env`.

## Roadmap ideas (agreed direction, not yet built)
1. Real products + prices via affiliate product feeds (Awin, Rakuten, Amazon Associates, Trendyol/Hepsiburada affiliate) with image-embedding matching (e.g. FashionCLIP + vector search). Highest priority. **P0 (Awin feeds, text matching, click tracking) is built**; next: P1 embeddings + postbacks, TR feeds, eBay for pre-loved.
2. Price-drop / back-in-stock alerts on saved items.
3. "Shop the look under £X" total-budget outfit builder.
4. Size memory per brand.
5. Wardrobe matching ("you already own similar").
6. Share-sheet import from Instagram/TikTok/Pinterest (needs PWA/native share target).
7. Pre-loved-first toggle with savings/CO₂ note.
8. Shared boards; later virtual try-on.

Commercial: affiliate commission (core), sponsored placements (labelled), SnapSteal Plus subscription, retailer "shop the look" API/white-label, creator rev-share links, anonymised trend reports, resale referral partnerships.
