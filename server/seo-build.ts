import { faqHtml, homeJsonLd, ldScript, trPairs } from "./seo-content.js";
import { footerPairs, homeFooter } from "./landing.js";
import { readShops } from "./shops.js";

const put = (html: string, name: string, open: string, close: string, body: string) => {
  const re = new RegExp(`(${open.replace(/[*/]/g, "\\$&")}seo:${name}:start${close.replace(/[*/]/g, "\\$&")})[\\s\\S]*?(${open.replace(/[*/]/g, "\\$&")}seo:${name}:end${close.replace(/[*/]/g, "\\$&")})`);
  if (!re.test(html)) throw new Error(`index.html: seo:${name} markers not found`);
  return html.replace(re, (_m, a, b) => `${a}\n${body}\n${b}`);
};

/** index.html with its generated blocks rebuilt from the shop data inside it and shared/plans.ts. */
export function buildIndex(html: string): string {
  const { regions } = readShops(html);
  let out = put(html, "jsonld", "<!-- ", " -->", ldScript(homeJsonLd("en", regions)));
  out = put(out, "faq", "<!-- ", " -->", faqHtml(regions));
  out = put(out, "foot", "<!-- ", " -->", homeFooter("en"));
  out = put(out, "tr", "/* ", " */", `Object.assign(TR_UI,${JSON.stringify({ ...trPairs(regions), ...footerPairs() })});`);
  return out;
}
