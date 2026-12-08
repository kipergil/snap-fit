import { createItem, deleteItem, readItems, updateItem } from "@directus/sdk";
import { COUNTRIES, type Country, type Department } from "../../shared/enums.js";
import type { SnapStealUserRow } from "../../shared/directus-schema.js";
import { config } from "../config.js";
import { getServiceDirectusClient } from "../lib/directus.js";
import { isMockSubscription } from "../lib/mock-billing.js";
import { effectivePlan, passActive } from "../../shared/plans.js";

export type User = SnapStealUserRow;

const USERS = "snapsteal_users" as const;

export async function getUserByClerkId(clerkUserId: string): Promise<User | null> {
  const rows = await getServiceDirectusClient().request(
    readItems(USERS, { filter: { clerk_user_id: { _eq: clerkUserId } }, limit: 1 }),
  );
  return (rows[0] as User | undefined) ?? null;
}

export async function getUserById(id: string): Promise<User | null> {
  const rows = await getServiceDirectusClient().request(readItems(USERS, { filter: { id: { _eq: id } }, limit: 1 }));
  return (rows[0] as User | undefined) ?? null;
}

export async function getUserByStripeCustomerId(customerId: string): Promise<User | null> {
  const rows = await getServiceDirectusClient().request(
    readItems(USERS, { filter: { stripe_customer_id: { _eq: customerId } }, limit: 1 }),
  );
  return (rows[0] as User | undefined) ?? null;
}

export interface ClerkProfile {
  clerkUserId: string;
  email: string | null;
  fullName: string | null;
  avatarUrl: string | null;
}

/**
 * Create or refresh a user from Clerk profile data. Called by the Clerk
 * webhook and by the just-in-time path in clerkAuth.ts. Only identity fields
 * are touched on update; plan and Stripe fields belong to the Stripe webhook.
 */
export async function upsertUserFromClerk(profile: ClerkProfile): Promise<User> {
  const client = getServiceDirectusClient();
  const isAdmin = Boolean(profile.email && config().adminEmails.includes(profile.email.toLowerCase()));
  const existing = await getUserByClerkId(profile.clerkUserId);
  const identity = {
    email: profile.email,
    full_name: profile.fullName,
    avatar_url: profile.avatarUrl,
    is_admin: isAdmin,
  };
  if (existing) {
    const changed = (Object.keys(identity) as (keyof typeof identity)[]).some((k) => existing[k] !== identity[k]);
    if (!changed) return existing;
    return (await client.request(updateItem(USERS, existing.id, identity))) as User;
  }
  try {
    return (await client.request(
      createItem(USERS, {
        clerk_user_id: profile.clerkUserId,
        ...identity,
        plan: "free",
        status: "active",
      }),
    )) as User;
  } catch (error) {
    // Webhook and JIT path racing on the unique clerk_user_id: the other one won.
    const raced = await getUserByClerkId(profile.clerkUserId);
    if (raced) return raced;
    throw error;
  }
}

export async function updateUser(id: string, data: Partial<User>): Promise<User> {
  return (await getServiceDirectusClient().request(updateItem(USERS, id, data))) as User;
}

export interface ProfileUpdate {
  country?: Country;
  department?: Department;
  prefs?: User["prefs"];
}

export function isCountry(value: unknown): value is Country {
  return typeof value === "string" && (COUNTRIES as readonly string[]).includes(value);
}

/** Deleting the user cascades to scans, items and saved looks (see the schema). */
export async function deleteUser(id: string): Promise<void> {
  await getServiceDirectusClient().request(deleteItem(USERS, id));
}

export async function deleteUserByClerkId(clerkUserId: string): Promise<void> {
  const user = await getUserByClerkId(clerkUserId);
  if (user) await deleteUser(user.id);
}

/** The shape the browser gets: no Stripe ids, no internal flags beyond what it needs. */
export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    avatarUrl: user.avatar_url,
    country: user.country,
    department: user.department,
    prefs: user.prefs,
    plan: user.plan,
    /** The plan whose limits apply now: "pass" while a Pass runs. */
    activePlan: effectivePlan(user),
    passUntil: passActive(user.pass_until) ? user.pass_until : null,
    /** Their first Plus subscription can start with a free trial. */
    trialAvailable: !user.trial_used_at && !user.stripe_subscription_id && config().PLUS_TRIAL_DAYS > 0,
    subscriptionStatus: user.stripe_subscription_status,
    currentPeriodEnd: user.current_period_end,
    hasBilling: Boolean(user.stripe_customer_id),
    testPlan: isMockSubscription(user.stripe_subscription_id),
    intent: user.intent ?? null,
    hasUtm: Boolean(user.utm_source || user.utm_campaign),
  };
}
