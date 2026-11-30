# SnapSteal

Snap an outfit, shop every piece. Upload a photo or screenshot; SnapSteal tags each garment and gives shop searches for the best match, cheaper lookalikes and pre-loved options in the UK or Türkiye.

## Structure
- `index.html` – the whole app (no build step)
- `api/scan.js` – Vercel function that sends the photo to Claude

## Deploy
1. Import the repo into Vercel (no framework, no build command).
2. Add the environment variable `ANTHROPIC_API_KEY` (optional: `SNAPFIT_MODEL`).
3. Deploy.

Saved pieces, history and settings are stored in the browser (localStorage) when hosted outside claude.ai.
