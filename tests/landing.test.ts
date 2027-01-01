import { describe, expect, it } from "vitest";
import { indexable, LANDINGS, MIN_SHOPS, renderLanding, shopsDataset, shopsFor } from "../server/landing.js";
import { publicPages, sitemapXml } from "../server/seo.js";
import { shops } from "../server/shops.js";

const { regions } = shops();
const pages = LANDINGS.map((d) => ({ d, ...renderLanding(d) }));
const get = (html: string, re: RegExp) => html.match(re)?.[1] ?? "";

describe("landing pages", () => {
  it("each has one H1, a canonical, and a title and description within limits", () => {
    for (const { d, html } of pages) {
      expect(html.match(/<h1[\s>]/g), d.path).toHaveLength(1);
      expect(get(html, /<link rel="canonical" href="([^"]+)"/)).toBe(`https://www.snapsteal.xyz${d.path}`);
      expect(get(html, /<title>([^<]+)<\/title>/).replace(/&amp;/g, "&").length, d.path).toBeLessThanOrEqual(60);
      expect(get(html, /<meta name="description" content="([^"]+)"/).replace(/&amp;/g, "&").length, d.path).toBeLessThanOrEqual(155);
      expect(html).toContain(`<html lang="${d.lang}">`);
    }
  });
  it("has unique titles and descriptions", () => {
    const t = pages.map((p) => get(p.html, /<title>([^<]+)</));
    const ds = pages.map((p) => get(p.html, /name="description" content="([^"]+)"/));
    expect(new Set(t).size).toBe(t.length);
    expect(new Set(ds).size).toBe(ds.length);
  });
  it("lists exactly the shops of its tier, with valid JSON-LD", () => {
    for (const { d, html } of pages) {
      const s = shopsFor(d, regions[d.region]);
      const ld = JSON.parse(get(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/));
      const list = ld["@graph"].find((g: { "@type": string }) => g["@type"] === "ItemList");
      expect(list.numberOfItems).toBe(s.length);
      expect(ld["@graph"].map((g: { "@type": string }) => g["@type"])).toEqual(["CollectionPage", "ItemList", "BreadcrumbList", "FAQPage", ...(d.kind === "all" ? ["Dataset"] : [])]);
      for (const x of s) expect(html).toContain(`>${x.n.replace(/&/g, "&amp;")}</a>`);
    }
  });
  it("noindexes pages below the threshold and keeps them out of the sitemap", () => {
    const x = sitemapXml("https://www.snapsteal.xyz", publicPages(), () => undefined);
    for (const { d, html, indexable: ok } of pages) {
      expect(ok).toBe(shopsFor(d, regions[d.region]).length >= MIN_SHOPS);
      expect(html.includes('content="noindex,follow"')).toBe(!ok);
      expect(x.includes(`<loc>https://www.snapsteal.xyz${d.path}</loc>`)).toBe(ok);
    }
    // Turkish second-hand has 2 shops today (Dolap, Gardrops): served, but noindex.
    expect(indexable(LANDINGS.find((d) => d.path === "/tr/ikinci-el")!, regions.tr)).toBe(false);
  });
  it("adds hreflang only between two indexable equivalents", () => {
    const uk = pages.find((p) => p.d.path === "/cheaper-lookalikes")!.html;
    expect(uk).toContain('hreflang="tr" href="https://www.snapsteal.xyz/tr/benzer-urun-bulma"');
    const used = pages.find((p) => p.d.path === "/second-hand")!.html;
    expect(used).not.toContain("hreflang=");
  });
  it("publishes the shop dataset", () => {
    const d = shopsDataset();
    expect(d.countries.uk.shops).toHaveLength(regions.uk.shops.length);
    expect(d.countries.tr.shops.find((s) => s.name === "Dolap")?.tiers).toEqual(["used"]);
  });
});
