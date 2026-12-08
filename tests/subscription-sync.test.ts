import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { changedSubscriptionFields, planForPriceId, subscriptionStateFor, type PriceIds } from "../server/lib/subscription-sync.js";

const prices: PriceIds = {
  basic: { gbp: "price_basic_gbp", try: "price_basic_try" },
  premium: { gbp: "price_premium_gbp", try: null },
};

const sub = (status: string, price: string, end = 1_800_000_000) =>
  ({
    id: "sub_1",
    status,
    customer: "cus_1",
    items: { data: [{ price: { id: price }, current_period_end: end }] },
  }) as unknown as Stripe.Subscription;

describe("subscription sync", () => {
  it("maps prices to plans in either currency", () => {
    expect(planForPriceId("price_basic_try", prices)).toBe("basic");
    expect(planForPriceId("price_premium_gbp", prices)).toBe("premium");
    expect(planForPriceId("price_other", prices)).toBeNull();
  });

  it("gives the paid plan only while active", () => {
    expect(subscriptionStateFor(sub("active", "price_premium_gbp"), prices).plan).toBe("premium");
    expect(subscriptionStateFor(sub("trialing", "price_basic_gbp"), prices).plan).toBe("basic");
    expect(subscriptionStateFor(sub("past_due", "price_basic_gbp"), prices).plan).toBe("free");
    expect(subscriptionStateFor(sub("canceled", "price_basic_gbp"), prices).plan).toBe("free");
    expect(subscriptionStateFor(sub("active", "price_basic_gbp"), prices).currentPeriodEnd).toBe(
      new Date(1_800_000_000_000).toISOString(),
    );
  });

  it("skips writes when nothing changed", () => {
    const next = subscriptionStateFor(sub("active", "price_basic_gbp"), prices);
    const current = {
      stripeSubscriptionId: "sub_1",
      stripeSubscriptionStatus: "active",
      plan: "basic" as const,
      currentPeriodEnd: next.currentPeriodEnd!.replace("Z", "+00:00"),
    };
    expect(changedSubscriptionFields(current, next)).toEqual({});
    expect(changedSubscriptionFields({ ...current, plan: "free" }, next)).toEqual({ plan: "basic" });
  });
});
