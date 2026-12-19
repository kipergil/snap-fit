import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";
import { config } from "./config.js";

/**
 * Search engine files. The public site is the app's landing page in English (/) and Turkish (/tr).
 * Scans, items, saved pieces and lists are private to each user (behind sign-in, with photos),
 * so they are never listed here and robots.txt keeps crawlers out of the API.
 * Add a public page to PAGES and it appears in the sitemap with its language alternates.
 */
export type PublicPage = { path: string; lang: "en" | "tr"; changefreq: "daily" | "weekly" | "monthly"; priority: number };

export const PAGES: PublicPage[] = [
  { path: "/", lang: "en", changefreq: "weekly", priority: 1 },
  { path: "/tr", lang: "tr", changefreq: "weekly", priority: 0.9 },
];

const base = () => config().APP_BASE_URL.replace(/\/$/, "") || "https://www.snapsteal.xyz";
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Every public page, each with hreflang links to all language versions (Google's sitemap format). */
export function sitemapXml(origin = base(), pages = PAGES, lastmod?: string): string {
  const alternates = [
    ...pages.map((p) => `    <xhtml:link rel="alternate" hreflang="${p.lang}" href="${xml(origin + p.path)}"/>`),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${xml(origin + "/")}"/>`,
  ].join("\n");
  const urls = pages
    .map(
      (p) => `  <url>
    <loc>${xml(origin + p.path)}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ""}
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority.toFixed(1)}</priority>
${alternates}
  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`;
}

export function robotsTxt(origin = base()): string {
  return `User-agent: *
Allow: /
Disallow: /api/
Disallow: /share-target

Sitemap: ${origin}/sitemap.xml
`;
}

const TR_TITLE = "SnapSteal: Kombinini çek, tarzı kap";
const TR_DESC =
  "Gör. Çek. Tarzı kap. Beğendiğin kombinin fotoğrafını çek; SnapSteal her parçayı etiketler, en yakın eşleşme, daha ucuz benzerleri ve ikinci el seçenekler için Türkiye ve Birleşik Krallık mağazalarında aramaları hazırlar.";

/** index.html with a Turkish <head> (lang, title, description, canonical, Open Graph) for /tr. */
export function turkishPage(html: string, origin = base()): string {
  return html
    .replace('<html lang="en">', '<html lang="tr">')
    .replace(/<title>[^<]*<\/title>/, `<title>${xml(TR_TITLE)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${xml(TR_DESC)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${origin}/tr">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${origin}/tr">`)
    .replace(/<meta property="og:locale" content="[^"]*">/, '<meta property="og:locale" content="tr_TR">')
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${xml(TR_TITLE)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${xml(TR_DESC)}">`);
}

let indexHtml: string | null = null;
let builtAt: string | undefined;
function readIndex(): string {
  if (indexHtml === null) {
    const file = path.join(process.cwd(), "index.html");
    indexHtml = fs.readFileSync(file, "utf8");
    try {
      builtAt = fs.statSync(file).mtime.toISOString().slice(0, 10);
    } catch {
      builtAt = undefined;
    }
  }
  return indexHtml;
}

export function handleSitemap(_req: Request, res: Response): void {
  try {
    readIndex();
  } catch {
    /* lastmod is optional */
  }
  res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(sitemapXml(base(), PAGES, builtAt));
}

export function handleRobots(_req: Request, res: Response): void {
  res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(robotsTxt());
}

export function handleTurkishPage(_req: Request, res: Response): void {
  res.type("html").set("Cache-Control", "public, max-age=300").send(turkishPage(readIndex()));
}
