# SnapSteal: search engine setup and outreach

Steps only the owner can do. The technical side is in `docs/seo-audit.md`.

## 1. Google Search Console

1. Go to https://search.google.com/search-console, **Add property → Domain**, and enter `snapsteal.xyz`. This one property covers `www`, the bare domain, and http and https.
2. Google shows a TXT record (`google-site-verification=…`). Send it to Claude, who adds it in Vercel DNS, or add it yourself under Vercel → Domains → snapsteal.xyz → DNS Records. Then press **Verify**.
3. **Sitemaps:** submit `https://www.snapsteal.xyz/sitemap.xml`.
4. **URL inspection → Request indexing** for the key pages:
   - `https://www.snapsteal.xyz/`
   - `https://www.snapsteal.xyz/tr`
   - `https://www.snapsteal.xyz/cheaper-lookalikes`
   - `https://www.snapsteal.xyz/second-hand`
   - `https://www.snapsteal.xyz/shops`
   - `https://www.snapsteal.xyz/tr/benzer-urun-bulma`
   - `https://www.snapsteal.xyz/tr/magazalar`
5. **After four weeks,** export these. They replace the autocomplete guesses in `docs/seo-audit.md`:
   - Performance → Queries and Pages, last 28 days, as CSV.
   - Indexing → Pages: the indexed count, and the reasons pages aren't indexed.

## 2. Bing Webmaster Tools

Bing also feeds ChatGPT search, Copilot and DuckDuckGo.

1. Go to https://www.bing.com/webmasters and choose **Import from Google Search Console**. It copies the verified site and the sitemap.
2. IndexNow is already set up:
   - The key file is at `https://www.snapsteal.xyz/<key>.txt`.
   - The **IndexNow after deploy** workflow pings Bing after every change to the public pages.
   - To run it by hand: `npm run seo:indexnow -- --all`.
3. After four weeks, export the same reports from Bing (Search Performance, and pages indexed).

## 3. Guide drafts to review

Three drafts are in Directus → snapsteal → **snapsteal_guides**, all with status `draft`:

| Draft | Search it answers |
|---|---|
| How to Find Clothes from an Instagram, TikTok or Pinterest Picture | how to find clothes from instagram picture |
| Can Google Lens Identify Clothes? | can google lens identify clothes |
| Google Lens ile Kıyafet Bulma | google lens ile kıyafet bulma |

Each one cites its sources in the `sources` field. Edit them, then set the status to `published`. The site doesn't show guides yet: tell Claude once one is published, and it will add a `/guides/…` page for it, list it in the sitemap and link it from the matching landing page.

## 4. Where to ask for links

Check each community's rules on self-promotion before posting. Lead with something useful, such as the open shop list or a how-to, not just the link.

| Where | Why they'd link | What to offer |
|---|---|---|
| Product Hunt (producthunt.com) | Launch listings link to the product and rank for "[product] alternatives" | A launch post with the demo outfit and the 3-route idea (match / for less / pre-loved) |
| AlternativeTo (alternativeto.net) | Lists tools as alternatives to Google Lens and Pinterest Lens; people search "Google Lens alternative for clothes" | A listing as an alternative to Google Lens |
| AI tool directories (There's An AI For That, Futurepedia) | They list AI apps by use case ("find clothes from photo") | A submission under fashion / shopping |
| Reddit r/findfashion | A community that identifies clothes from photos | Helpful answers; mention SnapSteal only where the rules allow |
| UK sustainable and second-hand fashion blogs and newsletters | SnapSteal searches Vinted, Depop, eBay (used) and Vestiaire for every piece | The `/second-hand` page and the open shop list |
| UK money-saving and deals blogs ("dupes", "get the look for less") | Readers look for cheaper versions of outfits | The `/cheaper-lookalikes` page |
| Webrazzi (webrazzi.com), Startups.watch | Turkish startup news and the Turkish startup database | A short founder note; the Turkish page `/tr` |
| Turkish fashion creators on Instagram and TikTok | Followers ask "bu kıyafet nereden?" (where is this from) under posts | The badge below in link-in-bio pages |

## 5. Badge for creators and partners

The image is at `https://www.snapsteal.xyz/icons/badge.svg`. Copy-paste snippet:

```html
<a href="https://www.snapsteal.xyz/" title="Find this look on SnapSteal">
  <img src="https://www.snapsteal.xyz/icons/badge.svg" width="212" height="40" alt="Find this look on SnapSteal">
</a>
```

For a Turkish audience, link to `https://www.snapsteal.xyz/tr` instead.

## 6. Keep it running

After changing plans or shops:

- Run `npm run seo:build`. CI fails if you forget.
- Never delete a landing page. If one drops below 3 shops it turns noindex and leaves the sitemap by itself.

After each deploy, the IndexNow workflow logs the number of sitemap URLs, runs the crawl check (it fails on new errors) and pings IndexNow.
