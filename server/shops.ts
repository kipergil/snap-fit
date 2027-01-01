import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

/**
 * The shops SnapSteal searches, read from index.html (the single source of truth: the app
 * itself uses them in the browser). The block between the shops:start and shops:end markers
 * is plain data code with no browser dependencies; it runs here in an empty sandbox.
 */
export type Tier = "best" | "less" | "used";
/** asc: can sort cheapest first; pf: takes a price filter; site: searched through a Google site: search. */
export type Shop = { id: string; n: string; grp: string; tiers: Tier[]; host: string; def?: number; cheap?: number; asc: boolean; pf: boolean; site: boolean };
export type Region = { label: string; short: string; cur: string; shops: Shop[] };
export type Regions = Record<"uk" | "tr", Region>;
export type Groups = [string, string][];

export function readShops(html: string): { regions: Regions; groups: Groups } {
  const m = html.match(/\/\* shops:start[^*]*\*\/([\s\S]*?)\/\* shops:end \*\//);
  if (!m) throw new Error("index.html: shops block not found");
  type Raw = Omit<Shop, "asc" | "pf" | "site"> & { u: string; asc?: string; price?: unknown };
  type RawRegion = Omit<Region, "shops"> & { shops: Raw[] };
  const out = vm.runInNewContext(`${m[1]}\n;({R, GROUPS})`, {}, { timeout: 1000 }) as { R: Record<"uk" | "tr", RawRegion>; GROUPS: Groups };
  const clean = (r: RawRegion): Region => ({
    label: r.label,
    short: r.short,
    cur: r.cur,
    shops: r.shops.map((s) => ({ id: s.id, n: s.n, grp: s.grp, tiers: [...s.tiers], host: s.host, def: s.def, cheap: s.cheap, asc: Boolean(s.asc), pf: Boolean(s.price), site: s.u.startsWith("site:") })),
  });
  return { regions: { uk: clean(out.R.uk), tr: clean(out.R.tr) }, groups: out.GROUPS.map(([a, b]) => [a, b]) };
}

let cache: { html: string; regions: Regions; groups: Groups } | null = null;
export function indexHtml(): string {
  if (!cache) {
    const html = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
    cache = { html, ...readShops(html) };
  }
  return cache.html;
}
export function shops(): { regions: Regions; groups: Groups } {
  indexHtml();
  return { regions: cache!.regions, groups: cache!.groups };
}
