import { describe, expect, it } from "vitest";
import { PAGES, robotsTxt, sitemapXml, turkishPage } from "../server/seo.js";

describe("seo", () => {
  it("lists every public page with language alternates", () => {
    const x = sitemapXml("https://www.snapsteal.xyz", PAGES, "2026-12-19");
    expect(x).toContain("<loc>https://www.snapsteal.xyz/</loc>");
    expect(x).toContain("<loc>https://www.snapsteal.xyz/tr</loc>");
    expect(x).toContain('hreflang="tr" href="https://www.snapsteal.xyz/tr"');
    expect(x).toContain('hreflang="x-default"');
    expect(x).toContain("<lastmod>2026-12-19</lastmod>");
    expect(x).not.toMatch(/scan|saved|api/);
  });
  it("points robots at the sitemap and keeps crawlers out of the API", () => {
    const r = robotsTxt("https://www.snapsteal.xyz");
    expect(r).toContain("Disallow: /api/");
    expect(r).toContain("Sitemap: https://www.snapsteal.xyz/sitemap.xml");
  });
  it("gives /tr a Turkish head", () => {
    const html = `<html lang="en"><head><title>SnapSteal</title><meta name="description" content="x"><link rel="canonical" href="https://www.snapsteal.xyz/"><meta property="og:locale" content="en_GB"></head></html>`;
    const t = turkishPage(html, "https://www.snapsteal.xyz");
    expect(t).toContain('<html lang="tr">');
    expect(t).toContain('<link rel="canonical" href="https://www.snapsteal.xyz/tr">');
    expect(t).toContain("tr_TR");
    expect(t).toMatch(/<title>SnapSteal: Kombinini/);
  });
});
