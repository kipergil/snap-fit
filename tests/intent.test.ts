import { describe, expect, it } from "vitest";
import { INTENTS, PRELOVED_FIRST_INTENTS } from "../shared/enums.js";
import { eventInput } from "../server/services/events.js";

describe("shopping intent", () => {
  it("pre-loved-first intents are real intents", () => {
    for (const i of PRELOVED_FIRST_INTENTS) expect(INTENTS).toContain(i);
  });

  it("events carry intent and a plain utm source", () => {
    const e = eventInput.parse({ type: "intent_set", intent: "thrift", utmSource: "instagram" });
    expect(e).toMatchObject({ intent: "thrift", utmSource: "instagram" });
  });

  it("events carry the paywall A/B variant", () => {
    expect(eventInput.parse({ type: "paywall_view", variant: "plus" }).variant).toBe("plus");
    expect(() => eventInput.parse({ type: "paywall_view", variant: "other" })).toThrow();
  });

  it("rejects unknown intents and odd utm values", () => {
    expect(() => eventInput.parse({ type: "shop_click", intent: "stealing" })).toThrow();
    expect(() => eventInput.parse({ type: "shop_click", utmSource: "<script>" })).toThrow();
  });
});
