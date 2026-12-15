import { describe, expect, it } from "vitest";
import { itemPrompt, parseModelJson, resultStatus, scanPrompt } from "../shared/prompts.js";

describe("prompts", () => {
  it("asks for English and Turkish search words in every country", () => {
    for (const region of ["uk", "tr"] as const) {
      const p = scanPrompt(region, "women");
      expect(p).toContain('"tr":{"name":"","noun"');
      expect(p).toContain("Turkish shops");
      expect(p).toContain("loanwords");
      expect(p).toContain("women's clothing");
      expect(itemPrompt(region, "")).toContain('"tr":{"name":"","noun"');
    }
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
