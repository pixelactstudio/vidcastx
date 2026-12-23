import { describe, expect, it } from "vitest";

import {
  answerFields,
  extractionPatch,
  formatMinutes,
  formatUsd,
  limitsPatch,
  outputsPatch,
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

  it("parses the schema text, and asks nothing without a question", () => {
    expect(extractionPatch({ extractionPrompt: "Who speaks?", extractionSchema: '{"type":"object"}' })).toEqual({
      extractionPrompt: "Who speaks?",
      extractionSchema: { type: "object" },
    });
    expect(extractionPatch({ extractionPrompt: "  ", extractionSchema: "" })).toEqual({
      extractionPrompt: null,
      extractionSchema: null,
    });
    expect(() => extractionPatch({ extractionPrompt: "x", extractionSchema: "[1]" })).toThrow(TypeError);
  });

  it("names the fields of the answer", () => {
    expect(answerFields({ type: "object", properties: { animals: {}, places: {} } })).toBe("animals, places");
    expect(answerFields(null)).toBe("");
  });
});

describe("AI usage formatting", () => {
  it("formats dollars and minutes", () => {
    expect(formatUsd(0.004)).toBe("<$0.01");
    expect(formatUsd(1250)).toBe("$1,250.00");
    expect(formatMinutes(750)).toBe("12.5 min");
  });

  it("names each stage", () => {
    expect(usageStageName("generate_tags")).toBe("Tags");
    expect(usageStageName("something_new")).toBe("something_new");
  });
});
