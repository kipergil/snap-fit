import { describe, expect, it } from "vitest";
import { parseModelJson, resultStatus, scanPrompt } from "../shared/prompts.js";

describe("prompts", () => {
  it("writes search words in Turkish for Türkiye", () => {
    expect(scanPrompt("tr", "women")).toContain("Turkish");
    expect(scanPrompt("tr", "women")).toContain("women's clothing");
    expect(scanPrompt("uk", "")).not.toContain("Turkish");
  });

  it("parses JSON wrapped in prose", () => {
    expect(parseModelJson('Here you go:\n{"items":[]}\nThanks')).toEqual({ items: [] });
    expect(parseModelJson("no json")).toBeNull();
  });

  it("classifies results", () => {
    expect(resultStatus("outfit", '{"items":[{"name":"Coat"}]}')).toBe("ok");
    expect(resultStatus("outfit", '{"items":[]}')).toBe("empty");
    expect(resultStatus("item", '{"item":null}')).toBe("empty");
    expect(resultStatus("item", '{"item":{"name":"Bag"}}')).toBe("ok");
  });
});
