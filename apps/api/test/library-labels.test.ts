import {
  normalizeTags,
  checkMetadata,
  parseMetadataFilter,
  parseTagFilter,
  MAX_TAGS,
} from "@server/modules/v1/videos/labels";
import { describe, expect, it } from "vitest";

describe("video tags", () => {
  it("are trimmed, lowercased and kept once each, in order", () => {
    expect(normalizeTags(["  Onboarding ", "Sales   Demo", "onboarding"])).toEqual({
      ok: true,
      value: ["onboarding", "sales demo"],
    });
  });

  it("refuse empty tags, commas and too many", () => {
    expect(normalizeTags(["  "]).ok).toBe(false);
    expect(normalizeTags(["a,b"]).ok).toBe(false);
    expect(normalizeTags(Array.from({ length: MAX_TAGS + 1 }, (_, index) => `tag ${String(index)}`)).ok).toBe(false);
  });

  it("filter by comma-separated tags, normalized the same way", () => {
    expect(parseTagFilter("Sales Demo, onboarding,,ONBOARDING")).toEqual(["sales demo", "onboarding"]);
    expect(parseTagFilter(undefined)).toEqual([]);
  });
});

describe("custom metadata", () => {
  it("accepts plain keys and short values", () => {
    expect(checkMetadata({ customer_id: "cus_42", "course.level": "2" }).ok).toBe(true);
  });

  it("refuses odd keys and long values", () => {
    expect(checkMetadata({ "has space": "x" }).ok).toBe(false);
    expect(checkMetadata({ key: "x".repeat(501) }).ok).toBe(false);
  });

  it("filters by metadata[key]=value pairs from the URL", () => {
    const search = new URLSearchParams("metadata[customer_id]=cus_42&metadata[tier]=gold&tag=a");
    expect(parseMetadataFilter(search)).toEqual({ ok: true, value: { customer_id: "cus_42", tier: "gold" } });
    expect(parseMetadataFilter(new URLSearchParams("metadata[bad key]=1")).ok).toBe(false);
  });
});
