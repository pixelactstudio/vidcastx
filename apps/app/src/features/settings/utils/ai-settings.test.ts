import { describe, expect, it } from "vitest";

import {
  extractionPatch,
  formatMinutes,
  formatUsd,
  limitsPatch,
  outputsPatch,
  percentOf,
  usageStageName,
} from "./ai-settings";

describe("AI settings patches", () => {
  it("turns empty limits into null and numbers into numbers", () => {
    expect(limitsPatch({ monthlyMinutesLimit: "", monthlyCostLimitUsd: " " })).toEqual({
      monthlyMinutesLimit: null,
      monthlyCostLimitUsd: null,
    });
    expect(limitsPatch({ monthlyMinutesLimit: "600", monthlyCostLimitUsd: "12.50" })).toEqual({
      monthlyMinutesLimit: 600,
      monthlyCostLimitUsd: 12.5,
    });
  });

  it("drops blank instructions", () => {
    expect(outputsPatch({ tagsEnabled: true, instructions: "  ", keywords: ["HLS"] })).toEqual({
      tagsEnabled: true,
      instructions: null,
      keywords: ["HLS"],
    });
  });

  it("parses the extraction schema text", () => {
    expect(
      extractionPatch({ extract: true, extractionPrompt: "Who speaks?", extractionSchema: '{"type":"object"}' }),
    ).toEqual({
      extractionPrompt: "Who speaks?",
      extractionSchema: { type: "object" },
    });
    expect(extractionPatch({ extract: false, extractionPrompt: "Who?", extractionSchema: "" })).toEqual({
      extractionPrompt: null,
      extractionSchema: null,
    });
    expect(() => extractionPatch({ extract: true, extractionPrompt: "x", extractionSchema: "[1]" })).toThrow(TypeError);
  });
});

describe("AI usage formatting", () => {
  it("formats dollars, minutes and shares of a limit", () => {
    expect(formatUsd(0.004)).toBe("<$0.01");
    expect(formatUsd(1250)).toBe("$1,250.00");
    expect(formatMinutes(750)).toBe("12.5 min");
    expect(percentOf(30, 60)).toBe(50);
    expect(percentOf(90, 60)).toBe(100);
    expect(percentOf(1, 0)).toBe(100);
    expect(percentOf(1, null)).toBeNull();
  });

  it("names each stage", () => {
    expect(usageStageName("generate_tags")).toBe("Tags");
    expect(usageStageName("something_new")).toBe("something_new");
  });
});
