import { afterEach, describe, expect, it } from "vitest";
import { resetConfigForTests } from "../server/config.js";
import { isMockSubscription, mockSubscriptionFields } from "../server/lib/mock-billing.js";
import { billingMode } from "../server/lib/stripe.js";

describe("mock billing", () => {
  afterEach(() => {
    delete process.env.BILLING_MOCK;
    resetConfigForTests();
  });

  it("approves a paid plan with a marked, active 30-day subscription", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    const f = mockSubscriptionFields("premium", "u1", now);
    expect(f.plan).toBe("premium");
    expect(f.stripe_subscription_status).toBe("active");
    expect(isMockSubscription(f.stripe_subscription_id)).toBe(true);
    expect(f.current_period_end).toBe("2026-12-31T00:00:00.000Z");
  });

  it("switching to free clears the subscription", () => {
    const f = mockSubscriptionFields("free", "u1");
    expect(f).toMatchObject({ plan: "free", stripe_subscription_id: null, current_period_end: null });
  });

  it("real Stripe ids are not mock", () => {
    expect(isMockSubscription("sub_123")).toBe(false);
    expect(isMockSubscription(null)).toBe(false);
  });

  it("BILLING_MOCK switches billing mode to mock", () => {
    process.env.BILLING_MOCK = "true";
    resetConfigForTests();
    expect(billingMode()).toBe("mock");
    process.env.BILLING_MOCK = "false";
    resetConfigForTests();
    expect(billingMode()).not.toBe("mock");
  });
});
