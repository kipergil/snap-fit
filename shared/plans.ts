import type { Country, Plan } from "./enums.js";

/**
 * Plan configuration: names, display prices and scan limits. Mirrors
 * pintogather's shared/pricing.ts + shared/limits.ts, kept in one file
 * because SnapSteal's plans only differ by their scan limit.
 *
 * Limits can be overridden per deployment with env vars (see
 * server/config.ts); prices shown here are display copy only and must match
 * the Stripe Prices whose ids are set in STRIPE_PRICE_* env vars.
 */

/** "total": ever (guests). "day": calendar day in the user's country. "hour": rolling 60 minutes. */
export type QuotaWindow = "total" | "day" | "hour";

export interface PlanLimit {
  scans: number;
  window: QuotaWindow;
}

export interface PlanInfo extends PlanLimit {
  id: Plan | "guest";
  name: string;
  /** Display price per country, or null for free tiers. */
  price: Record<Country, string> | null;
  perks: string[];
}

export const DEFAULT_LIMITS: Record<Plan | "guest", PlanLimit> = {
  guest: { scans: 2, window: "total" },
  free: { scans: 3, window: "day" },
  basic: { scans: 10, window: "day" },
  premium: { scans: 10, window: "hour" },
};

/** Extra "add a missed item" AI calls allowed per photo; these don't use the plan quota. */
export const DEFAULT_ITEM_CALLS_PER_SCAN = 3;

/** Guests are also capped per IP per day, so clearing browser storage doesn't reset them. */
export const DEFAULT_GUEST_IP_DAILY_LIMIT = 10;

export function planCatalog(limits: Record<Plan | "guest", PlanLimit> = DEFAULT_LIMITS): PlanInfo[] {
  return [
    { id: "guest", name: "Guest", price: null, perks: ["Try SnapSteal without an account"], ...limits.guest },
    {
      id: "free",
      name: "Free",
      price: null,
      perks: ["Saved looks and history on every device", "All shops and price filters"],
      ...limits.free,
    },
    {
      id: "basic",
      name: "Basic",
      price: { uk: "£2.99/mo", tr: "₺99/ay" },
      perks: ["Everything in Free", "More scans every day"],
      ...limits.basic,
    },
    {
      id: "premium",
      name: "Premium",
      price: { uk: "£5.99/mo", tr: "₺199/ay" },
      perks: ["Everything in Basic", "Scan as much as you shop: the limit resets every hour"],
      ...limits.premium,
    },
  ];
}

export function describeLimit(limit: PlanLimit): string {
  const n = `${limit.scans} scan${limit.scans === 1 ? "" : "s"}`;
  if (limit.window === "hour") return `${n} an hour`;
  if (limit.window === "day") return `${n} a day`;
  return `${n} in total`;
}
