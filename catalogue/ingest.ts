/**
 * Daily Awin product-feed import into the catalogue. `npm run catalogue:ingest`
 * (GitHub Actions runs it every night: .github/workflows/catalogue-ingest.yml).
 *
 * AWIN_FEEDS lists one feed per line (or separated by ";"): "<country> <url>",
 * e.g. "uk https://productdata.awin.com/datafeed/download/apikey/…/fid/…/format/csv/…/compression/gzip/".
 * The URL holds the Awin API key, so keep AWIN_FEEDS secret. A local file path
 * works in place of the URL (handy for testing). Gzip is detected automatically.
 *
 * For each feed: stream the CSV, normalise rows (shared/catalogue.ts), upsert by
 * (network, merchant, sku), record price changes, then mark that feed's merchants'
 * products not seen in this run as out of stock.
 */
import "dotenv/config";
import { parse } from "csv-parse";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import { COUNTRIES, type Country } from "../shared/enums.js";
import { normaliseAwinRow, type CatalogueProduct } from "../shared/catalogue.js";
import { catalogueDb } from "./db.js";

type Sql = NonNullable<ReturnType<typeof catalogueDb>>;
interface Feed {
  country: Country;
  source: string;
  label: string;
}

const BATCH = 500;
const COLS: string[] = [
  "network", "merchant_id", "merchant", "sku", "country", "title", "brand", "category", "gender", "colour",
  "material", "description", "price", "was_price", "currency", "sizes", "image_url", "deep_link", "in_stock",
];

export function parseFeeds(value: string | undefined): Feed[] {
  return (value ?? "")
    .split(/[\n;]+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      const [country, source] = line.split(/\s+/, 2);
      if (!(COUNTRIES as readonly string[]).includes(country) || !source)
        throw new Error(`AWIN_FEEDS line ${i + 1} must be "<${COUNTRIES.join("|")}> <url or file>"`);
      const fid = source.match(/\/fid\/([\d,]+)/)?.[1];
      // Never log the URL itself: it contains the API key.
      return { country: country as Country, source, label: `awin:${country}:${fid ?? (source.startsWith("http") ? `feed${i + 1}` : source)}` };
    });
}

async function openFeed(source: string): Promise<Readable> {
  let raw: Readable;
  if (/^https?:\/\//.test(source)) {
    const res = await fetch(source);
    if (!res.ok || !res.body) throw new Error(`download failed: HTTP ${res.status}`);
    raw = Readable.fromWeb(res.body as never);
  } else {
    raw = createReadStream(source);
  }
  // Peek at the first two bytes for the gzip magic number.
  const first: Buffer | null = await new Promise((resolve, reject) => {
    raw.once("readable", () => resolve(raw.read(2) as Buffer | null));
    raw.once("error", reject);
  });
  if (first) raw.unshift(first);
  return first && first[0] === 0x1f && first[1] === 0x8b ? raw.pipe(createGunzip()) : raw;
}

async function upsert(sql: Sql, batch: CatalogueProduct[]): Promise<void> {
  if (!batch.length) return;
  const rows = [...new Map(batch.map((p) => [`${p.merchant_id}|${p.sku}`, p])).values()];
  const ids = await sql<{ id: string }[]>`
    insert into products ${sql(rows as unknown as Record<string, string>[], COLS)}
    on conflict (network, merchant_id, sku) do update set
      merchant = excluded.merchant, country = excluded.country, title = excluded.title, brand = excluded.brand,
      category = excluded.category, gender = excluded.gender, colour = excluded.colour, material = excluded.material,
      description = excluded.description, price = excluded.price, was_price = excluded.was_price,
      currency = excluded.currency, sizes = excluded.sizes, image_url = excluded.image_url,
      deep_link = excluded.deep_link, in_stock = excluded.in_stock, last_seen = now()
    returning id`;
  await sql`
    insert into price_history (product_id, price)
    select p.id, p.price from products p
    left join lateral (
      select h.price from price_history h where h.product_id = p.id order by h.seen_at desc limit 1
    ) last on true
    where p.id = any(${ids.map((r) => r.id)}::bigint[]) and (last.price is null or last.price <> p.price)`;
}

export async function ingestFeed(sql: Sql, feed: Feed): Promise<{ read: number; upserted: number; skipped: number; outOfStock: number }> {
  const [run] = await sql<{ id: string; started_at: Date }[]>`insert into feed_runs (feed) values (${feed.label}) returning id, started_at`;
  let read = 0, upserted = 0, skipped = 0, outOfStock = 0;
  const merchants = new Set<string>();
  try {
    const parser = (await openFeed(feed.source)).pipe(
      parse({ columns: true, bom: true, relax_column_count: true, relax_quotes: true, skip_empty_lines: true }),
    );
    let batch: CatalogueProduct[] = [];
    for await (const row of parser as AsyncIterable<Record<string, string>>) {
      read++;
      const p = normaliseAwinRow(row, feed.country);
      if (!p) {
        skipped++;
        continue;
      }
      merchants.add(p.merchant_id);
      batch.push(p);
      if (batch.length >= BATCH) {
        await upsert(sql, batch);
        upserted += batch.length;
        batch = [];
      }
    }
    await upsert(sql, batch);
    upserted += batch.length;

    // Only after a complete, non-empty read: anything of these merchants not seen this run has left the feed.
    if (upserted > 0) {
      const gone = await sql`
        update products set in_stock = false
        where network = 'awin' and country = ${feed.country} and merchant_id = any(${[...merchants]}::text[])
          and in_stock and last_seen < ${run.started_at}
        returning id`;
      outOfStock = gone.length;
    }
    await sql`update feed_runs set finished_at = now(), rows_read = ${read}, upserted = ${upserted},
      skipped = ${skipped}, out_of_stock = ${outOfStock} where id = ${run.id}`;
    return { read, upserted, skipped, outOfStock };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await sql`update feed_runs set finished_at = now(), rows_read = ${read}, upserted = ${upserted},
      skipped = ${skipped}, error = ${message.slice(0, 500)} where id = ${run.id}`;
    throw new Error(`${feed.label}: ${message}`);
  }
}

async function main() {
  const sql = catalogueDb();
  const feeds = parseFeeds(process.env.AWIN_FEEDS);
  if (!sql || !feeds.length) {
    console.log("CATALOGUE_DATABASE_URL or AWIN_FEEDS is not set: nothing to import.");
    await sql?.end();
    return;
  }
  let failed = 0;
  for (const feed of feeds) {
    try {
      const r = await ingestFeed(sql, feed);
      console.log(`${feed.label}: read ${r.read}, upserted ${r.upserted}, skipped ${r.skipped}, now out of stock ${r.outOfStock}`);
    } catch (err) {
      failed++;
      console.error(err instanceof Error ? err.message : err);
    }
  }
  await sql.end();
  if (failed) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
