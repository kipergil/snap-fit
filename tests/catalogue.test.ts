import { gzipSync } from "node:zlib";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  categoryOf,
  genderOf,
  normaliseAwinRow,
  parsePrice,
  rankMatches,
  scoreCandidate,
  tsQueryFor,
  withClickref,
  type Candidate,
} from "../shared/catalogue.js";

const FIXTURE = new URL("./fixtures/awin-sample.csv", import.meta.url).pathname;

describe("normalising feed rows", () => {
  it("parses UK and Turkish price formats", () => {
    expect(parsePrice("£12.50")).toBe(12.5);
    expect(parsePrice("1,299.90")).toBe(1299.9);
    expect(parsePrice("1.299,90 TL")).toBe(1299.9);
    expect(parsePrice("12,5")).toBe(12.5);
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("0")).toBeNull();
  });

  it("maps category text in English and Turkish, most specific first", () => {
    expect(categoryOf("Womens Blazers")).toBe("outerwear");
    expect(categoryOf("Dress shoes")).toBe("shoes");
    expect(categoryOf("Shirt dress")).toBe("dress");
    expect(categoryOf("Kadın Ceketi")).toBe("outerwear");
    expect(categoryOf("Erkek Ayakkabı")).toBe("shoes");
    expect(categoryOf("Sırt Çantası")).toBe("bag");
    expect(categoryOf("Earrings")).toBe("accessory");
    expect(categoryOf("Garden hose")).toBeNull();
    expect(categoryOf(null, "", "Linen trousers")).toBe("bottom");
  });

  it("reads gender without matching 'men' inside 'women'", () => {
    expect(genderOf("Women's Jackets")).toBe("women");
    expect(genderOf("Mens Coats")).toBe("men");
    expect(genderOf("Kadın")).toBe("women");
    expect(genderOf("Unisex")).toBe("unisex");
    expect(genderOf("Accessories")).toBeNull();
  });

  it("normalises an Awin row and drops unusable ones", () => {
    const base = {
      aw_deep_link: "https://www.awin1.com/pclick.php?p=1&a=2&m=3",
      product_name: "Beige <b>Linen</b> Blazer",
      aw_product_id: "1",
      merchant_id: "3",
      merchant_name: "Shop",
      merchant_image_url: "https://img.example.com/1.jpg",
      search_price: "45.00",
      rrp_price: "59.00",
      category_name: "Women's Jackets",
      currency: "GBP",
      in_stock: "0",
    };
    const p = normaliseAwinRow(base, "uk")!;
    expect(p).toMatchObject({ title: "Beige Linen Blazer", category: "outerwear", gender: "women", price: 45, was_price: 59, in_stock: false });
    expect(normaliseAwinRow({ ...base, merchant_image_url: "http://insecure.jpg" }, "uk")).toBeNull();
    expect(normaliseAwinRow({ ...base, currency: "EUR" }, "uk")).toBeNull();
    expect(normaliseAwinRow({ ...base, category_name: "Garden", product_name: "Hose" }, "uk")).toBeNull();
  });
});

describe("matching", () => {
  const item = { name: "Linen blazer", category: "outerwear", noun: "blazer", colour: "beige", material: "linen", keywords: ["tailored"], brand: null };
  const cand = (id: number, title: string, price: number, merchant = "M" + id, rank = 0.5): Candidate => ({
    id, title, brand: null, merchant, colour: null, material: null, price, was_price: null, currency: "GBP", image_url: "https://x/" + id, rank,
  });

  it("builds a prefix OR tsquery from the piece's words", () => {
    expect(tsQueryFor(item)).toBe("blazer:* | linen:* | beige:* | tailored:*");
    expect(tsQueryFor({ name: "", category: "top" })).toBe("");
  });

  it("scores attribute agreement", () => {
    expect(scoreCandidate(item, cand(1, "Beige Linen Blazer", 40))).toBeGreaterThan(scoreCandidate(item, cand(2, "Black Wool Blazer", 40)));
  });

  it("splits best (one per shop first) and cheaper tiers, dropping weak matches", () => {
    const r = rankMatches(item, [
      cand(1, "Beige Linen Blazer", 60, "A"),
      cand(2, "Beige Linen Tailored Blazer", 70, "A"),
      cand(3, "Linen Blazer", 55, "B"),
      cand(4, "Beige Linen Blazer", 20, "C"),
      cand(5, "Garden hose", 5, "D", 0.01),
    ]);
    expect(new Set(r.best.slice(0, 3).map((m) => m.merchant)).size).toBe(3);
    expect(r.best.some((m) => m.id === 5)).toBe(false);
    expect(r.less.map((m) => m.id)).toEqual([4]);
  });

  it("adds a clickref to Awin links only", () => {
    expect(withClickref("https://www.awin1.com/pclick.php?p=1", "abc")).toBe("https://www.awin1.com/pclick.php?p=1&clickref=abc");
    expect(withClickref("https://shop.example.com/p/1", "abc")).toBe("https://shop.example.com/p/1");
  });
});

// Runs only with a disposable Postgres: TEST_CATALOGUE_URL=postgres://… npm test
const DB = process.env.TEST_CATALOGUE_URL;
describe.skipIf(!DB)("ingest and match against Postgres", () => {
  let sql: Awaited<ReturnType<typeof import("../catalogue/db.js")["catalogueDb"]>>;
  beforeAll(async () => {
    process.env.CATALOGUE_DATABASE_URL = DB;
    const { catalogueDb } = await import("../catalogue/db.js");
    sql = catalogueDb()!;
    await sql.unsafe("drop table if exists clicks, price_history, feed_runs, products cascade");
    await sql.unsafe(readFileSync(new URL("../catalogue/schema.sql", import.meta.url), "utf8"));
  });
  afterAll(async () => {
    await sql?.end();
    const { resetConfigForTests } = await import("../server/config.js");
    delete process.env.CATALOGUE_DATABASE_URL;
    resetConfigForTests();
  });

  it("imports a gzipped feed, tracks prices and stock, and matches", async () => {
    const { ingestFeed, parseFeeds } = await import("../catalogue/ingest.js");
    const dir = mkdtempSync(join(tmpdir(), "feed-"));
    const gz = join(dir, "feed.csv.gz");
    writeFileSync(gz, gzipSync(readFileSync(FIXTURE)));

    const [feed] = parseFeeds(`uk ${gz}`);
    const r1 = await ingestFeed(sql!, feed);
    expect(r1).toMatchObject({ read: 9, upserted: 7, skipped: 2 });

    // Second run without one product and with a new price: out of stock + price history.
    const csv = readFileSync(FIXTURE, "utf8").split("\n").filter((l) => !l.includes(",1002,")).join("\n").replace(",24.00,", ",21.00,");
    const plain = join(dir, "feed2.csv");
    writeFileSync(plain, csv);
    const r2 = await ingestFeed(sql!, { ...feed, source: plain });
    expect(r2.outOfStock).toBe(1);
    const hist = await sql!`select h.price::float8 as price from price_history h join products p on p.id = h.product_id where p.sku = '2001' order by seen_at`;
    expect(hist.map((h) => h.price)).toEqual([24, 21]);

    const { resetConfigForTests } = await import("../server/config.js");
    resetConfigForTests();
    const { matchProducts } = await import("../server/services/catalogue.js");
    const m = await matchProducts({
      region: "uk",
      dept: "women",
      item: { name: "Linen blazer", category: "outerwear", noun: "blazer", colour: "beige", material: "linen", keywords: ["tailored"] },
    });
    const titles = m.best.map((x) => x.title);
    expect(titles[0]).toMatch(/Linen Blazer/);
    expect(titles).not.toContain("Mens Navy Wool Overcoat");
    expect(titles).not.toContain("Black Leather Biker Jacket"); // out of stock now
    expect(m.less.every((x) => x.price < m.best[0].price)).toBe(true);

    const priced = await matchProducts({ region: "uk", dept: "", max: 20, item: { name: "Blazer", category: "outerwear", noun: "blazer" } });
    expect(priced.best.every((x) => x.price <= 20)).toBe(true);
  });
});
