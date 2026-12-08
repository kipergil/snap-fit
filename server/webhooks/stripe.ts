import type { Request, Response } from "express";
import type Stripe from "stripe";
import { config } from "../config.js";
import { getStripe, stripePriceIds } from "../lib/stripe.js";
import { changedSubscriptionFields, subscriptionStateFor } from "../lib/subscription-sync.js";
import { extendPass } from "../../shared/plans.js";
import { getUserById, getUserByStripeCustomerId, updateUser, type User } from "../services/users.js";

/**
 * Stripe → snapsteal_users plan sync (pintogather's server/webhooks/stripe.ts).
 * Subscribe the endpoint to checkout.session.completed and
 * customer.subscription.created / updated / deleted.
 */
export async function handleStripeWebhook(req: Request, res: Response): Promise<void> {
  const stripe = getStripe();
  const secret = config().STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    res.status(503).json({ message: "Stripe webhook not configured" });
    return;
  }
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body as Buffer, req.header("stripe-signature") ?? "", secret);
  } catch (error) {
    console.warn("Stripe webhook verification failed", error);
    res.status(400).json({ message: "Invalid signature" });
    return;
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;
        if (session.mode === "subscription" && typeof session.subscription === "string") {
          const subscription = await stripe.subscriptions.retrieve(session.subscription);
          await syncSubscription(subscription, session.client_reference_id);
        } else if (session.mode === "payment" && session.metadata?.kind === "pass" && session.payment_status === "paid") {
          await grantPass(session);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await syncSubscription(event.data.object, null);
        break;
      default:
        break;
    }
    res.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook handling failed", error);
    res.status(500).json({ message: "Webhook handling failed" });
  }
}

/** A paid 7-day Pass: add the days on top of any time left. Stripe may resend the event, so each session grants once. */
async function grantPass(session: Stripe.Checkout.Session): Promise<void> {
  const userId = session.metadata?.snapsteal_user_id ?? session.client_reference_id;
  const user = userId ? await getUserById(userId) : null;
  if (!user) {
    console.warn(`Pass checkout ${session.id} for unknown user ${userId}`);
    return;
  }
  if (user.pass_session_id === session.id) return;
  await updateUser(user.id, { pass_until: extendPass(user.pass_until, config().PASS_DAYS), pass_session_id: session.id });
}

async function syncSubscription(subscription: Stripe.Subscription, userIdHint: string | null): Promise<void> {
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
  let user: User | null = await getUserByStripeCustomerId(customerId);
  if (!user && userIdHint) {
    // First checkout: the customer id may not be stored yet; link it now.
    user = await updateUser(userIdHint, { stripe_customer_id: customerId });
  }
  if (!user) {
    console.warn(`Stripe subscription ${subscription.id} for unknown customer ${customerId}`);
    return;
  }

  // A user who switched plans can have an old subscription end after the new
  // one starts; don't let the old one's "canceled" overwrite the live plan.
  if (
    user.stripe_subscription_id &&
    user.stripe_subscription_id !== subscription.id &&
    subscription.status !== "active" &&
    subscription.status !== "trialing"
  ) {
    return;
  }

  const next = subscriptionStateFor(subscription, stripePriceIds());
  const changes = changedSubscriptionFields(
    {
      stripeSubscriptionId: user.stripe_subscription_id,
      stripeSubscriptionStatus: user.stripe_subscription_status,
      plan: user.plan,
      currentPeriodEnd: user.current_period_end,
    },
    next,
  );
  const startsTrial = subscription.status === "trialing" && !user.trial_used_at;
  if (!Object.keys(changes).length && !startsTrial) return;
  await updateUser(user.id, {
    ...(startsTrial && { trial_used_at: new Date().toISOString() }),
    ...(changes.stripeSubscriptionId !== undefined && { stripe_subscription_id: changes.stripeSubscriptionId }),
    ...(changes.stripeSubscriptionStatus !== undefined && { stripe_subscription_status: changes.stripeSubscriptionStatus }),
    ...(changes.plan !== undefined && { plan: changes.plan }),
    ...(changes.currentPeriodEnd !== undefined && { current_period_end: changes.currentPeriodEnd }),
  });
}
