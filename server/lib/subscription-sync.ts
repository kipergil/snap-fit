import type Stripe from "stripe";
import type { PaidPlan, Plan } from "../../shared/enums.js";

/**
 * Works out what a Stripe subscription means for a snapsteal_users row, and
 * what (if anything) actually needs writing. Adapted from pintogather's
 * server/lib/subscription-sync.ts: Stripe re-sends
 * customer.subscription.updated for renewals and its own churn, so the
 * webhook only writes when something really changed.
 */

/** Statuses that keep a user on their paid plan; anything else drops them to free. */
export const ACTIVE_STATUSES = new Set<Stripe.Subscription.Status>(["active", "trialing"]);

export interface SubscriptionState {
  stripeSubscriptionId: string;
  stripeSubscriptionStatus: string;
  plan: Plan;
  currentPeriodEnd: string | null;
}

export type PriceIds = Record<
  PaidPlan,
  { gbp: string | null; try: string | null; gbpYear?: string | null; tryYear?: string | null }
>;

/** Monthly and yearly prices of a plan both map to that plan. */
export function planForPriceId(priceId: string | null | undefined, priceIds: PriceIds): PaidPlan | null {
  if (!priceId) return null;
  for (const plan of Object.keys(priceIds) as PaidPlan[]) {
    if (Object.values(priceIds[plan]).includes(priceId)) return plan;
  }
  return null;
}

/** Newer Stripe API versions moved current_period_end onto the subscription item. */
export function periodEnd(subscription: Stripe.Subscription): string | null {
  const item = subscription.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  const legacy = (subscription as unknown as { current_period_end?: number }).current_period_end;
  const seconds = item?.current_period_end ?? legacy;
  return typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : null;
}

export function subscriptionStateFor(subscription: Stripe.Subscription, priceIds: PriceIds): SubscriptionState {
  const priceId = subscription.items?.data?.[0]?.price?.id;
  const plan = ACTIVE_STATUSES.has(subscription.status) ? planForPriceId(priceId, priceIds) : null;
  return {
    stripeSubscriptionId: subscription.id,
    stripeSubscriptionStatus: subscription.status,
    plan: plan ?? "free",
    currentPeriodEnd: periodEnd(subscription),
  };
}

/** The subset of `next` that differs from what's stored — empty means skip the write. */
export function changedSubscriptionFields(
  current: {
    stripeSubscriptionId?: string | null;
    stripeSubscriptionStatus?: string | null;
    plan?: Plan | null;
    currentPeriodEnd?: string | null;
  },
  next: SubscriptionState,
): Partial<SubscriptionState> {
  const changes: Partial<SubscriptionState> = {};
  if (current.stripeSubscriptionId !== next.stripeSubscriptionId) changes.stripeSubscriptionId = next.stripeSubscriptionId;
  if (current.stripeSubscriptionStatus !== next.stripeSubscriptionStatus) {
    changes.stripeSubscriptionStatus = next.stripeSubscriptionStatus;
  }
  if (current.plan !== next.plan) changes.plan = next.plan;
  const sameEnd =
    (current.currentPeriodEnd ? new Date(current.currentPeriodEnd).getTime() : null) ===
    (next.currentPeriodEnd ? new Date(next.currentPeriodEnd).getTime() : null);
  if (!sameEnd) changes.currentPeriodEnd = next.currentPeriodEnd;
  return changes;
}
