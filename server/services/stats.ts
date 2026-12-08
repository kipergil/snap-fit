import { aggregate } from "@directus/sdk";
import { COUNTED_AI_CALL_STATUS, TIMEZONES } from "../../shared/enums.js";
import { localDay } from "../../shared/time.js";
import { getServiceDirectusClient } from "../lib/directus.js";
import type { User } from "./users.js";

/**
 * "Your SnapSteal this month": counts from data already logged (AI calls,
 * shop-click events, saved pieces). Cached briefly per user, because the
 * Settings card asks every time it opens.
 */
export interface MonthStats {
  month: string; // YYYY-MM in the user's country
  scans: number;
  shopSearches: number;
  saved: number;
  topShop: string | null;
}

const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; stats: MonthStats }>();

type Row = Record<string, unknown> & { count?: string | number | Record<string, string | number> };
const num = (row: Row | undefined): number => {
  const c = row?.count;
  if (c && typeof c === "object") return Number(Object.values(c)[0] ?? 0);
  return Number(c ?? 0);
};

export async function monthStats(user: User, now = new Date()): Promise<MonthStats> {
  const hit = cache.get(user.id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.stats;

  const timeZone = TIMEZONES[user.country];
  const month = localDay(now, timeZone).slice(0, 7);
  // Month start in UTC is close enough for a monthly summary (at most a few hours off at the edges).
  const since = `${month}-01T00:00:00Z`;
  const client = getServiceDirectusClient();
  const count = (collection: string, filter: Record<string, unknown>, groupBy?: string[]) =>
    client.request(
      aggregate(collection as never, { aggregate: { count: "*" }, groupBy, query: { filter, limit: -1 } } as never),
    ) as Promise<Row[]>;

  const [scans, clicks, saved] = await Promise.all([
    count("snapsteal_ai_calls", {
      _and: [
        { user: { _eq: user.id } },
        { kind: { _eq: "outfit" } },
        { status: { _in: COUNTED_AI_CALL_STATUS.filter((s) => s !== "pending") } },
        { day: { _starts_with: month } },
      ],
    }),
    count(
      "snapsteal_events",
      { _and: [{ user: { _eq: user.id } }, { type: { _eq: "shop_click" } }, { date_created: { _gte: since } }] },
      ["shop"],
    ),
    count("snapsteal_saved_items", { _and: [{ user: { _eq: user.id } }, { date_created: { _gte: since } }] }),
  ]);

  const byShop = clicks.map((r) => ({ shop: (r.shop as string | null) ?? null, n: num(r) }));
  const top = byShop.filter((r) => r.shop).sort((a, b) => b.n - a.n)[0];
  const stats: MonthStats = {
    month,
    scans: num(scans[0]),
    shopSearches: byShop.reduce((t, r) => t + r.n, 0),
    saved: num(saved[0]),
    topShop: top?.shop ?? null,
  };
  cache.set(user.id, { at: Date.now(), stats });
  return stats;
}
