import type { BillingInterval, Plan } from "../../shared/enums.js";
import type { SnapStealUserRow } from "../../shared/directus-schema.js";

/**
 * Test billing (BILLING_MOCK=true): "checkout" approves at once, with no
 * payment, so the plan flows can be used end to end before Stripe is set up.
 * Mock subscriptions are marked with a `mock_` id so they're easy to find and
 * reset before real billing goes live. Stripe customer fields are left alone.
 * The Pass is granted the same way as a real one (see extendPass).
 */
export const MOCK_PREFIX = "mock_";
const DAY_MS = 24 * 60 * 60 * 1000;

export type MockPlanFields = Pick<
  SnapStealUserRow,
  "plan" | "stripe_subscription_id" | "stripe_subscription_status" | "current_period_end"
>;

export function mockSubscriptionFields(
  plan: Exclude<Plan, "pass">,
  userId: string,
  now = new Date(),
  interval: BillingInterval = "month",
): MockPlanFields {
  if (plan === "free") {
    return { plan: "free", stripe_subscription_id: null, stripe_subscription_status: "canceled", current_period_end: null };
  }
  return {
    plan,
    stripe_subscription_id: `${MOCK_PREFIX}${userId}`,
    stripe_subscription_status: "active",
    current_period_end: new Date(now.getTime() + (interval === "year" ? 365 : 30) * DAY_MS).toISOString(),
  };
}

export function isMockSubscription(subscriptionId: string | null | undefined): boolean {
  return Boolean(subscriptionId?.startsWith(MOCK_PREFIX));
}
