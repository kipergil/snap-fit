import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS, describeLimit } from "../shared/plans.js";
import { computeQuota, nextStep, windowStart } from "../shared/quota.js";
import { localDay, nextLocalMidnight, zonedMidnight } from "../shared/time.js";

describe("time helpers", () => {
  it("uses the local calendar day", () => {
    // 22:30 UTC on 1 Jun is already 2 Jun in Istanbul (UTC+3) but still 1 Jun, 23:30, in London (BST).
    const d = new Date("2026-06-01T22:30:00Z");
    expect(localDay(d, "Europe/Istanbul")).toBe("2026-06-02");
    expect(localDay(d, "Europe/London")).toBe("2026-06-01");
  });

  it("finds local midnight across DST", () => {
    expect(zonedMidnight("2026-07-01", "Europe/London").toISOString()).toBe("2026-06-30T23:00:00.000Z");
    expect(zonedMidnight("2026-12-01", "Europe/London").toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(zonedMidnight("2026-12-01", "Europe/Istanbul").toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(nextLocalMidnight(new Date("2026-03-29T12:00:00Z"), "Europe/London").toISOString()).toBe(
      "2026-03-29T23:00:00.000Z",
    );
  });
});

describe("computeQuota", () => {
  const now = new Date("2026-12-08T10:00:00Z");

  it("counts remaining scans and the daily reset", () => {
    const q = computeQuota({ plan: "basic", limit: DEFAULT_LIMITS.basic, used: 4, now, timeZone: "Europe/London" });
    expect(q).toMatchObject({ plan: "basic", limit: 10, used: 4, remaining: 6, window: "day" });
    expect(q.resetsAt).toBe("2026-12-09T00:00:00.000Z");
  });

  it("frees an hourly slot an hour after the oldest call", () => {
    const oldest = new Date("2026-12-08T09:20:00Z");
    const q = computeQuota({ plan: "premium", limit: DEFAULT_LIMITS.premium, used: 10, now, timeZone: "Europe/London", oldestInWindow: oldest });
    expect(q.remaining).toBe(0);
    expect(q.resetsAt).toBe("2026-12-08T10:20:00.000Z");
  });

  it("never goes negative and guests never reset", () => {
    const q = computeQuota({ plan: "guest", limit: DEFAULT_LIMITS.guest, used: 5, now, timeZone: "Europe/London" });
    expect(q.remaining).toBe(0);
    expect(q.resetsAt).toBeNull();
  });

  it("knows the rolling window and next steps", () => {
    expect(windowStart("hour", now)?.toISOString()).toBe("2026-12-08T09:00:00.000Z");
    expect(windowStart("day", now)).toBeNull();
    expect(nextStep("guest")).toBe("signin");
    expect(nextStep("free")).toBe("upgrade");
    expect(nextStep("basic")).toBe("upgrade");
    expect(nextStep("premium")).toBe("wait");
    expect(describeLimit(DEFAULT_LIMITS.premium)).toBe("10 scans an hour");
  });
});
