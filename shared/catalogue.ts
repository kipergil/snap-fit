/**
 * Affiliate catalogue (roadmap #1, phase P0): pure helpers shared by the feed
 * ingester (catalogue/ingest.ts) and the server's /api/match. No I/O here.
 *
 * P0 matches on text and Claude's attributes only (Postgres full-text search
 * plus filters, then the re-rank below). Image embeddings come in P1.
 */
import type { Country } from "./enums.js";

export const CATEGORIES = ["outerwear", "top", "bottom", "dress", "shoes", "bag", "accessory"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Gender = "women" | "men" | "unisex";

export const CURRENCY: Record<Country, string> = { uk: "GBP", tr: "TRY" };

/** One catalogue row, as the ingester writes it. */
export interface CatalogueProduct {
  network: string;
  merchant_id: string;
  merchant: string;
  sku: string;
  country: Country;
  title: string;
  brand: string | null;
  category: Category;
  gender: Gender | null;
  colour: string | null;
  material: string | null;
  description: string | null;
  price: number;
  was_price: number | null;
  currency: string;
  sizes: string | null;
  image_url: string;
  deep_link: string;
  in_stock: boolean;
}

/* ---------- normalising feed rows ---------- */

/** Case-insensitive whole-word regex that also treats Turkish letters as letters (\b doesn't). */
const wordRe = (alts: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts})(?![\\p{L}\\p{N}])`, "iu");

// Checked in this order, so "dress shoes" is shoes and "shirt dress" is a dress.
// Words are English and Turkish (with the common possessive endings, e.g. "ceketi").
const CATEGORY_WORDS: [Category, RegExp][] = [
  ["shoes", wordRe(String.raw`shoes?|trainers?|sneakers?|boots?|heels?|sandals?|loafers?|pumps|mules|flats|espadrilles|slippers|ayakkab[ıi](s[ıi])?|botlar?|çizme|terlik|topuklu`)],
  ["bag", wordRe(String.raw`bags?|handbags?|backpacks?|rucksacks?|totes?|clutch(es)?|purses?|cross-?body|çanta(s[ıi])?`)],
  ["dress", wordRe(String.raw`dress(es)?|gowns?|jumpsuits?|playsuits?|elbise(si)?|tulum(u)?`)],
  ["outerwear", wordRe(String.raw`coats?|jackets?|blazers?|parkas?|puffers?|gilets?|trench|anoraks?|raincoats?|mont|kaban|ceket(i)?|trençkot(u)?|yelek|kaban(ı)?`)],
  ["bottom", wordRe(String.raw`jeans|trousers|pants|shorts|skirts?|leggings|joggers|chinos|culottes|pantolon(u)?|etek|eteği|şort(u)?|tayt|eşofman alt[ıi]`)],
  ["top", wordRe(String.raw`tops?|t-?shirts?|tees?|shirts?|blouses?|jumpers?|sweaters?|cardigans?|hoodies?|sweatshirts?|vests?|camis?|bodysuits?|knitwear|polo|tişört|gömle(k|ği)|bluz(u)?|kazak|kazağı|hırka(sı)?|sweatshirt|atlet|büstiyer`)],
  ["accessory", wordRe(String.raw`belts?|scarf|scarves|hats?|caps?|beanies?|sunglasses|gloves|jewell?ery|necklaces?|earrings?|bracelets?|rings?|watch(es)?|ties|socks|kemer|şapka|bere|atkı|eşarp|gözlük|eldiven|kolye|küpe|bileklik|saat`)],
];

/** Maps feed category text to one of the scan categories, or null for non-fashion rows. */
export function categoryOf(...texts: (string | null | undefined)[]): Category | null {
  // Category columns first (more reliable), the product title last.
  for (const text of texts) {
    if (!text) continue;
    for (const [cat, re] of CATEGORY_WORDS) if (re.test(text)) return cat;
  }
  return null;
}

export function genderOf(...texts: (string | null | undefined)[]): Gender | null {
  const t = texts.filter(Boolean).join(" ").toLowerCase();
  if (!t) return null;
  if (wordRe("unisex").test(t)) return "unisex";
  const w = wordRe("women'?s?|womens|ladies|female|girls?|kadın").test(t);
  const m = wordRe("men'?s?|mens|male|boys?|erkek").test(t);
  if (w && m) return "unisex";
  return w ? "women" : m ? "men" : null;
}

/** "£12.50", "12,50", "1.299,90 TL" and "12.5" all parse; anything else is null. */
export function parsePrice(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  if (typeof v !== "string") return null;
  let s = v.replace(/[^\d.,]/g, "");
  if (!s) return null;
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", "."); // 1.299,90
  else s = s.replace(/,/g, ""); // 1,299.90
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

const truthy = (v: unknown) => typeof v === "string" && /^(1|y|yes|true|in ?stock|available)$/i.test(v.trim());
const falsy = (v: unknown) => typeof v === "string" && /^(0|n|no|false|out ?of ?stock|unavailable|sold ?out)$/i.test(v.trim());
const https = (v: unknown) => (typeof v === "string" && /^https:\/\/\S+$/i.test(v.trim()) ? v.trim() : null);
const clean = (v: unknown, max = 200) => {
  if (typeof v !== "string") return null;
  const s = v.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};

/**
 * One row of an Awin product feed (CSV with a header row) → a catalogue
 * product, or null when it's unusable (not fashion, no price, image or link).
 * Column names are Awin's standard ones; Fashion:* columns are used when present.
 */
export function normaliseAwinRow(row: Record<string, string | undefined>, country: Country): CatalogueProduct | null {
  const title = clean(row.product_name);
  const sku = clean(row.aw_product_id) ?? clean(row.merchant_product_id);
  const merchantId = clean(row.merchant_id);
  const link = https(row.aw_deep_link);
  const image = https(row.merchant_image_url) ?? https(row.aw_image_url) ?? https(row.large_image);
  const price = parsePrice(row.search_price) ?? parsePrice(row.store_price) ?? parsePrice(row.display_price);
  if (!title || !sku || !merchantId || !link || !image || !price) return null;

  const category = categoryOf(
    row["Fashion:category"],
    row.category_name,
    row.merchant_category,
    row.merchant_product_category_path,
    title,
  );
  if (!category) return null;

  const currency = (clean(row.currency, 3) ?? CURRENCY[country]).toUpperCase();
  if (currency !== CURRENCY[country]) return null;

  const rrp = parsePrice(row.rrp_price) ?? parsePrice(row.base_price);
  const stock = row.in_stock ?? row.stock_status ?? row.is_for_sale;
  const inStock = falsy(stock) ? false : truthy(stock) || stock == null || stock === "" ? true : !falsy(stock);

  return {
    network: "awin",
    merchant_id: merchantId,
    merchant: clean(row.merchant_name, 80) ?? merchantId,
    sku,
    country,
    title,
    brand: clean(row.brand_name, 80),
    category,
    gender: genderOf(row["Fashion:suitable_for"], row.category_name, row.merchant_category, title),
    colour: clean(row.colour, 60) ?? clean(row["Fashion:swatch"], 60),
    material: clean(row["Fashion:material"], 80),
    description: clean(row.product_short_description ?? row.description, 500),
    price,
    was_price: rrp && rrp > price ? rrp : null,
    currency,
    sizes: clean(row["Fashion:size"] ?? row.size_stock_status, 200),
    image_url: image,
    deep_link: link,
    in_stock: inStock,
  };
}

/* ---------- matching ---------- */

/** What the client sends about one scanned piece (the same fields Claude returns). */
export interface MatchItem {
  name: string;
  category: string;
  noun?: string;
  colour?: string;
  material?: string;
  fit?: string;
  keywords?: string[];
  brand?: string | null;
}

/** A candidate row from the full-text query. */
export interface Candidate {
  id: number;
  title: string;
  brand: string | null;
  merchant: string;
  colour: string | null;
  material: string | null;
  price: number;
  was_price: number | null;
  currency: string;
  image_url: string;
  rank: number;
}

export interface Match {
  id: number;
  title: string;
  brand: string | null;
  merchant: string;
  price: number;
  wasPrice: number | null;
  currency: string;
  image: string;
  score: number;
}

const STOP = new Set(["the", "and", "with", "for", "a", "an", "of", "in", "ve", "ile", "bir", "null"]);

/** Lower-case words of at least two letters (Unicode-aware, so Turkish works). */
export function words(...texts: (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const t of texts) {
    if (!t) continue;
    for (const w of t.toLocaleLowerCase("tr").match(/[\p{L}\p{N}]{2,}/gu) ?? []) if (!STOP.has(w)) out.push(w);
  }
  return [...new Set(out)];
}

/** An OR tsquery over the item's words (for to_tsquery('simple', …)); empty when there's nothing to search. */
export function tsQueryFor(item: MatchItem): string {
  const ws = words(item.noun, item.name, item.colour, item.material, item.brand, ...(item.keywords ?? [])).slice(0, 16);
  return ws.map((w) => `${w}:*`).join(" | ");
}

const overlap = (a: string[], b: string[]) => (a.length ? a.filter((w) => b.includes(w)).length / a.length : 0);

/** Re-ranks full-text candidates by how many of the piece's attributes they agree with. */
export function scoreCandidate(item: MatchItem, c: Candidate): number {
  const text = words(c.title, c.brand, c.colour, c.material);
  const noun = words(item.noun || item.name);
  const colour = words(item.colour);
  const material = words(item.material);
  const style = words(item.fit, ...(item.keywords ?? []));
  let s = Math.min(c.rank, 1) * 0.3; // Postgres ts_rank, roughly 0–1
  s += overlap(noun, text) * 0.35;
  s += overlap(colour, text) * 0.15;
  s += overlap(material, text) * 0.08;
  s += overlap(style, text) * 0.07;
  if (item.brand && c.brand && words(item.brand).some((w) => words(c.brand).includes(w))) s += 0.15;
  return Math.round(s * 1000) / 1000;
}

const toMatch = (c: Candidate, score: number): Match => ({
  id: c.id,
  title: c.title,
  brand: c.brand,
  merchant: c.merchant,
  price: Number(c.price),
  wasPrice: c.was_price == null ? null : Number(c.was_price),
  currency: c.currency,
  image: c.image_url,
  score,
});

/** Minimum score for a product to be shown at all, so weak matches fall back to search links. */
export const MIN_SCORE = 0.3;

/**
 * Splits candidates into the two product tiers:
 * - best: the highest-scoring products, at most one per merchant first so one shop can't fill the row;
 * - less: good matches at most 60% of the median best-match price, cheapest first.
 */
export function rankMatches(item: MatchItem, candidates: Candidate[], per = 6): { best: Match[]; less: Match[] } {
  const scored = candidates
    .map((c) => ({ c, s: scoreCandidate(item, c) }))
    .filter((x) => x.s >= MIN_SCORE)
    .sort((a, b) => b.s - a.s || a.c.price - b.c.price);

  const best: typeof scored = [];
  const seen = new Set<string>();
  for (const x of scored) if (best.length < per && !seen.has(x.c.merchant)) (best.push(x), seen.add(x.c.merchant));
  for (const x of scored) if (best.length < per && !best.includes(x)) best.push(x);

  const prices = best.map((x) => Number(x.c.price)).sort((a, b) => a - b);
  const median = prices.length ? prices[Math.floor(prices.length / 2)] : 0;
  const cap = median * 0.6;
  const less = scored
    .filter((x) => median > 0 && Number(x.c.price) <= cap && x.s >= MIN_SCORE + 0.1)
    .sort((a, b) => a.c.price - b.c.price)
    .slice(0, per);

  return { best: best.map((x) => toMatch(x.c, x.s)), less: less.map((x) => toMatch(x.c, x.s)) };
}

/** Adds our click id to an affiliate link so a sale can be traced back to the scan (Awin: clickref). */
export function withClickref(link: string, ref: string): string {
  try {
    const u = new URL(link);
    if (u.protocol !== "https:") return link;
    if (/(^|\.)awin1\.com$/.test(u.hostname)) u.searchParams.set("clickref", ref.slice(0, 50));
    return u.toString();
  } catch {
    return link;
  }
}
