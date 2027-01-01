import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { buildIndex } from "../server/seo-build.js";
import { faq, homeJsonLd, offers } from "../server/seo-content.js";
import { PAGES, robotsTxt, sitemapXml, trDictionary, turkishPage } from "../server/seo.js";
import { readShops } from "../server/shops.js";

const html = fs.readFileSync("index.html", "utf8");
const { regions } = readShops(html);

describe("seo", () => {
  it("lists every public page, with hreflang only between equivalents", () => {
    const x = sitemapXml("https://www.snapsteal.xyz", PAGES, () => "2027-01-01");
    expect(x).toContain("<loc>https://www.snapsteal.xyz/</loc>");
    expect(x).toContain("<loc>https://www.snapsteal.xyz/tr</loc>");
    expect(x).toContain("<loc>https://www.snapsteal.xyz/terms</loc>");
    expect(x).toContain('hreflang="tr" href="https://www.snapsteal.xyz/tr"');
    expect(x.match(/hreflang="x-default"/g)).toHaveLength(2);
    const terms = x.slice(x.indexOf("/terms</loc>"));
    expect(terms.slice(0, terms.indexOf("</url>"))).not.toContain("hreflang");
    expect(x).not.toMatch(/scan|saved|api/);
  });
  it("points robots at the sitemap and keeps crawlers out of the API", () => {
    const r = robotsTxt("https://www.snapsteal.xyz");
    expect(r).toContain("Disallow: /api/");
    expect(r).toContain("Sitemap: https://www.snapsteal.xyz/sitemap.xml");
  });
  it("reads the shops from index.html", () => {
    expect(regions.uk.shops).toHaveLength(25);
    expect(regions.tr.shops).toHaveLength(25);
    expect(regions.uk.shops.find((s) => s.id === "vinted")?.tiers).toEqual(["used"]);
  });
  it("keeps the generated parts of index.html up to date (run npm run seo:build)", () => {
    expect(buildIndex(html)).toBe(html);
  });
  it("builds FAQ and offers from the plans", () => {
    expect(faq("en", regions).find((f) => f.q === "Is SnapSteal free?")?.a).toContain("£1.99");
    expect(faq("tr", regions)[2].a).toContain("₺69");
    const o = offers();
    expect(o.find((x) => x.name === "Plus (yearly)" && x.priceCurrency === "GBP")?.price).toBe("29.99");
    expect(o.some((x) => String(x.name).startsWith("Premium"))).toBe(false);
    expect(JSON.parse(JSON.stringify(homeJsonLd("en", regions)))["@graph"].map((g: { "@type": string }) => g["@type"])).toEqual([
      "WebSite",
      "Organization",
      "WebApplication",
      "FAQPage",
    ]);
  });
  it("serves /tr with a Turkish head, JSON-LD and static text", () => {
    const t = turkishPage(html, "https://www.snapsteal.xyz");
    expect(t).toContain('<html lang="tr" data-pre="tr">');
    expect(t).toContain('<link rel="canonical" href="https://www.snapsteal.xyz/tr">');
    expect(t).toContain("<title>Fotoğraftan Kıyafet Bulma Uygulaması | SnapSteal</title>");
    expect(t).toContain("SnapSteal ne yapar?");
    expect(t).toContain('"inLanguage":"tr-TR"');
    expect(t).toContain(">English</a>");
    const dict = trDictionary(html);
    expect(t).toContain(`<h1>${dict.get("See it. Snap it. Steal the look.")}</h1>`);
    expect(t).not.toContain("<h1>See it. Snap it. Steal the look.</h1>");
  });
  it("has one H1 in the page", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });
});
