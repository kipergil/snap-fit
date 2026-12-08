import { createItems } from "@directus/sdk";
import { z } from "zod";
import { COUNTRIES, EVENT_TYPES, INTENTS, PAYWALL_VARIANTS } from "../../shared/enums.js";
import { getServiceDirectusClient } from "../lib/directus.js";
import type { Caller } from "./usage.js";
import { resolveEventLinks } from "./history.js";

/**
 * KPI / usage events (shop clicks, saves, plan views…). Only ids and labels
 * are stored: never photos or free text beyond the search query the user
 * clicked through with.
 */

export const eventInput = z.object({
  type: z.enum(EVENT_TYPES),
  shop: z.string().max(64).nullish(),
  tier: z.enum(["best", "less", "used"]).nullish(),
  query: z.string().max(300).nullish(),
  region: z.enum(COUNTRIES).nullish(),
  scanId: z.string().max(64).nullish(),
  itemId: z.string().max(64).nullish(),
  savedId: z.string().max(160).nullish(),
  intent: z.enum(INTENTS).nullish(),
  variant: z.enum(PAYWALL_VARIANTS).nullish(),
  utmSource: z
    .string()
    .max(64)
    .regex(/^[\w.\-+ ]*$/)
    .nullish(),
});
export const eventsBody = z.union([eventInput, z.object({ events: z.array(eventInput).min(1).max(20) })]);
export type EventInput = z.infer<typeof eventInput>;

export async function recordEvents(caller: Caller, events: EventInput[]): Promise<void> {
  const rows = [];
  for (const e of events) {
    const links = caller.user
      ? await resolveEventLinks(caller.user.id, e)
      : { scan: null, scan_item: null, saved_item: null };
    rows.push({
      type: e.type,
      user: caller.user?.id ?? null,
      guest_device: caller.user ? null : caller.guest.device,
      shop: e.shop ?? null,
      tier: e.tier ?? null,
      query: e.query ?? null,
      region: e.region ?? null,
      // The account's saved intent wins; guests send theirs from the browser.
      intent: caller.user?.intent ?? e.intent ?? null,
      utm_source: caller.user?.utm_source ?? e.utmSource ?? null,
      variant: e.variant ?? null,
      ...links,
    });
  }
  await getServiceDirectusClient().request(createItems("snapsteal_events", rows));
}
