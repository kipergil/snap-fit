import type { Plan } from "../../shared/enums.js";
import type { SnapStealUserRow } from "../../shared/directus-schema.js";

/**
 * Test billing (BILLING_MOCK=true): "checkout" approves at once, with no
 * payment, so the plan flows can be used end to end before Stripe is set up.
 * Mock subscriptions are marked with a `mock_` id so they're easy to find and
 * reset before real billing goes live. Stripe customer fields are left alone.
 */
export const MOCK_PREFIX = "mock_";
const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

export type MockPlanFields = Pick<
  SnapStealUserRow,
  "plan" | "stripe_subscription_id" | "stripe_subscription_status" | "current_period_end"
>;

export function mockSubscriptionFields(plan: Plan, userId: string, now = new Date()): MockPlanFields {
  if (plan === "free") {
    return { plan: "free", stripe_subscription_id: null, stripe_subscription_status: "canceled", current_period_end: null };
  }
  return {
    plan,
    stripe_subscription_id: `${MOCK_PREFIX}${userId}`,
    stripe_subscription_status: "active",
    current_period_end: new Date(now.getTime() + PERIOD_MS).toISOString(),
  };
}

export function isMockSubscription(subscriptionId: string | null | undefined): boolean {
  return Boolean(subscriptionId?.startsWith(MOCK_PREFIX));
}
