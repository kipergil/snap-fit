import { DEFAULT_PASS_DAYS, planCatalog, type PlanInfo } from "../shared/plans.js";
import type { Regions } from "./shops.js";

/**
 * Search-facing copy built from real data only: the plans in shared/plans.ts and the shops in
 * index.html. Used for the home page FAQ (written into index.html by `npm run seo:build`), the
 * Turkish /tr page and the structured data. Nothing here is typed in by hand as a number.
 */
export type Lang = "en" | "tr";
export type Faq = { q: string; a: string };

export const ORIGIN = "https://www.snapsteal.xyz";

const list = (names: string[], lang: Lang) => {
  if (names.length < 2) return names.join("");
  const and = lang === "tr" ? " ve " : " and ";
  return names.slice(0, -1).join(", ") + and + names[names.length - 1];
};
const plan = (id: string, plans: PlanInfo[]) => plans.find((p) => p.id === id)!;

export function faq(lang: Lang, regions: Regions, plans = planCatalog()): Faq[] {
  const uk = regions.uk.shops, tr = regions.tr.shops;
  const some = (s: typeof uk, n = 5) => s.filter((x) => x.def && x.grp !== "search").slice(0, n).map((x) => x.n);
  const guest = plan("guest", plans), free = plan("free", plans), pass = plan("pass", plans), plus = plan("basic", plans);
  const days = pass.days ?? DEFAULT_PASS_DAYS;
  if (lang === "tr") {
    return [
      {
        q: "SnapSteal ne yapar?",
        a: "Bir kombinin fotoğrafını çekersin ya da yüklersin. SnapSteal her parçayı (tür, renk, kumaş, kesim) etiketler ve en yakın eşleşme, daha ucuz benzerler ve ikinci el seçenekler için hazır aramalar oluşturur. Kıyafet satmaz, ürün listelemez: alışverişi mağazaların kendi sitelerinde yaparsın.",
      },
      {
        q: "Hangi mağazalarda arar?",
        a: `Türkiye'de ${tr.length} mağazada, örneğin ${list(some(tr), "tr")}. Birleşik Krallık'ta ${uk.length} mağazada, örneğin ${list(some(uk), "tr")}. Mağazaları Ayarlar'dan açıp kapatabilirsin.`,
      },
      {
        q: "SnapSteal ücretsiz mi?",
        a: `Hesap açmadan ${guest.scans} tarama deneyebilirsin; ücretsiz hesapla günde ${free.scans} tarama yaparsın. Daha fazlası için ${days} Günlük Pass tek seferlik ${pass.price!.tr} (günde ${pass.scans} tarama), Plus ise ${plus.price!.tr} ya da ${plus.priceYear!.tr} (günde ${plus.scans} tarama).`,
      },
      {
        q: "Instagram, TikTok ya da Pinterest'teki bir kombini bulabilir mi?",
        a: "Evet, ekran görüntüsüyle. Android'de ve masaüstü Chrome'da SnapSteal'i uygulama olarak kurup bir fotoğrafı doğrudan ona paylaşabilirsin. Instagram ve TikTok çoğu zaman yalnızca bağlantı paylaşır; o zaman ekran görüntüsü alıp onu yükle.",
      },
      {
        q: "Fotoğraflarıma ne oluyor?",
        a: "Fotoğraf yalnızca etiketlenmek için yapay zekâ modeline gönderilir. Bir tarama geçmişe kaydedilmeden önce yüzler pikselleştirilir. Misafirken taramalar tarayıcında kalır; giriş yaptıysan hesabında saklanır ve istediğin zaman silebilirsin.",
      },
      {
        q: "Hangi ülkelerde çalışır?",
        a: "Birleşik Krallık ve Türkiye'de, İngilizce ve Türkçe. Ülkeyi değiştirince mağazalar, para birimi ve arama dili yeni bir tarama gerekmeden değişir.",
      },
    ];
  }
  return [
    {
      q: "What does SnapSteal do?",
      a: "You snap or upload a photo of an outfit. SnapSteal tags every piece (type, colour, fabric, fit) and builds ready-made searches for the closest match, cheaper lookalikes and second-hand options. It doesn't sell clothes or list products: you buy on the shops' own websites.",
    },
    {
      q: "Which shops does it search?",
      a: `In the UK, ${uk.length} shops, including ${list(some(uk), "en")}. In Türkiye, ${tr.length} shops, including ${list(some(tr), "en")}. You can switch shops on or off in Settings.`,
    },
    {
      q: "Is SnapSteal free?",
      a: `You can try ${guest.scans} scans without an account, and a free account gets ${free.scans} scans a day. For more, a ${days}-day Pass is ${pass.price!.uk} one-off (${pass.scans} scans a day), and Plus is ${plus.price!.uk} or ${plus.priceYear!.uk} (${plus.scans} scans a day).`,
    },
    {
      q: "Can it find an outfit from Instagram, TikTok or Pinterest?",
      a: "Yes, from a screenshot. On Android and desktop Chrome you can install SnapSteal and share a photo straight to it. Instagram and TikTok usually share only a link, so take a screenshot and upload that.",
    },
    {
      q: "What happens to my photos?",
      a: "The photo is sent to the AI model only to tag it. Faces are pixelated before a scan is saved to your history. As a guest your scans stay in your browser; signed in, they're kept in your account and you can delete them at any time.",
    },
    {
      q: "Which countries does it work in?",
      a: "The United Kingdom and Türkiye, in English and Turkish. Switching country changes the shops, currency and search language without a new scan.",
    },
  ];
}

/** Numeric price from a display string such as "£3.99/mo" or "₺129/ay". */
const amount = (s: string) => Number(s.replace(/[^0-9.]/g, ""));

export function offers(plans = planCatalog()) {
  const out: Record<string, unknown>[] = [];
  const offer = (name: string, price: number, priceCurrency: string, unitCode?: "MON" | "ANN") => ({
    "@type": "Offer",
    name,
    price: price.toFixed(2),
    priceCurrency,
    ...(unitCode && {
      priceSpecification: { "@type": "UnitPriceSpecification", price: price.toFixed(2), priceCurrency, billingDuration: 1, unitCode },
    }),
  });
  for (const [cur, key] of [["GBP", "uk"], ["TRY", "tr"]] as const) {
    out.push(offer("Free", 0, cur));
    for (const p of plans) {
      if (!p.price || p.hidden) continue;
      if (p.once) out.push(offer(p.name, amount(p.price[key]), cur));
      else {
        out.push(offer(`${p.name} (monthly)`, amount(p.price[key]), cur, "MON"));
        if (p.priceYear) out.push(offer(`${p.name} (yearly)`, amount(p.priceYear[key]), cur, "ANN"));
      }
    }
  }
  return out;
}

const HOME = {
  en: {
    url: `${ORIGIN}/`,
    name: "SnapSteal",
    description:
      "Snap or upload any outfit. SnapSteal tags every piece and builds shop searches for the closest match, cheaper lookalikes and second-hand finds.",
  },
  tr: {
    url: `${ORIGIN}/tr`,
    name: "SnapSteal",
    description:
      "Kombinin fotoğrafını çek ya da yükle. SnapSteal her parçayı etiketler; en yakın eşleşme, ucuz benzerler ve ikinci el için mağaza aramaları hazırlar.",
  },
};
export const HOME_TR = {
  title: "Fotoğraftan Kıyafet Bulma Uygulaması | SnapSteal",
  description: HOME.tr.description,
};

export function homeJsonLd(lang: Lang, regions: Regions, plans = planCatalog()) {
  const h = HOME[lang];
  const inLanguage = lang === "tr" ? "tr-TR" : "en-GB";
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${ORIGIN}/#website`, name: "SnapSteal", alternateName: "Snap Steal", url: `${ORIGIN}/`, inLanguage: ["en-GB", "tr-TR"], publisher: { "@id": `${ORIGIN}/#org` } },
      { "@type": "Organization", "@id": `${ORIGIN}/#org`, name: "SnapSteal", url: `${ORIGIN}/`, logo: `${ORIGIN}/icons/icon-512.png` },
      {
        "@type": "WebApplication",
        "@id": `${h.url}#app`,
        name: h.name,
        url: h.url,
        description: h.description,
        inLanguage,
        applicationCategory: "ShoppingApplication",
        operatingSystem: "Any (web browser); installable on Android and desktop",
        browserRequirements: "Requires JavaScript",
        image: `${ORIGIN}/icons/og.png`,
        publisher: { "@id": `${ORIGIN}/#org` },
        offers: offers(plans),
      },
      {
        "@type": "FAQPage",
        "@id": `${h.url}#faq`,
        inLanguage,
        mainEntity: faq(lang, regions, plans).map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** JSON for a <script> tag: no "</" can close it early. */
export const ldScript = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

/** The visible FAQ and footer on the home page (English; the app translates it, /tr is pre-rendered in Turkish). */
export function faqHtml(regions: Regions, plans = planCatalog()): string {
  const items = faq("en", regions, plans)
    .map((f) => `        <div><h3>${esc(f.q)}</h3><p>${esc(f.a)}</p></div>`)
    .join("\n");
  return `      <section class="faq" aria-labelledby="faqH">
        <h2 id="faqH">Questions</h2>
${items}
      </section>`;
}

/** English → Turkish pairs for the generated copy, merged into TR_UI in index.html. */
export function trPairs(regions: Regions, plans = planCatalog()): Record<string, string> {
  const en = faq("en", regions, plans), tr = faq("tr", regions, plans);
  const out: Record<string, string> = { Questions: "Sorular" };
  en.forEach((f, i) => {
    out[f.q] = tr[i].q;
    out[f.a] = tr[i].a;
  });
  return out;
}

