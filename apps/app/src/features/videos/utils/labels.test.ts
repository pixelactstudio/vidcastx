import { describe, expect, it } from "vitest";

import { metadataToText, parseMetadataText, parseTagsText, tagsToText, toLocalInputValue } from "./labels";

describe("tags text", () => {
  it("splits on commas, normalizes and keeps each once", () => {
    expect(parseTagsText(" Sales  Demo, q4,, Q4 ")).toEqual({ ok: true, value: ["sales demo", "q4"] });
    expect(tagsToText(["a", "b c"])).toBe("a, b c");
  });

  it("refuses too many or too long tags", () => {
    expect(parseTagsText(Array.from({ length: 21 }, (_, i) => `t${String(i)}`).join(",")).ok).toBe(false);
    expect(parseTagsText("x".repeat(51)).ok).toBe(false);
  });
});

describe("metadata text", () => {
  it("reads key=value lines and writes them back", () => {
    const parsed = parseMetadataText("customer_id = cus_42\n\ntier=gold=plus");
    expect(parsed).toEqual({ ok: true, value: { customer_id: "cus_42", tier: "gold=plus" } });
    expect(metadataToText({ a: "1", b: "2" })).toBe("a=1\nb=2");
  });

  it("names the line that is wrong", () => {
    expect(parseMetadataText("ok=1\nno separator")).toEqual({ ok: false, error: "Line 2: write key=value" });
    expect(parseMetadataText("bad key=1").ok).toBe(false);
  });
});

describe("datetime-local values", () => {
  it("use the browser's time zone", () => {
    expect(toLocalInputValue(new Date(2030, 0, 2, 9, 5))).toBe("2030-01-02T09:05");
    expect(toLocalInputValue(null)).toBe("");
  });
});
