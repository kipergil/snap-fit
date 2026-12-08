import { aggregate, createItem, readItems, updateItem, updateItems } from "@directus/sdk";
import { COUNTED_AI_CALL_STATUS, TIMEZONES, type AiCallKind, type AiCallStatus, type Country } from "../../shared/enums.js";
import type { SnapStealAiCallRow } from "../../shared/directus-schema.js";
import { effectivePlan, isPaidPlan } from "../../shared/plans.js";
import { computeQuota, nextStep, windowStart, type Quota } from "../../shared/quota.js";
import { localDay } from "../../shared/time.js";
import { config } from "../config.js";
import { getServiceDirectusClient } from "../lib/directus.js";
import type { GuestKeys } from "../lib/guest.js";
import { HttpError } from "../lib/http.js";
import type { User } from "./users.js";

/**
 * Scan quota, counted from snapsteal_ai_calls rows (pintogather's aiUsage
 * pattern). A row is reserved as "pending" before Claude is called, so two
 * quick taps can't both slip past the limit, then settled to ok/empty/failed.
 * Failed calls don't count. "Add item" calls are free up to
 * ITEM_CALLS_PER_SCAN per photo.
 */

const CALLS = "snapsteal_ai_calls" as const;

export interface Caller {
  user: User | null;
  guest: GuestKeys;
}

type Filter = Record<string, unknown>;

async function countCalls(filter: Filter): Promise<number> {
  const result = await getServiceDirectusClient().request(
    aggregate(CALLS, { aggregate: { count: "*" }, query: { filter } as never }),
  );
  const first = (result as unknown as { count: string | number }[])[0];
  return Number(first?.count ?? 0);
}

const counted = { status: { _in: [...COUNTED_AI_CALL_STATUS] } };

function ownerFilter(caller: Caller): Filter | null {
  if (caller.user) return { user: { _eq: caller.user.id } };
  if (caller.guest.device) return { guest_device: { _eq: caller.guest.device } };
  return null;
}

export async function getQuota(caller: Caller, region: Country, now = new Date()): Promise<Quota> {
  const plan = caller.user ? effectivePlan(caller.user, now) : "guest";
  const limit = config().limits[plan];
  const timeZone = TIMEZONES[caller.user?.country ?? region];
  const owner = ownerFilter(caller);
  if (!owner) return computeQuota({ plan, limit, used: limit.scans, now, timeZone });

  const filter: Filter = { _and: [owner, counted, { kind: { _eq: "outfit" } }] };
  if (limit.window === "day") (filter._and as Filter[]).push({ day: { _eq: localDay(now, timeZone) } });
  const since = windowStart(limit.window, now);
  if (since) (filter._and as Filter[]).push({ date_created: { _gte: since.toISOString() } });

  const used = await countCalls(filter);
  let oldestInWindow: Date | null = null;
  if (limit.window === "hour" && used > 0) {
    const rows = await getServiceDirectusClient().request(
      readItems(CALLS, { filter: filter as never, sort: ["date_created"], limit: 1, fields: ["date_created"] }),
    );
    const first = rows[0]?.date_created;
    oldestInWindow = first ? new Date(first) : null;
  }
  return computeQuota({ plan, limit, used, now, timeZone, oldestInWindow });
}

/** Guests are also capped per IP per day so clearing storage doesn't reset them. */
async function guestIpUsedToday(ip: string, now: Date, timeZone: string): Promise<number> {
  return countCalls({
    _and: [{ guest_ip: { _eq: ip } }, { user: { _null: true } }, counted, { kind: { _eq: "outfit" } }, { day: { _eq: localDay(now, timeZone) } }],
  });
}

export interface Reservation {
  id: string;
  startedAt: number;
  /** Deep scan: paid plans get a higher-effort analysis. */
  deep: boolean;
}

/** "Add item" calls allowed per photo for a plan. */
export function itemCallsFor(plan: Parameters<typeof isPaidPlan>[0]): number {
  return isPaidPlan(plan) ? config().ITEM_CALLS_PER_SCAN : config().ITEM_CALLS_FREE;
}

/**
 * Checks the limit and reserves one call. Throws 402 with the quota and what
 * to do next when the caller is out of scans.
 */
export async function reserveCall(
  caller: Caller,
  input: { kind: AiCallKind; region: Country; scanClientId: string | null },
  now = new Date(),
): Promise<Reservation> {
  const plan = caller.user ? effectivePlan(caller.user, now) : "guest";
  const timeZone = TIMEZONES[caller.user?.country ?? input.region];

  if (!caller.user && !caller.guest.device) {
    throw new HttpError(400, "Missing guest id. Reload the page and try again.");
  }

  // Limits only apply once sign-in exists (Clerk keys set); before that every call is just logged.
  if (input.kind === "outfit" && config().clerkEnabled) {
    const quota = await getQuota(caller, input.region, now);
    if (quota.remaining <= 0) {
      throw new HttpError(402, "You've used all your scans for now.", { quota, needs: nextStep(plan) });
    }
    if (!caller.user && caller.guest.ip) {
      const ipUsed = await guestIpUsedToday(caller.guest.ip, now, timeZone);
      if (ipUsed >= config().GUEST_IP_DAILY_LIMIT) {
        throw new HttpError(402, "Sign in to keep scanning.", { quota: { ...quota, remaining: 0 }, needs: "signin" });
      }
    }
  } else if (input.kind === "item") {
    // "Add a missed item": free, but only a few per photo, and only for a photo this caller scanned.
    if (!input.scanClientId) throw new HttpError(400, "Missing scan id.");
    const owner = ownerFilter(caller)!;
    const scans = await countCalls({
      _and: [owner, counted, { kind: { _eq: "outfit" } }, { scan_client_id: { _eq: input.scanClientId } }],
    });
    if (scans === 0) throw new HttpError(403, "Scan the photo first, then add items to it.");
    const items = await countCalls({
      _and: [owner, counted, { kind: { _eq: "item" } }, { scan_client_id: { _eq: input.scanClientId } }],
    });
    const allowed = itemCallsFor(plan);
    if (items >= allowed) {
      throw new HttpError(
        isPaidPlan(plan) ? 429 : 402,
        `You can add ${allowed === 1 ? "1 item" : `up to ${allowed} items`} by hand per photo${isPaidPlan(plan) ? "" : " on Free"}.`,
        isPaidPlan(plan) ? undefined : { needs: "upgrade", perk: "items" },
      );
    }
  }

  const row = await getServiceDirectusClient().request(
    createItem(CALLS, {
      user: caller.user?.id ?? null,
      guest_device: caller.user ? null : caller.guest.device,
      guest_ip: caller.user ? null : caller.guest.ip,
      scan_client_id: input.scanClientId,
      kind: input.kind,
      status: "pending",
      plan,
      deep: isPaidPlan(plan),
      region: input.region,
      day: localDay(now, timeZone),
    }),
  );
  return { id: (row as SnapStealAiCallRow).id, startedAt: Date.now(), deep: isPaidPlan(plan) };
}

export async function settleCall(
  reservation: Reservation,
  outcome: { status: Exclude<AiCallStatus, "pending">; model?: string; inputTokens?: number; outputTokens?: number; error?: string },
): Promise<void> {
  await getServiceDirectusClient().request(
    updateItem(CALLS, reservation.id, {
      status: outcome.status,
      model: outcome.model ?? null,
      input_tokens: outcome.inputTokens ?? null,
      output_tokens: outcome.outputTokens ?? null,
      duration_ms: Date.now() - reservation.startedAt,
      error: outcome.error ? outcome.error.slice(0, 500) : null,
    }),
  );
}

/** Once a scan is saved to history, link its AI calls to the scan row for reporting. */
export async function linkCallsToScan(userId: string, scanClientId: string, scanId: string): Promise<void> {
  const rows = await getServiceDirectusClient().request(
    readItems(CALLS, {
      filter: { _and: [{ user: { _eq: userId } }, { scan_client_id: { _eq: scanClientId } }, { scan: { _null: true } }] },
      fields: ["id"],
      limit: 50,
    }),
  );
  const ids = rows.map((r) => r.id as string);
  if (ids.length) await getServiceDirectusClient().request(updateItems(CALLS, ids, { scan: scanId }));
}
