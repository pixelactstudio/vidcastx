import { describe, expect, it } from "vitest";

import { CaptionUploadSchema, captionUploadBody } from "./caption-schema";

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
});
