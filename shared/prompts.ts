import type { Country } from "./enums.js";

/**
 * Prompts for the hosted app. They live on the server so /api/scan can't be
 * used as a general-purpose model proxy: the browser only sends the photo,
 * the country and the department. The claude.ai artifact copy keeps its own
 * copy of these prompts in index.html because it calls the model directly.
 */

export const REGION_INFO: Record<Country, { label: string; lang: string }> = {
  uk: { label: "United Kingdom", lang: "English" },
  tr: { label: "Türkiye", lang: "Turkish" },
};

export function scanPrompt(region: Country, dept: "" | "women" | "men"): string {
  const r = REGION_INFO[region];
  return `You identify clothing in photos for a shopping app used in ${r.label}.
List each distinct clothing item, pair of shoes, bag and visible accessory worn by the main person (at most 8; skip anything hidden or too small to shop for).${dept ? ` The shopper wants ${dept}'s clothing.` : ""}
Return ONLY JSON:
{"quality":"good|blurry|dark|cropped|no_person","faces":[[x,y,w,h]],"items":[{"name":"short retail-style product name in English","category":"outerwear|top|bottom|dress|shoes|bag|accessory","noun":"product noun in English, e.g. trench coat","colour":"colour name in English","material":"best guess, English","fit":"cut, fit or length, English","keywords":["up to 3 distinctive style words, English"],"tr":{"name":"","noun":"","colour":"","material":"","fit":"","keywords":[],"details":""},"brand":"brand ONLY if a logo or unmistakable design is visible, else null","match":"distinctive|common","details":"under 12 words, English","box":[x,y,w,h]}]}
Write noun, colour, material, fit and keywords the way UK shops word them in product titles. In "tr", give the same five the way Turkish shops (Trendyol, Hepsiburada, Zara TR) word them in product titles: natural Turkish that keeps the English fashion loanwords they use (e.g. oversize, crop, blazer ceket, sneaker, basic tişört, slim fit, wide leg jean) rather than literal translations. Both sets become shop search terms. Also give name and details in Turkish in "tr", for Turkish-speaking shoppers.
box and faces are fractions (0-1) of image width and height; x,y is the top-left corner; make each box tight around the item. faces lists every visible face so it can be blurred. match is "distinctive" when the exact product is likely findable (logo, unusual print or design), otherwise "common". If there is no clothing, return "items":[].`;
}

export function itemPrompt(region: Country, dept: "" | "women" | "men"): string {
  const r = REGION_INFO[region];
  return `This image is a crop around one clothing item, shoe, bag or accessory, for a shopping app used in ${r.label}.${dept ? ` The shopper wants ${dept}'s clothing.` : ""}
Return ONLY JSON: {"item":{"name":"short retail-style product name in English","category":"outerwear|top|bottom|dress|shoes|bag|accessory","noun":"","colour":"","material":"","fit":"","keywords":["up to 3"],"tr":{"name":"","noun":"","colour":"","material":"","fit":"","keywords":[],"details":""},"brand":null,"match":"distinctive|common","details":"under 12 words, English"}}
Write noun, colour, material, fit and keywords the way UK shops word them in product titles. In "tr", give the same five the way Turkish shops (Trendyol, Hepsiburada, Zara TR) word them in product titles: natural Turkish that keeps the English fashion loanwords they use (e.g. oversize, crop, blazer ceket, sneaker, basic tişört, slim fit, wide leg jean) rather than literal translations. Both sets become shop search terms. Also give name and details in Turkish in "tr", for Turkish-speaking shoppers.
If the crop shows no wearable item, return {"item":null}.`;
}

/** Pulls the first JSON object out of a model reply; null when there isn't one. */
export function parseModelJson(text: string): Record<string, unknown> | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const value = JSON.parse(match[0]);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Whether a reply found anything: "ok" counts as a result, "empty" means nothing wearable was found. */
export function resultStatus(kind: "outfit" | "item", text: string): "ok" | "empty" {
  const v = parseModelJson(text);
  if (!v) return "empty";
  if (kind === "item") return v.item && typeof v.item === "object" ? "ok" : "empty";
  return Array.isArray(v.items) && v.items.length > 0 ? "ok" : "empty";
}
