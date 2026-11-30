# SnapSteal — project context for Claude Code

SnapSteal (formerly SnapFit): snap or upload a photo of an outfit, the app tags each garment and gives shop searches for the best match, cheaper lookalikes and pre-loved options. Owner: Kips (kipergil). Countries: UK and Türkiye.

## Live
- Production: https://snap-fit-delta.vercel.app (Vercel project `snap-fit`, team `kipergils-projects`, auto-deploys on push to `main`)
- Also published as a claude.ai artifact (same `index.html`; uses the claude.ai runtime for AI + storage there)

## Architecture
- Brand: **SnapSteal**. Logo is "Snap" + a ticker that rolls between "Steal" and "Style" (CSS-only, paused under reduced motion). Internal ids keep the old name on purpose: `snapfit:*` localStorage keys, `SNAPFIT_MODEL` env, repo `snap-fit`, Vercel project `snap-fit`.
- `index.html` — the whole app: vanilla JS, no build step, no dependencies. Fonts from Google Fonts.
  - Views: Scan, Saved, History, Settings (bottom tabs on mobile, top tabs ≥900px). Item detail is a bottom sheet (mobile) / right drawer (desktop).
  - AI: on claude.ai uses `claude.use('sample')`; elsewhere POSTs `{prompt, image(base64 jpeg)}` to `/api/scan`. Prompts: `scanPrompt()` (whole outfit → JSON items with boxes, faces, quality) and `onePrompt()` (single drawn crop).
  - Storage: claude.ai `db` per-user docs when available, else `localStorage` (`snapfit:*` keys). Faces are pixelated before a scan is saved to history.
  - Shops: `R.uk.shops` / `R.tr.shops` — 25 each. Each shop: `id, n (name), grp, u (URL template with {q}, or 'site:domain' → Google site search), price(min,max) URL suffix, asc (cheapest-first suffix), cheap, def (on by default), tiers`. Tiers: `best` / `less` / `used`.
  - Settings: country, department, min/max price slider (per country), shop on/off toggles (per country).
  - Search query is built client-side from refine chips (brand, colour, material, fit, keywords + noun); department words and attribute language follow the country (Turkish for TR).
- `api/scan.js` — Vercel Node function calling the Anthropic Messages API. Env: `ANTHROPIC_API_KEY` (required, set for Production), `SNAPFIT_MODEL` (optional, default `claude-sonnet-5-5`).
- `vercel.json` — function maxDuration 60s, security headers.

## Known gaps / risks
- `/api/scan` is unauthenticated: add rate limiting (Vercel Firewall) or auth before wide sharing. Repo is public.
- Many shop links are Google `site:` searches because exact search URLs weren't verified; direct URLs also unverified from a live browser.
- Links are searches, not matched products; no prices shown.
- `ANTHROPIC_API_KEY` only set for Production, so preview deployments can't scan.

## Workflow
- Branch → PR → squash merge into `main` → Vercel deploys. Commit messages end with Co-Authored-By trailer.
- Test locally: `python3 -m http.server` and open `index.html` (scanning needs `/api/scan`; use `vercel dev` with the env var, or the "Try a sample outfit" demo).

## Roadmap ideas (agreed direction, not yet built)
1. Real products + prices via affiliate product feeds (Awin, Rakuten, Amazon Associates, Trendyol/Hepsiburada affiliate) with image-embedding matching (e.g. FashionCLIP + vector search). Highest priority.
2. Price-drop / back-in-stock alerts on saved items.
3. "Shop the look under £X" total-budget outfit builder.
4. Size memory per brand.
5. Wardrobe matching ("you already own similar").
6. Share-sheet import from Instagram/TikTok/Pinterest (needs PWA/native share target).
7. Pre-loved-first toggle with savings/CO₂ note.
8. Shared boards; later virtual try-on.

Commercial: affiliate commission (core), sponsored placements (labelled), SnapSteal Plus subscription, retailer "shop the look" API/white-label, creator rev-share links, anonymised trend reports, resale referral partnerships.
