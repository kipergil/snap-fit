import { z } from "zod";
import { CATEGORIES, CURRENCY, rankMatches, tsQueryFor, type Candidate, type Match } from "../../shared/catalogue.js";
import { COUNTRIES, type Country } from "../../shared/enums.js";
import { config } from "../config.js";
import { catalogue } from "../lib/catalogue.js";

const text = (max: number) => z.string().trim().max(max).optional().nullable();

export const matchBody = z.object({
  region: z.enum(COUNTRIES).default("uk"),
  dept: z.enum(["", "women", "men"]).default(""),
  min: z.coerce.number().min(0).optional(),
  max: z.coerce.number().min(0).optional(),
  item: z.object({
    name: z.string().trim().min(1).max(120),
    category: z.string().trim().max(30),
    noun: text(80),
    colour: text(60),
    material: text(60),
    fit: text(60),
    keywords: z.array(z.string().trim().max(40)).max(5).optional(),
    brand: text(60),
  }),
});
export type MatchBody = z.infer<typeof matchBody>;

/** Real in-stock products for one scanned piece: full-text candidates, re-ranked into best / for-less. */
export async function matchProducts(body: MatchBody): Promise<{ best: Match[]; less: Match[] }> {
  const sql = catalogue();
  const empty = { best: [], less: [] };
  if (!sql) return empty;
  const { item, region, dept } = body;
  const category = (CATEGORIES as readonly string[]).includes(item.category) ? item.category : null;
  const q = tsQueryFor({ ...item, brand: item.brand ?? null, keywords: item.keywords ?? [] } as never);
  if (!category || !q) return empty;

  const genders = dept ? [dept, "unisex"] : null;
  const min = body.min && body.min > 0 ? body.min : null;
  const max = body.max && body.max > 0 ? body.max : null;
  const rows = await sql<Candidate[]>`
    select id::int, title, brand, merchant, colour, material, price::float8 as price, was_price::float8 as was_price,
           currency, image_url, ts_rank(search, query)::float8 as rank
    from products, to_tsquery('simple', ${q}) query
    where country = ${region} and currency = ${CURRENCY[region as Country]} and category = ${category} and in_stock
      and search @@ query
      ${genders ? sql`and (gender is null or gender = any(${genders}::text[]))` : sql``}
      ${min ? sql`and price >= ${min}` : sql``}
      ${max ? sql`and price <= ${max}` : sql``}
    order by rank desc
    limit 80`;
  return rankMatches({ ...item, brand: item.brand ?? null, keywords: item.keywords ?? [] } as never, rows, config().CATALOGUE_RESULTS);
}

export const goQuery = z.object({
  s: z.string().max(64).optional(),
  i: z.string().max(64).optional(),
  t: z.enum(["best", "less"]).optional(),
});

/** Logs a product click and returns the affiliate link plus the click id used as its clickref. */
export async function recordClick(productId: number, q: z.infer<typeof goQuery>, userId: string | null) {
  const sql = catalogue();
  if (!sql) return null;
  const [p] = await sql<{ deep_link: string }[]>`select deep_link from products where id = ${productId}`;
  if (!p || !/^https:\/\//i.test(p.deep_link)) return null;
  const [c] = await sql<{ id: string }[]>`
    insert into clicks (product_id, scan_id, item_id, tier, user_id)
    values (${productId}, ${q.s ?? null}, ${q.i ?? null}, ${q.t ?? null}, ${userId}) returning id`;
  return { link: p.deep_link, clickId: c.id };
}
