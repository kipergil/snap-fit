# SnapSteal SEO audit

## Values agreed with the owner

- **Live URL:** https://www.snapsteal.xyz (the only indexed host; `snapsteal.xyz`, `http://` and `snapsteal.vercel.app` 308 to it).
- **What the site is:** snap or upload a photo of an outfit; SnapSteal tags every piece and builds shop searches for the closest match, cheaper lookalikes and pre-loved options. It doesn't sell clothes or list products.
- **Audience and markets:** fashion shoppers who want to find an outfit they saw, for less. UK (English) first, Türkiye (Turkish) second.
- **Content source:** files in this repo (`index.html`, `terms.html`, shop data). Editorial drafts go to Directus as drafts in a new `snapsteal_guides` collection; the owner publishes them.
- **Owner rules:** one PR per phase, merged without asking, verified live. Never touch user data in Directus or other projects' collections. Never delete anything on Vercel.

## Phase 0: research and baseline (2027-01-01)

### Keyword research

Source: Google autocomplete (`suggestqueries.google.com`, `hl=en&gl=gb` and `hl=tr&gl=tr`). **Autocomplete gives no search volumes**: the order below is a judgement from how many variations each seed produced. Replace it with Search Console queries once four weeks of data exist.

| # | Cluster (market) | Example queries from autocomplete | Intent | Page |
|---|---|---|---|---|
| 1 | Find clothes from a photo (UK) | find clothes from photo, find clothes from picture app, find outfit from picture, identify clothes from photo, clothing search by image, best app to find clothes from picture, outfit finder ai, clothes finder app | Use a tool now | `/` (home, the app) |
| 2 | Cheaper lookalikes / dupes (UK) | find similar clothes cheaper, dupe finder clothes, dupe finder fashion, how to find dupes of clothes, get the look for less, lookalike dress | Find the same look for less | `/cheaper-lookalikes` (new) |
| 3 | Second-hand / pre-loved (UK) | second hand clothes uk app, app that finds clothes on vinted, preloved designer clothes | Find it used | `/second-hand` (new) |
| 4 | Shops to search (UK) | where to buy this outfit, shop the look websites, best apps websites to find clothes | Which shops | `/shops` (new hub) |
| 5 | From social posts (UK) | how to find clothes from instagram picture, find clothes from tiktok, pinterest outfit finder | How-to | Guide draft |
| 6 | Google Lens comparison (UK) | google lens clothes, google lens find clothes, can google lens identify clothes | How-to / compare | Guide draft |
| 7 | Fotoğraftan kıyafet bulma (TR) | fotoğraftan kıyafet bulma, kıyafet bulma uygulaması, fotoğraftan ürün bulma, görselden ürün bulma, kombin bulma uygulaması, yapay zeka kombin, görselle kıyafet arama | Use a tool now | `/tr` |
| 8 | Benzer / ucuz ürün (TR) | benzer ürün bulma, fotoğrafla benzer ürün bulma, trendyol benzer ürün bulma | Same look for less | `/tr/benzer-urun-bulma` (new) |
| 9 | Mağazalar (TR) | kıyafet arama motoru, kıyafet arama uygulaması | Which shops | `/tr/magazalar` (new hub) |
| 10 | Nasıl yapılır (TR) | google lens ile kıyafet bulma, trendyol görsel arama nasıl yapılır, pinterest kombin bulma | How-to | Guide draft |
| – | İkinci el (TR) | ikinci el kıyafet, dolap benzeri uygulamalar | Find it used | **Not built**: SnapSteal searches only 2 Turkish second-hand shops (Dolap, Gardrops), below the 3-item threshold |

Left out on purpose: "wedding guest outfit", "ai outfit generator/changer", "düğün kombini" (inspiration or image generation, not what SnapSteal does), and game-related "outfit finder" queries.

**Who ranks now** (from the autocomplete patterns and the brands they name): Google Lens, Pinterest Lens, Amazon and Zalando "shop the look", and app-store listings for AI clothing finders. Their strengths: they answer "from a photo" at once, show results visually, and have app-store ratings. SnapSteal's angle that they lack: one photo gives three routes (closest match, cheaper, pre-loved) across 25 named shops per country, in English and Turkish.

### Baseline crawl (`python3 scripts/seo_crawl.py`)

| URL | Status | Title | Description | H1 | JSON-LD | HTML | Words |
|---|---|---|---|---|---|---|---|
| `/` | 200 | "SnapSteal" (9 chars) | 168 chars (too long) | **5** | none | 165 KB | 309 |
| `/tr` | 200 | "SnapSteal: Kombinini çek, tarzı kap" (35) | 220 chars (too long) | **5** | none | 165 KB | 309 |

Other findings:
- **No crawlable links:** the static HTML has no `<a href>` to any other page. The terms page is linked only from script-rendered HTML, and it isn't in the sitemap.
- **5 H1s per page:** every app view (Scan, Saved, Settings, Plan, History) has its own H1; four are hidden.
- `/tr` sends the Turkish `<head>` but the body text is English until the script translates it.
- `https://www.snapsteal.xyz/index.html` returns 200 (a duplicate of `/`; canonical points to `/`). `/terms` returns 404; the page lives at `/terms.html`.
- Host redirects are fine: apex, `http://` and `snapsteal.vercel.app` 308 to `https://www.snapsteal.xyz/`.
- Title is the bare brand: it doesn't carry the main keyword "find clothes from a photo".

### Speed (lab, Playwright, Pixel 5 profile, 4× CPU slowdown, 1.6 Mbps / 150 ms network, median of 3)

| Page | LCP | FCP | CLS | TBT | Transfer |
|---|---|---|---|---|---|
| `/` | 668 ms | 572 ms | 0.008 | 125 ms | 59 KB |
| `/tr` | 1140 ms | 1036 ms | 0.009 | 111 ms | 75 KB |
| `/terms.html` | 400 ms | 400 ms | 0 | 29 ms | 8 KB |

All within "good" (LCP < 2.5 s, CLS < 0.1, TBT < 200 ms). Transfer excludes cross-origin resources that don't report size (fonts, Clerk, analytics). There are no listing or detail pages yet; field data (CrUX/Search Console) will replace these lab numbers.

### Structured data gaps

| Page type | Has | Missing (Google docs) |
|---|---|---|
| Home `/`, `/tr` | nothing | `WebSite` (name, alternateName, url), `Organization` (name, url, logo), `WebApplication`/`SoftwareApplication` (name, applicationCategory, operatingSystem, offers with price and currency; aggregateRating only if real ratings exist, so left out), `FAQPage` from real facts |
| Terms `/terms.html` | nothing | `WebPage` + `BreadcrumbList` |
| Landing pages (planned) | – | `CollectionPage` + `ItemList` of shops, `BreadcrumbList`, `FAQPage` |

### Search Console and Bing: what the owner must export

After four weeks of data: Search Console → Performance → Queries and Pages (last 28 days, CSV), Indexing → Pages (indexed count and reasons for not indexed). Bing Webmaster Tools: import the site from Search Console, then the same exports. These replace the autocomplete guesses above.

## Phases 1–4: what changed (2027-01-01)

| Phase | PR | What |
|---|---|---|
| 1 | #39 | Keyword-first titles and descriptions; one H1 per page; WebSite, Organization, WebApplication (offers from `shared/plans.ts`) and FAQPage JSON-LD; visible FAQ generated from the plans and shops (`npm run seo:build`); `/tr` pre-rendered in Turkish; crawlable footer links; `/terms` clean URL; 1200×630 share image |
| 2 | #40 | Six landing pages from the shop tiers (`server/landing.ts`), five indexable; `/tr/ikinci-el` has 2 shops, so it's served with noindex and left out of the sitemap |
| 3 | #41 | Open shop dataset `/data/shops.json` (CC BY 4.0, `Dataset` markup); "Updated" dates from the data; Directus `snapsteal_guides` with three drafts |
| 4 | #42 | IndexNow key, script and post-deploy workflow; `llms.txt`; creator badge; `docs/seo-outreach.md` |

### Before and after (live crawl, `scripts/seo_crawl.py`)

| | Before | After |
|---|---|---|
| URLs in the sitemap (all indexable, all 200) | 2 | 8 |
| Crawl errors | 4 (5 H1s on each page) | 0 |
| Warnings (descriptions too long) | 2 | 0 |
| Pages with JSON-LD | 0 | 8 (Schema.org validator: 0 errors) |
| Internal links in the HTML | 0 | every indexable page linked from at least 2 others |
| Home title | "SnapSteal" (9 chars) | "Find Clothes from a Photo: Outfit Finder \| SnapSteal" (52) |

### Speed after (same lab profile as before, median of 3)

| Page | LCP | CLS | TBT | Transfer |
|---|---|---|---|---|
| `/` | 812 ms | 0.008 | 186 ms | 62 KB |
| `/cheaper-lookalikes` | 548 ms | 0 | 14 ms | 5 KB |

The home page is about 10 KB heavier from the FAQ and JSON-LD. Lab runs vary by ±200 ms; all values stay in the "good" range.

### Not done or not verified

- Google's Rich Results Test wasn't run: it needs a browser session with Google. The Schema.org validator passed on every page type.
- The share image is one image for all pages, not one per page.
- Guides are drafts in Directus and aren't rendered on the site yet.
- No real search data yet: Search Console and Bing need the owner (`docs/seo-outreach.md`).
