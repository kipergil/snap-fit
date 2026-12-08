import Stripe from "stripe";
import { CURRENCIES, type Country, type PaidPlan } from "../../shared/enums.js";
import { config } from "../config.js";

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

/** Every configured Price id, by plan and currency. */
export function stripePriceIds(): Record<PaidPlan, { gbp: string | null; try: string | null }> {
  const c = config();
  return {
    basic: { gbp: c.STRIPE_PRICE_BASIC_GBP ?? null, try: c.STRIPE_PRICE_BASIC_TRY ?? null },
    premium: { gbp: c.STRIPE_PRICE_PREMIUM_GBP ?? null, try: c.STRIPE_PRICE_PREMIUM_TRY ?? null },
  };
}

/** The Price to charge for a plan in a country, falling back to GBP when no TRY price is set. */
export function priceFor(plan: PaidPlan, country: Country): string | null {
  const ids = stripePriceIds()[plan];
  return ids[CURRENCIES[country]] ?? ids.gbp;
}

export function billingConfigured(): boolean {
  const ids = stripePriceIds();
  return Boolean(config().STRIPE_SECRET_KEY && (ids.basic.gbp || ids.basic.try) && (ids.premium.gbp || ids.premium.try));
}

/** "mock" when BILLING_MOCK is on (takes priority), "stripe" when Stripe is fully set, else "off". */
export function billingMode(): "mock" | "stripe" | "off" {
  if (config().BILLING_MOCK) return "mock";
  return billingConfigured() ? "stripe" : "off";
}
