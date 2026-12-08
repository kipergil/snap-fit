import { verifyWebhook } from "@clerk/express/webhooks";
import type { Request, Response } from "express";
import { config } from "../config.js";
import { deleteUserByClerkId, upsertUserFromClerk } from "../services/users.js";

/**
 * Keeps snapsteal_users in step with Clerk (pintogather's
 * server/webhooks/clerk.ts). Subscribe the endpoint in the Clerk dashboard
 * to user.created, user.updated and user.deleted.
 */
export async function handleClerkWebhook(req: Request, res: Response): Promise<void> {
  if (!config().CLERK_WEBHOOK_SIGNING_SECRET) {
    res.status(503).json({ message: "Clerk webhook not configured" });
    return;
  }
  let event;
  try {
    event = await verifyWebhook(req, { signingSecret: config().CLERK_WEBHOOK_SIGNING_SECRET });
  } catch (error) {
    console.warn("Clerk webhook verification failed", error);
    res.status(400).json({ message: "Invalid signature" });
    return;
  }

  try {
    if (event.type === "user.created" || event.type === "user.updated") {
      const u = event.data;
      const email =
        u.email_addresses?.find((e) => e.id === u.primary_email_address_id)?.email_address ??
        u.email_addresses?.[0]?.email_address ??
        null;
      await upsertUserFromClerk({
        clerkUserId: u.id,
        email,
        fullName: [u.first_name, u.last_name].filter(Boolean).join(" ") || null,
        avatarUrl: u.image_url ?? null,
      });
    } else if (event.type === "user.deleted" && event.data.id) {
      await deleteUserByClerkId(event.data.id);
    }
    res.json({ received: true });
  } catch (error) {
    console.error("Clerk webhook handling failed", error);
    res.status(500).json({ message: "Webhook handling failed" });
  }
}
