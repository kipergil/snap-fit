import { describe, expect, it } from "vitest";
import { effectivePlan, extendPass, passActive, planCatalog } from "../shared/plans.js";
import { nextStep } from "../shared/quota.js";
import { planForPriceId, type PriceIds } from "../server/lib/subscription-sync.js";
import { mockSubscriptionFields } from "../server/lib/mock-billing.js";

const now = new Date("2026-12-08T12:00:00Z");
const later = "2026-12-10T12:00:00.000Z";
const earlier = "2026-12-01T12:00:00.000Z";

describe("7-day Pass", () => {
  it("is active only until pass_until", () => {
    expect(passActive(later, now)).toBe(true);
    expect(passActive(earlier, now)).toBe(false);
    expect(passActive(null, now)).toBe(false);
  });

  it("lifts Free and Plus to the pass limit, but not Premium", () => {
    expect(effectivePlan({ plan: "free", pass_until: later }, now)).toBe("pass");
    expect(effectivePlan({ plan: "basic", pass_until: later }, now)).toBe("pass");
    expect(effectivePlan({ plan: "premium", pass_until: later }, now)).toBe("premium");
    expect(effectivePlan({ plan: "free", pass_until: earlier }, now)).toBe("free");
  });

  it("extends from now, or on top of time left", () => {
    expect(extendPass(null, 7, now)).toBe("2026-12-15T12:00:00.000Z");
    expect(extendPass(earlier, 7, now)).toBe("2026-12-15T12:00:00.000Z");
    expect(extendPass(later, 7, now)).toBe("2026-12-17T12:00:00.000Z");
  });

  it("a pass holder out of scans waits; Plus can buy a pass", () => {
    expect(nextStep("pass")).toBe("wait");
    expect(nextStep("basic")).toBe("upgrade");
  });

  it("is offered as a one-off and Premium is hidden", () => {
    const plans = planCatalog();
    expect(plans.find((p) => p.id === "pass")).toMatchObject({ once: true, days: 7 });
    expect(plans.find((p) => p.id === "basic")?.name).toBe("Plus");
    expect(plans.find((p) => p.id === "premium")?.hidden).toBe(true);
  });
});

describe("Plus yearly", () => {
  const prices: PriceIds = {
    basic: { gbp: "m_gbp", try: "m_try", gbpYear: "y_gbp", tryYear: "y_try" },
    premium: { gbp: "p_gbp", try: null },
  };
  it("yearly prices map to the same plan", () => {
    expect(planForPriceId("y_gbp", prices)).toBe("basic");
    expect(planForPriceId("y_try", prices)).toBe("basic");
    expect(planForPriceId("nope", prices)).toBe(null);
  });
  it("mock yearly lasts a year", () => {
    expect(mockSubscriptionFields("basic", "u1", now, "year").current_period_end).toBe("2027-12-08T12:00:00.000Z");
  });
});

import { isPaidPlan } from "../shared/plans.js";
describe("paid perks", () => {
  it("Pass, Plus and Premium get deep scan and full history; Free and guests don't", () => {
    expect(["pass", "basic", "premium"].every((p) => isPaidPlan(p as never))).toBe(true);
    expect(isPaidPlan("free")).toBe(false);
    expect(isPaidPlan("guest")).toBe(false);
  });
});
