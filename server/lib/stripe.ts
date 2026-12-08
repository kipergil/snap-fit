import Stripe from "stripe";
import { CURRENCIES, type BillingInterval, type Country, type PaidPlan } from "../../shared/enums.js";
import { config } from "../config.js";
import type { PriceIds } from "./subscription-sync.js";

let client: Stripe | null | undefined;

/**
 * Null until STRIPE_SECRET_KEY is set — every call site checks this and
 * returns a clean "not configured" response instead, so the app runs fine
 * before billing is wired up (pintogather's pattern).
 */
export function getStripe(): Stripe | null {
  if (client !== undefined) return client;
  const key = config().STRIPE_SECRET_KEY;
  client = key ? new Stripe(key) : null;
  return client;
}

/** Every configured subscription Price id, by plan, currency and interval. */
export function stripePriceIds(): PriceIds {
  const c = config();
  return {
    basic: {
      gbp: c.STRIPE_PRICE_BASIC_GBP ?? null,
      try: c.STRIPE_PRICE_BASIC_TRY ?? null,
      gbpYear: c.STRIPE_PRICE_BASIC_GBP_YEAR ?? null,
      tryYear: c.STRIPE_PRICE_BASIC_TRY_YEAR ?? null,
    },
    premium: { gbp: c.STRIPE_PRICE_PREMIUM_GBP ?? null, try: c.STRIPE_PRICE_PREMIUM_TRY ?? null },
  };
}

/** The Price to charge for a plan in a country, falling back to GBP when no TRY price is set. */
export function priceFor(plan: PaidPlan, country: Country, interval: BillingInterval = "month"): string | null {
  const ids = stripePriceIds()[plan];
  if (interval === "year") return (CURRENCIES[country] === "try" ? ids.tryYear : ids.gbpYear) ?? ids.gbpYear ?? null;
  return ids[CURRENCIES[country]] ?? ids.gbp;
}

/** The one-off Pass price for a country (GBP fallback). */
export function passPriceFor(country: Country): string | null {
  const c = config();
  return (CURRENCIES[country] === "try" ? c.STRIPE_PRICE_PASS_TRY : c.STRIPE_PRICE_PASS_GBP) ?? c.STRIPE_PRICE_PASS_GBP ?? null;
}

/** Stripe can sell at least Plus monthly. Yearly and the Pass are offered when their prices are set too. */
export function billingConfigured(): boolean {
  const ids = stripePriceIds();
  return Boolean(config().STRIPE_SECRET_KEY && (ids.basic.gbp || ids.basic.try));
}

/** "mock" when BILLING_MOCK is on (takes priority), "stripe" when Stripe is set, else "off". */
export function billingMode(): "mock" | "stripe" | "off" {
  if (config().BILLING_MOCK) return "mock";
  return billingConfigured() ? "stripe" : "off";
}

/** What can be bought right now, so the app only shows buttons that work. */
export function billingOffers(): { pass: boolean; year: boolean } {
  const mode = billingMode();
  if (mode === "mock") return { pass: true, year: true };
  if (mode === "off") return { pass: false, year: false };
  const ids = stripePriceIds();
  return { pass: Boolean(passPriceFor("uk")), year: Boolean(ids.basic.gbpYear || ids.basic.tryYear) };
}
