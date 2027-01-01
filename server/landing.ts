import type { Request, Response } from "express";
import { config } from "./config.js";
import { ldScript, ORIGIN } from "./seo-content.js";
import { trDictionary } from "./seo-dict.js";
import fs from "node:fs";
import path from "node:path";
import { indexHtml, shops, type Region, type Shop } from "./shops.js";

/**
 * Landing pages built from the shop data in index.html: one per search intent found in the
 * keyword research (docs/seo-audit.md). A page with fewer than MIN_SHOPS shops is still served
 * but is noindex and left out of the sitemap; it joins the sitemap by itself once it has enough.
 */
export const MIN_SHOPS = 3;
export type Lang = "en" | "tr";
type Kind = "less" | "used" | "all";
export type LandingDef = { path: string; lang: Lang; region: "uk" | "tr"; kind: Kind; alt?: string };

export const LANDINGS: LandingDef[] = [
  { path: "/cheaper-lookalikes", lang: "en", region: "uk", kind: "less", alt: "/tr/benzer-urun-bulma" },
  { path: "/second-hand", lang: "en", region: "uk", kind: "used", alt: "/tr/ikinci-el" },
  { path: "/shops", lang: "en", region: "uk", kind: "all", alt: "/tr/magazalar" },
  { path: "/tr/benzer-urun-bulma", lang: "tr", region: "tr", kind: "less", alt: "/cheaper-lookalikes" },
  { path: "/tr/ikinci-el", lang: "tr", region: "tr", kind: "used", alt: "/second-hand" },
  { path: "/tr/magazalar", lang: "tr", region: "tr", kind: "all", alt: "/shops" },
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const list = (names: string[], lang: Lang) =>
  names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + (lang === "tr" ? " ve " : " and ") + names[names.length - 1];

export function shopsFor(def: LandingDef, region: Region): Shop[] {
  return def.kind === "all" ? region.shops : region.shops.filter((s) => s.tiers.includes(def.kind as "less" | "used"));
}
export const indexable = (def: LandingDef, region: Region) => shopsFor(def, region).length >= MIN_SHOPS;

type Copy = {
  title: string;
  description: string;
  h1: string;
  crumb: string;
  intro: string;
  steps: [string, string][];
  faq: { q: string; a: string }[];
};


function copy(def: LandingDef, region: Region): Copy {
  const s = shopsFor(def, region);
  const n = s.length;
  const names = s.map((x) => x.n);
  const few = names.filter((x) => !/^Google/.test(x)).slice(0, 4);
  const sortable = s.filter((x) => x.asc).map((x) => x.n);
  const priced = s.filter((x) => x.pf).map((x) => x.n);
  const google = s.filter((x) => x.site).map((x) => x.n);
  const noPrices = !config().CATALOGUE_DATABASE_URL;
  const ebay = s.some((x) => x.id === "ebay");
  const tr = def.lang === "tr";
  const pricesQ = tr
    ? { q: "Fiyatları gösteriyor mu?", a: "Hayır. SnapSteal aramaları hazırlar; fiyat ve stok bilgisi mağazaların kendi sitelerinde." }
    : { q: "Does it show prices?", a: "No. SnapSteal builds the searches; prices and stock are on each shop's own website." };
  const stepsEn = (third: string): [string, string][] => [
    ["Snap or upload", "A photo, a screenshot from Instagram or TikTok, or a saved image."],
    ["Every piece, tagged", "Type, colour, fabric and fit, which you can fine-tune."],
    ["Open the searches", third],
  ];
  const stepsTr = (third: string): [string, string][] => [
    ["Çek ya da yükle", "Bir fotoğraf, Instagram ya da TikTok'tan bir ekran görüntüsü veya kayıtlı bir görsel."],
    ["Her parça etiketlenir", "Tür, renk, kumaş ve kesim; istediğin gibi düzenleyebilirsin."],
    ["Aramaları aç", third],
  ];
  if (def.kind === "less") {
    if (tr)
      return {
        title: `Fotoğrafla Benzer Ürün Bulma: ${n} Ucuz Mağaza | SnapSteal`,
        description: `Beğendiğin kombinin fotoğrafını yükle; SnapSteal her parçanın daha ucuz benzerini ${few.slice(0, 3).join(", ")} dahil ${n} mağazada arar.`,
        h1: "Fotoğrafla benzer ve daha ucuz ürün bul",
        crumb: "Benzer ürün bulma",
        intro: `Bir kombini beğendin ama fiyatı yüksek mi? Fotoğrafını yükle: SnapSteal her parçayı etiketler ve aynı görünümü Türkiye'de ${n} uygun fiyatlı mağazada arar, örneğin ${list(few, "tr")}.`,
        steps: stepsTr("“Daha ucuza” sekmesi bu mağazalarda, markayı çıkarıp en ucuzdan başlayarak arar."),
        faq: [
          { q: "Daha ucuz benzerleri hangi mağazalarda arar?", a: `${n} mağazada: ${list(names, "tr")}.` },
          {
            q: "Daha ucuz bir benzeri nasıl bulur?",
            a: `Parçanın türü, rengi, kumaşı ve kesimiyle arar ama markayı dışarıda bırakır.${sortable.length ? ` ${list(sortable, "tr")} sonuçları en ucuzdan başlayarak sıralar.` : ""}${priced.length ? ` Ayarlar'daki fiyat aralığın ${list(priced, "tr")} aramalarına eklenir.` : ""}`,
          },
          ...(noPrices ? [pricesQ] : []),
        ],
      };
    return {
      title: `Dupe Finder for Clothes: ${n} Cheaper UK Shops | SnapSteal`,
      description: `Upload a photo of an outfit you love. SnapSteal tags every piece and searches ${n} UK shops, including ${few.slice(0, 3).join(", ")}, for cheaper lookalikes.`,
      h1: "Find cheaper lookalikes of any outfit",
      crumb: "Cheaper lookalikes",
      intro: `Love the look but not the price? Upload the photo: SnapSteal tags every piece and searches for the same look at ${n} UK shops that sell for less, such as ${list(few, "en")}.`,
      steps: stepsEn("The “For less” tab searches these shops without the brand name, cheapest first."),
      faq: [
        { q: "Which shops does SnapSteal search for cheaper lookalikes?", a: `${n} UK shops: ${list(names, "en")}.` },
        {
          q: "How does it find a cheaper version?",
          a: `It searches with the piece's type, colour, fabric and fit but leaves out the brand.${sortable.length ? ` ${list(sortable, "en")} sort the results cheapest first.` : ""}${priced.length ? ` Your price range from Settings is added to searches at ${list(priced, "en")}.` : ""}`,
        },
        ...(noPrices ? [pricesQ] : []),
      ],
    };
  }
  if (def.kind === "used") {
    if (tr)
      return {
        title: `İkinci El Kıyafet Bulma: ${n} Sitede Ara | SnapSteal`,
        description: `Bir kombinin fotoğrafını yükle; SnapSteal her parçayı ${list(names, "tr")} dahil ${n} ikinci el sitesinde arar.`,
        h1: "Bir kombini ikinci el bul",
        crumb: "İkinci el",
        intro: `Aynı parçayı ikinci el almak mı istiyorsun? Fotoğrafı yükle: SnapSteal her parçayı etiketler ve ${list(names, "tr")} sitelerinde arar.`,
        steps: stepsTr("“İkinci el” sekmesi bu sitelerde arar."),
        faq: [{ q: "Hangi ikinci el sitelerinde arar?", a: `${n} sitede: ${list(names, "tr")}.` }, ...(noPrices ? [pricesQ] : [])],
      };
    return {
      title: `Find Clothes Second Hand: ${n} UK Resale Sites | SnapSteal`,
      description: `Upload an outfit photo and SnapSteal searches ${list(names, "en")} for each piece, second hand.`,
      h1: "Find an outfit second hand",
      crumb: "Second-hand",
      intro: `Rather buy it pre-loved? Upload the photo: SnapSteal tags every piece and searches ${n} UK resale sites for it: ${list(names, "en")}.`,
      steps: stepsEn("The “Pre-loved” tab searches these resale sites."),
      faq: [
        { q: "Which second-hand sites does SnapSteal search?", a: `${n} in the UK: ${list(names, "en")}.` },
        ...(ebay ? [{ q: "How does it search eBay for used items?", a: "It adds eBay's used-condition filter, so the search shows pre-owned listings only." }] : []),
        ...(noPrices ? [pricesQ] : []),
      ],
    };
  }
  const on = s.filter((x) => x.def).length;
  if (tr)
    return {
      title: `Kıyafet Arama: ${n} Türk Mağazası Tek Aramada | SnapSteal`,
      description: `SnapSteal kombin fotoğrafındaki her parçayı ${few.slice(0, 3).join(", ")} dahil ${n} mağazada arar: en yakın eşleşme, ucuz benzer ve ikinci el.`,
      h1: `SnapSteal'in aradığı ${n} Türk mağazası`,
      crumb: "Mağazalar",
      intro: `Bir kombin fotoğrafı yükleyince SnapSteal her parça için Türkiye'de ${n} mağazada arama hazırlar. ${on} tanesi baştan açık; Ayarlar'dan istediğini açıp kapatabilirsin.`,
      steps: stepsTr("Her parça için en yakın eşleşme, daha ucuz ve ikinci el aramaları açılır."),
      faq: [
        { q: "SnapSteal hangi mağazalarda arar?", a: `Türkiye'de ${n} mağazada: ${list(names, "tr")}.` },
        ...(google.length
          ? [{ q: "Neden bazı aramalar Google üzerinden açılıyor?", a: `${google.length} mağaza için SnapSteal, Google'da yalnızca o mağazanın sitesinde arama yapar; örneğin ${list(google.slice(0, 4), "tr")}.` }]
          : []),
        ...(noPrices ? [pricesQ] : []),
      ],
    };
  return {
    title: `Shop the Look: ${n} UK Fashion Shops in One Search | SnapSteal`,
    description: `SnapSteal searches ${n} UK shops, including ${few.slice(0, 3).join(", ")}, for every piece in an outfit photo: closest match, cheaper and second hand.`,
    h1: `The ${n} UK shops SnapSteal searches`,
    crumb: "Shops",
    intro: `Upload an outfit photo and SnapSteal builds a search for each piece at ${n} UK shops. ${on} are on by default; switch any on or off in Settings.`,
    steps: stepsEn("Each piece opens searches for the closest match, for less and pre-loved."),
    faq: [
      { q: "Which shops does SnapSteal search?", a: `${n} in the UK: ${list(names, "en")}.` },
      ...(google.length
        ? [{ q: "Why do some searches open in Google?", a: `For ${google.length} shops SnapSteal opens a Google search limited to that shop's site, for example ${list(google.slice(0, 4), "en")}.` }]
        : []),
      ...(noPrices ? [pricesQ] : []),
    ],
  };
}

/** Date the shop data last changed: index.html's modification time in the deployment. */
export function dataDate(): string {
  try {
    return fs.statSync(path.join(process.cwd(), "index.html")).mtime.toISOString().slice(0, 10);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}
const longDate = (iso: string, lang: Lang) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The open dataset behind /shops and /tr/magazalar: every shop SnapSteal searches, by country. */
export function shopsDataset() {
  const { regions, groups } = shops();
  const g = Object.fromEntries(groups);
  return {
    name: "Shops SnapSteal searches",
    description: "Every shop SnapSteal builds searches at, by country, with its group and the search tiers it is used for (best match, for less, pre-loved).",
    updated: dataDate(),
    license: "https://creativecommons.org/licenses/by/4.0/",
    source: `${ORIGIN}/shops`,
    countries: Object.fromEntries(
      (["uk", "tr"] as const).map((k) => [
        k,
        {
          country: regions[k].label,
          currency: regions[k].cur,
          shops: regions[k].shops.map((s) => ({ name: s.n, host: s.host, group: g[s.grp] ?? s.grp, tiers: s.tiers, onByDefault: Boolean(s.def), viaGoogleSiteSearch: s.site })),
        },
      ]),
    ),
  };
}

export function handleShopsData(_req: Request, res: Response): void {
  res.type("application/json").set("Cache-Control", "public, max-age=3600").set("Access-Control-Allow-Origin", "*").send(JSON.stringify(shopsDataset(), null, 2));
}

const UI = {
  en: { updated: "Updated", data: "Download the list as JSON (CC BY 4.0)", cite: "Free to reuse with a link to this page.", home: "SnapSteal", cta: "Scan an outfit", how: "How it works", shops: "The shops", faq: "Questions", more: "More from SnapSteal", terms: "Terms, refunds & privacy", google: "via Google", on: "on by default", other: "Türkçe" },
  tr: { updated: "Güncellendi", data: "Listeyi JSON olarak indir (CC BY 4.0)", cite: "Bu sayfaya bağlantı vererek serbestçe kullanabilirsin.", home: "SnapSteal", cta: "Bir kombin tara", how: "Nasıl çalışır", shops: "Mağazalar", faq: "Sorular", more: "SnapSteal'de daha fazlası", terms: "Koşullar, iadeler ve gizlilik", google: "Google üzerinden", on: "baştan açık", other: "English" },
};

const homeOf = (lang: Lang) => (lang === "tr" ? "/tr" : "/");

/** Links to the other pages in the same language (hubs and siblings) plus terms. */
export function moreLinks(lang: Lang, except?: string): { href: string; label: string }[] {
  const { regions } = shops();
  const out = [{ href: homeOf(lang), label: lang === "tr" ? "Fotoğraftan kıyafet bulma" : "Find clothes from a photo" }];
  for (const d of LANDINGS) if (d.lang === lang && d.path !== except && indexable(d, regions[d.region])) out.push({ href: d.path, label: copy(d, regions[d.region]).crumb });
  return out.filter((l) => l.href !== except);
}

/** The footer nav on the home pages (written into index.html by seo:build; /tr swaps it). */
export function homeFooter(lang: Lang): string {
  const links = moreLinks(lang, homeOf(lang)).map((l) => `<a href="${l.href}">${esc(l.label)}</a>`);
  const other = lang === "tr" ? '<a href="/" hreflang="en" lang="en" translate="no">English</a>' : '<a href="/tr" hreflang="tr" lang="tr" translate="no">Türkçe</a>';
  const terms = `<a href="/terms">${esc(UI[lang].terms)}</a>`;
  return `      <nav class="sitefoot" aria-label="${esc(UI[lang].more)}">${links.join("")}${other}${terms}</nav>`;
}

/** English → Turkish pairs for the footer labels, so the app's translator can switch them. */
export function footerPairs(): Record<string, string> {
  const en = moreLinks("en"), tr = moreLinks("tr");
  const out: Record<string, string> = { [UI.en.more]: UI.tr.more };
  const kindOf = (href: string) => (href === "/" || href === "/tr" ? "home" : LANDINGS.find((d) => d.path === href)?.kind);
  for (const a of en) {
    const b = tr.find((x) => kindOf(x.href) === kindOf(a.href));
    if (b) out[a.label] = b.label;
  }
  return out;
}

export function renderLanding(def: LandingDef): { html: string; indexable: boolean } {
  const { regions, groups } = shops();
  const region = regions[def.region];
  const s = shopsFor(def, region);
  const c = copy(def, region);
  const ui = UI[def.lang];
  const ok = indexable(def, region);
  const alt = def.alt ? LANDINGS.find((d) => d.path === def.alt) : undefined;
  const altOk = alt && ok && indexable(alt, regions[alt.region]);
  const url = ORIGIN + def.path;
  const dict = def.lang === "tr" ? trDictionary(indexHtml()) : null;
  const groupLabel = (g: string) => {
    const en = groups.find(([k]) => k === g)?.[1] ?? g;
    return dict?.get(en) ?? en;
  };
  const byGroup = groups
    .map(([g]) => [g, s.filter((x) => x.grp === g)] as const)
    .filter(([, l]) => l.length)
    .map(
      ([g, l]) => `<h3>${esc(groupLabel(g))}</h3><ul class="shops">${l
        .map(
          (x) =>
            `<li><a href="https://${esc(x.host)}" rel="nofollow noopener" target="_blank">${esc(x.n)}</a><small>${esc(x.host)}${x.site ? ` · ${ui.google}` : ""}${def.kind === "all" && x.def ? ` · ${ui.on}` : ""}</small></li>`,
        )
        .join("")}</ul>`,
    )
    .join("");
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${url}#page`,
        url,
        name: c.h1,
        description: c.description,
        inLanguage: def.lang === "tr" ? "tr-TR" : "en-GB",
        isPartOf: { "@id": `${ORIGIN}/#website` },
        breadcrumb: { "@id": `${url}#crumbs` },
        mainEntity: { "@id": `${url}#shops` },
      },
      {
        "@type": "ItemList",
        "@id": `${url}#shops`,
        name: c.h1,
        numberOfItems: s.length,
        itemListElement: s.map((x, i) => ({ "@type": "ListItem", position: i + 1, item: { "@type": "Organization", name: x.n, url: `https://${x.host}` } })),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#crumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "SnapSteal", item: ORIGIN + homeOf(def.lang) },
          { "@type": "ListItem", position: 2, name: c.crumb, item: url },
        ],
      },
      { "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: c.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    ],
  };
  const more = moreLinks(def.lang, def.path);
  const updated = dataDate();
  if (def.kind === "all")
    ld["@graph"].push({
      "@type": "Dataset",
      "@id": `${url}#data`,
      name: def.lang === "tr" ? "SnapSteal'in aradığı mağazalar" : "Shops SnapSteal searches",
      description: shopsDataset().description,
      url,
      dateModified: updated,
      license: "https://creativecommons.org/licenses/by/4.0/",
      isAccessibleForFree: true,
      creator: { "@id": `${ORIGIN}/#org` },
      distribution: { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${ORIGIN}/data/shops.json` },
    } as never);
  const html = `<!DOCTYPE html>
<html lang="${def.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.description)}">
${ok ? "" : '<meta name="robots" content="noindex,follow">\n'}<link rel="canonical" href="${url}">
${altOk ? `<link rel="alternate" hreflang="${def.lang}" href="${url}">\n<link rel="alternate" hreflang="${alt!.lang}" href="${ORIGIN + alt!.path}">\n<link rel="alternate" hreflang="x-default" href="${ORIGIN + (def.lang === "en" ? def.path : alt!.path)}">\n` : ""}<link rel="icon" href="/icons/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="SnapSteal">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${def.lang === "tr" ? "tr_TR" : "en_GB"}">
<meta property="og:title" content="${esc(c.title)}">
<meta property="og:description" content="${esc(c.description)}">
<meta property="og:image" content="${ORIGIN}/icons/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
${ldScript(ld)}
<style>
:root{color-scheme:light dark;--bg:#fff;--ink:#141214;--mute:#6b646b;--line:#e8e3e7;--panel:#f6f3f5;--acc:#c2185b;--accink:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#121014;--ink:#f3eff2;--mute:#a49ca5;--line:#2c2730;--panel:#1c1920;--acc:#ff5c93;--accink:#121014}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Inter,system-ui,sans-serif}
a{color:inherit}
.wrap{max-width:820px;margin:0 auto;padding:20px 16px 56px}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:14px}
.logo{font-weight:600;font-size:18px;text-decoration:none}.logo b{color:var(--acc);font-weight:600}
.crumbs{font-size:14px;color:var(--mute);margin:28px 0 10px}.crumbs a{color:var(--mute)}
h1,h2{font-family:"DM Serif Display",Georgia,serif;font-weight:400;line-height:1.08;margin:0;text-wrap:balance}
h1{font-size:clamp(32px,6vw,48px)}h2{font-size:26px;margin:40px 0 12px}
h3{font-size:15px;margin:20px 0 6px;text-transform:uppercase;letter-spacing:.04em;color:var(--mute);font-weight:600}
.lead{font-size:18px;margin:14px 0 20px;color:var(--mute)}
.btn{display:inline-flex;align-items:center;min-height:44px;padding:10px 20px;border-radius:999px;background:var(--acc);color:var(--accink);font-weight:600;text-decoration:none}
ol.steps{list-style:none;padding:0;margin:0;display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
ol.steps li{background:var(--panel);border-radius:14px;padding:14px 16px}ol.steps b{display:block;color:var(--acc);font-size:14px}
ul.shops{list-style:none;padding:0;margin:0;display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
ul.shops li{border:1px solid var(--line);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column}
ul.shops a{font-weight:600;text-decoration:none}ul.shops small{color:var(--mute);overflow-wrap:anywhere}
.faq div{margin:0 0 16px}.faq h3{text-transform:none;letter-spacing:0;color:var(--ink);font-size:16px;margin:0}.faq p{margin:4px 0 0;color:var(--mute)}
.upd{color:var(--mute);font-size:14px;margin:-4px 0 4px}
.note{background:var(--panel);border-radius:14px;padding:14px 16px;margin:28px 0 0;font-size:15px}
nav.more{display:flex;flex-wrap:wrap;gap:8px 20px;margin:40px 0 0;padding-top:16px;border-top:1px solid var(--line);font-size:14px}nav.more a{color:var(--mute)}
</style>
</head>
<body>
<div class="wrap">
<header><a class="logo" href="${homeOf(def.lang)}">Snap<b>Steal</b></a>${altOk ? `<a href="${alt!.path}" hreflang="${alt!.lang}" lang="${alt!.lang}">${ui.other}</a>` : ""}</header>
<nav class="crumbs" aria-label="Breadcrumb"><a href="${homeOf(def.lang)}">SnapSteal</a> › <span aria-current="page">${esc(c.crumb)}</span></nav>
<main>
<h1>${esc(c.h1)}</h1>
<p class="lead">${esc(c.intro)}</p>
<a class="btn" href="${homeOf(def.lang)}">${ui.cta}</a>
<h2>${ui.how}</h2>
<ol class="steps">${c.steps.map(([a, b], i) => `<li><b>${i + 1}. ${esc(a)}</b>${esc(b)}</li>`).join("")}</ol>
<h2>${ui.shops} (${s.length})</h2>
<p class="upd">${ui.updated} <time datetime="${updated}">${longDate(updated, def.lang)}</time>${def.kind === "all" ? ` · <a href="/data/shops.json">${ui.data}</a>. ${ui.cite}` : ""}</p>
${byGroup}
<p class="note">${
    def.lang === "tr"
      ? "SnapSteal kıyafet satmaz ve ürün listelemez: fotoğrafı etiketler ve bu mağazalarda hazır aramalar açar. Alışverişi mağazanın kendi sitesinde yaparsın."
      : "SnapSteal doesn't sell clothes or list products: it tags your photo and opens ready-made searches at these shops. You buy on the shop's own website."
  }</p>
<section class="faq"><h2>${ui.faq}</h2>
${c.faq.map((f) => `<div><h3>${esc(f.q)}</h3><p>${esc(f.a)}</p></div>`).join("\n")}
</section>
</main>
<nav class="more" aria-label="${esc(ui.more)}">${more.map((l) => `<a href="${l.href}">${esc(l.label)}</a>`).join("")}<a href="/terms">${esc(ui.terms)}</a></nav>
</div>
</body>
</html>
`;
  return { html, indexable: ok };
}

export const landingPaths = () => LANDINGS.map((d) => d.path);

export function handleLanding(req: Request, res: Response): void {
  const path = req.path.replace(/\/$/, "") || "/";
  const def = LANDINGS.find((d) => d.path === path);
  if (!def) {
    res.status(404).type("text/plain").send("Not found");
    return;
  }
  const { html } = renderLanding(def);
  res.type("html").set("Cache-Control", "public, max-age=300").send(html);
}
