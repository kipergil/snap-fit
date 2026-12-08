import { clerkClient, clerkMiddleware, getAuth } from "@clerk/express";
import type { Express, Request } from "express";
import { config } from "./config.js";
import { HttpError } from "./lib/http.js";
import { getUserByClerkId, upsertUserFromClerk, type User } from "./services/users.js";

/**
 * Clerk session handling, adapted from pintogather's server/clerkAuth.ts.
 * The browser sends `Authorization: Bearer <Clerk session token>`. Until the
 * Clerk keys are set, everyone is treated as a guest.
 */
export function setupAuth(app: Express): void {
  if (config().clerkEnabled) app.use(clerkMiddleware());
}

export function clerkUserId(req: Request): string | null {
  if (!config().clerkEnabled) return null;
  return getAuth(req).userId ?? null;
}

/**
 * The signed-in user's snapsteal_users row, or null for guests. The Clerk
 * webhook keeps rows in sync; this just-in-time upsert covers the gap before
 * the webhook lands (same upsert either way, so the two can't drift).
 */
export async function getCurrentUser(req: Request): Promise<User | null> {
  const id = clerkUserId(req);
  if (!id) return null;

  const existing = await getUserByClerkId(id);
  if (existing) {
    if (existing.status !== "active") throw new HttpError(403, "This account is suspended.");
    return existing;
  }

  const clerkUser = await clerkClient.users.getUser(id);
  const email =
    clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    null;
  return upsertUserFromClerk({
    clerkUserId: clerkUser.id,
    email,
    fullName: [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") || null,
    avatarUrl: clerkUser.imageUrl ?? null,
  });
}

export async function requireCurrentUser(req: Request): Promise<User> {
  const user = await getCurrentUser(req);
  if (!user) throw new HttpError(401, "Sign in to do that.");
  return user;
}
