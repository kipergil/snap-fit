import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";
import { HOME_TR, homeJsonLd, ldScript, ORIGIN } from "./seo-content.js";
import { indexHtml, shops } from "./shops.js";

/**
 * Search engine files. Public pages: the app's home page in English (/) and Turkish (/tr), and
 * the terms page. Scans, items, saved pieces and lists are private to each user (behind sign-in,
 * with photos), so they are never listed and robots.txt keeps crawlers out of the API.
 * Add a public page to PAGES and it appears in the sitemap; `alt` pairs it with its equivalent
 * in the other language (hreflang in both directions).
 */
export type PublicPage = { path: string; lang: "en" | "tr"; alt?: string; changefreq: "daily" | "weekly" | "monthly"; priority: number; file?: string };

export const PAGES: PublicPage[] = [
  { path: "/", lang: "en", alt: "/tr", changefreq: "weekly", priority: 1, file: "index.html" },
  { path: "/tr", lang: "tr", alt: "/", changefreq: "weekly", priority: 0.9, file: "index.html" },
  { path: "/terms", lang: "en", changefreq: "monthly", priority: 0.3, file: "terms.html" },
];

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function lastmodOf(file?: string): string | undefined {
  if (!file) return undefined;
  try {
    return fs.statSync(path.join(process.cwd(), file)).mtime.toISOString().slice(0, 10);
  } catch {
    return undefined;
  }
}

/** Every public page, with hreflang links between equivalent pages (Google's sitemap format). */
export function sitemapXml(origin = ORIGIN, pages = PAGES, lastmod: (p: PublicPage) => string | undefined = (p) => lastmodOf(p.file)): string {
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const urls = pages.map((p) => {
    const alt = p.alt ? byPath.get(p.alt) : undefined;
    const links = alt
      ? [p, alt]
          .sort((a, b) => a.lang.localeCompare(b.lang))
          .map((x) => `    <xhtml:link rel="alternate" hreflang="${x.lang}" href="${xml(origin + x.path)}"/>`)
          .concat(`    <xhtml:link rel="alternate" hreflang="x-default" href="${xml(origin + (p.lang === "en" ? p.path : alt.path))}"/>`)
      : [];
    const lm = lastmod(p);
    return [
      "  <url>",
      `    <loc>${xml(origin + p.path)}</loc>`,
      ...(lm ? [`    <lastmod>${lm}</lastmod>`] : []),
      `    <changefreq>${p.changefreq}</changefreq>`,
      `    <priority>${p.priority.toFixed(1)}</priority>`,
      ...links,
      "  </url>",
    ].join("\n");
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}

export function robotsTxt(origin = ORIGIN): string {
  return `User-agent: *
Allow: /
Disallow: /api/
Disallow: /share-target

Sitemap: ${origin}/sitemap.xml
`;
}

/** English → Turkish pairs from TR_UI in index.html (including the generated FAQ strings). */
export function trDictionary(html: string): Map<string, string> {
  const out = new Map<string, string>();
  const un = (s: string) => s.replace(/\\(['"\\])/g, "$1").replace(/\\n/g, "\n");
  const blocks = [html.match(/const TR_UI=\{([\s\S]*?)\n\};/)?.[1] ?? "", html.match(/Object\.assign\(TR_UI,(\{[\s\S]*?\})\);/)?.[1] ?? "{}"];
  const re = /(['"])((?:\\.|(?!\1)[^\\\n])*)\1\s*:\s*(['"])((?:\\.|(?!\3)[^\\\n])*)\3/g;
  for (const m of blocks[0].matchAll(re)) out.set(un(m[2]), un(m[4]));
  try {
    for (const [k, v] of Object.entries(JSON.parse(blocks[1]) as Record<string, string>)) out.set(k, v);
  } catch {
    /* generated block missing: nothing to add */
  }
  return out;
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const encode = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Translates the static text of the home view (before the results markup) through TR_UI. */
function translateStatic(html: string, dict: Map<string, string>): string {
  const start = html.indexOf("<main>");
  const end = html.indexOf('<div id="scanRes"');
  if (start < 0 || end < start) return html;
  const one = (t: string) => dict.get(t) ?? null;
  const sentences = (t: string) => {
    const ss = t.split(/(?<=[.!?…])\s+/);
    if (ss.length < 2) return null;
    let hit = false;
    const out = ss.map((s) => {
      const x = one(s);
      if (x != null) hit = true;
      return x ?? s;
    });
    return hit ? out.join(" ") : null;
  };
  const part = html.slice(start, end).replace(/>([^<>]+)</g, (m, raw: string) => {
    const text = decode(raw);
    const core = text.trim();
    if (!core || !/[A-Za-z]/.test(core)) return m;
    const tr = one(core) ?? sentences(core);
    return tr == null ? m : `>${encode(text.replace(core, tr))}<`;
  });
  return html.slice(0, start) + part + html.slice(end);
}

/** index.html with a Turkish <head> and static text for /tr (the app translates the rest). */
export function turkishPage(html: string, origin = ORIGIN): string {
  const { regions } = shops();
  const out = html
    .replace('<html lang="en">', '<html lang="tr" data-pre="tr">')
    .replace(/<title>[^<]*<\/title>/, `<title>${xml(HOME_TR.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${xml(HOME_TR.description)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${origin}/tr">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${origin}/tr">`)
    .replace(/<meta property="og:locale" content="[^"]*">/, '<meta property="og:locale" content="tr_TR">')
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${xml(HOME_TR.title)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${xml(HOME_TR.description)}">`)
    .replace('<a href="/tr" hreflang="tr" lang="tr" translate="no" id="langLink">Türkçe</a>', '<a href="/" hreflang="en" lang="en" translate="no" id="langLink">English</a>')
    .replace(/(<!-- seo:jsonld:start -->)[\s\S]*?(<!-- seo:jsonld:end -->)/, (_m, a, b) => `${a}\n${ldScript(homeJsonLd("tr", regions))}\n${b}`);
  return translateStatic(out, trDictionary(html));
}

export function handleSitemap(_req: Request, res: Response): void {
  res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(sitemapXml());
}

export function handleRobots(_req: Request, res: Response): void {
  res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(robotsTxt());
}

let trHtml: string | null = null;
export function handleTurkishPage(_req: Request, res: Response): void {
  trHtml ??= turkishPage(indexHtml());
  res.type("html").set("Cache-Control", "public, max-age=300").send(trHtml);
}
