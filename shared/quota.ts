import type { Plan } from "./enums.js";
import type { PlanLimit, QuotaWindow } from "./plans.js";
import { nextLocalMidnight } from "./time.js";

/** What the client shows in the header chip and the Account card. */
export interface Quota {
  plan: Plan | "guest";
  window: QuotaWindow;
  limit: number;
  used: number;
  remaining: number;
  /** ISO time the next scan frees up, or null when nothing is used up / never resets. */
  resetsAt: string | null;
}

/**
 * Pure quota maths — the Directus counting lives in server/services/usage.ts.
 * `oldestInWindow` is only used for the rolling hourly window: a slot frees
 * up exactly one hour after the oldest counted call in that hour.
 */
export function computeQuota(input: {
  plan: Plan | "guest";
  limit: PlanLimit;
  used: number;
  now: Date;
  timeZone: string;
  oldestInWindow?: Date | null;
}): Quota {
  const { plan, limit, used, now, timeZone } = input;
  const remaining = Math.max(0, limit.scans - used);
  let resetsAt: string | null = null;
  if (used > 0) {
    if (limit.window === "day") resetsAt = nextLocalMidnight(now, timeZone).toISOString();
    if (limit.window === "hour" && input.oldestInWindow) {
      resetsAt = new Date(input.oldestInWindow.getTime() + 60 * 60 * 1000).toISOString();
    }
  }
  return { plan, window: limit.window, limit: limit.scans, used, remaining, resetsAt };
}

/** Start of the counting window for a limit, or null for "total". */
export function windowStart(window: QuotaWindow, now: Date): Date | null {
  if (window === "hour") return new Date(now.getTime() - 60 * 60 * 1000);
  return null;
}

/** What a limited user can do next: guests sign in, Free and Plus can buy more, a Pass or Premium waits. */
export function nextStep(plan: Plan | "guest"): "signin" | "upgrade" | "wait" {
  if (plan === "guest") return "signin";
  if (plan === "premium" || plan === "pass") return "wait";
  return "upgrade";
}
