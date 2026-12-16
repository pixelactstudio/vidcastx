import { describe, expect, it } from "vitest";

import { CaptionTranslateSchema, CaptionUploadSchema, captionUploadBody, parseLanguageList } from "./caption-schema";

describe("CaptionUploadSchema", () => {
  it("accepts language tags with subtags and an empty label", () => {
    expect(CaptionUploadSchema.safeParse({ language: "pt-BR", label: "" }).success).toBe(true);
    expect(CaptionUploadSchema.safeParse({ language: " en ", label: "English (SDH)" }).success).toBe(true);
  });

  it("refuses a language name or a long label", () => {
    expect(CaptionUploadSchema.safeParse({ language: "English", label: "" }).success).toBe(false);
    expect(CaptionUploadSchema.safeParse({ language: "en", label: "x".repeat(101) }).success).toBe(false);
  });
});

describe("captionUploadBody", () => {
  it("leaves an empty label out so the API names the language", () => {
    expect(captionUploadBody({ language: " es ", label: "  " }, "WEBVTT")).toEqual({ language: "es", vtt: "WEBVTT" });
  });

  it("keeps a label", () => {
    expect(captionUploadBody({ language: "es", label: " Español " }, "WEBVTT")).toEqual({
      language: "es",
      label: "Español",
      vtt: "WEBVTT",
    });
  });

  it("sends an .srt file as srt", () => {
    expect(
      captionUploadBody({ language: "en", label: "" }, "1\n00:00:01,000 --> 00:00:02,000\nHi", "talk.SRT"),
    ).toEqual({
      language: "en",
      srt: "1\n00:00:01,000 --> 00:00:02,000\nHi",
    });
  });
});

describe("parseLanguageList", () => {
  it("splits on commas and spaces and keeps each language once", () => {
    expect(parseLanguageList(" es, fr de,,es pt-BR ")).toEqual(["es", "fr", "de", "pt-BR"]);
    expect(parseLanguageList("  ")).toEqual([]);
  });
});

describe("CaptionTranslateSchema", () => {
  it("accepts a list of language codes", () => {
    expect(CaptionTranslateSchema.safeParse({ languages: "es, fr" }).success).toBe(true);
  });

  it("refuses an empty list, a language name or too many languages", () => {
    expect(CaptionTranslateSchema.safeParse({ languages: " " }).success).toBe(false);
    expect(CaptionTranslateSchema.safeParse({ languages: "es, Spanish" }).success).toBe(false);
    const many = Array.from({ length: 21 }, (_, index) => `l${String.fromCodePoint(97 + index)}`).join(",");
    expect(CaptionTranslateSchema.safeParse({ languages: many }).success).toBe(false);
  });
});
