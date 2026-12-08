import type { Country, Plan } from "./enums.js";

/**
 * Plan configuration: names, display prices and scan limits. Mirrors
 * pintogather's shared/pricing.ts + shared/limits.ts, kept in one file
 * because SnapSteal's plans only differ by their scan limit.
 *
 * Limits can be overridden per deployment with env vars (see
 * server/config.ts); prices shown here are display copy only and must match
 * the Stripe Prices whose ids are set in STRIPE_PRICE_* env vars.
 *
 * Lineup: Free · 7-day Pass (one-off) · Plus (internal id "basic", monthly or
 * yearly). Premium still works for anyone on it but isn't offered any more.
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
  /** Display price per country (monthly for subscriptions), or null for free tiers. */
  price: Record<Country, string> | null;
  /** Yearly display price, for plans that can be paid yearly. */
  priceYear?: Record<Country, string>;
  /** Yearly saving vs 12 monthly payments, e.g. "Save 37%". */
  yearSaving?: string;
  /** One-off purchase (the Pass), not a subscription. */
  once?: boolean;
  /** Days a one-off purchase lasts. */
  days?: number;
  /** Still works for people on it, but not offered. */
  hidden?: boolean;
  perks: string[];
}

export const DEFAULT_LIMITS: Record<Plan | "guest", PlanLimit> = {
  guest: { scans: 2, window: "total" },
  free: { scans: 3, window: "day" },
  pass: { scans: 25, window: "day" },
  basic: { scans: 10, window: "day" },
  premium: { scans: 10, window: "hour" },
};

export const DEFAULT_PASS_DAYS = 7;

/** Extra "add a missed item" AI calls allowed per photo; these don't use the plan quota. */
export const DEFAULT_ITEM_CALLS_PER_SCAN = 3;
export const DEFAULT_ITEM_CALLS_FREE = 1;

/** Free keeps this many days of history (older scans are kept but hidden) and this many saved pieces. */
export const DEFAULT_FREE_HISTORY_DAYS = 7;
export const DEFAULT_FREE_SAVED_LIMIT = 20;

/** Pass, Plus and Premium get the paid perks: deep scan, more "add item", full history, unlimited saved. */
export function isPaidPlan(plan: Plan | "guest"): boolean {
  return plan === "pass" || plan === "basic" || plan === "premium";
}

/** Guests are also capped per IP per day, so clearing browser storage doesn't reset them. */
export const DEFAULT_GUEST_IP_DAILY_LIMIT = 10;

export function planCatalog(
  limits: Record<Plan | "guest", PlanLimit> = DEFAULT_LIMITS,
  passDays = DEFAULT_PASS_DAYS,
): PlanInfo[] {
  return [
    { id: "guest", name: "Guest", price: null, perks: ["Try SnapSteal without an account"], ...limits.guest },
    {
      id: "free",
      name: "Free",
      price: null,
      perks: ["All shops and price filters", "History for 7 days, 20 saved pieces and 1 list, on every device"],
      ...limits.free,
    },
    {
      id: "pass",
      name: `${passDays}-day Pass`,
      price: { uk: "£1.99", tr: "₺69" },
      once: true,
      days: passDays,
      perks: [
        "One payment. No subscription. Ends by itself",
        "Deep scan: finer brand, fabric and cut detail",
        "Made for an event, a holiday or a big shop",
      ],
      ...limits.pass,
    },
    {
      id: "basic",
      name: "Plus",
      price: { uk: "£3.99/mo", tr: "₺129/ay" },
      priceYear: { uk: "£29.99/yr", tr: "₺999/yıl" },
      yearSaving: "Save 37%",
      perks: [
        "More scans every day, all year round",
        "Deep scan: finer brand, fabric and cut detail",
        "Full history, unlimited saved pieces and lists",
      ],
      ...limits.basic,
    },
    {
      id: "premium",
      name: "Premium",
      price: { uk: "£5.99/mo", tr: "₺199/ay" },
      hidden: true,
      perks: ["Everything in Plus", "Scan as much as you shop: the limit resets every hour"],
      ...limits.premium,
    },
  ];
}

/** True while a Pass bought earlier is still running. */
export function passActive(passUntil: string | null | undefined, now = new Date()): boolean {
  return Boolean(passUntil && new Date(passUntil).getTime() > now.getTime());
}

/**
 * The plan whose limits apply right now. A running Pass lifts Free and Plus
 * users to the Pass's limit; Premium (hourly) is already above it.
 */
export function effectivePlan(user: { plan: Plan; pass_until?: string | null }, now = new Date()): Plan {
  if (user.plan !== "premium" && passActive(user.pass_until, now)) return "pass";
  return user.plan === "pass" ? "free" : user.plan;
}

/** New end of a Pass bought now: added on top of any time left. */
export function extendPass(passUntil: string | null | undefined, days: number, now = new Date()): string {
  const from = Math.max(now.getTime(), passUntil ? new Date(passUntil).getTime() || 0 : 0);
  return new Date(from + days * 24 * 60 * 60 * 1000).toISOString();
}

export function describeLimit(limit: PlanLimit): string {
  const n = `${limit.scans} scan${limit.scans === 1 ? "" : "s"}`;
  if (limit.window === "hour") return `${n} an hour`;
  if (limit.window === "day") return `${n} a day`;
  return `${n} in total`;
}
