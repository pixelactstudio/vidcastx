import { describe, expect, it } from "vitest";

import type { OrganizationSettings } from "./organization-defaults";
import { AiDefaultsSchema, BrandingSchema, RetentionDefaultsSchema } from "../validator/organization-defaults-schema";
import {
  aiPatch,
  aiValues,
  brandingPatch,
  brandingValues,
  livePatch,
  liveValues,
  mediaPatch,
  mediaValues,
  parseLanguages,
  retentionPatch,
  retentionValues,
} from "./organization-defaults";

const settings: OrganizationSettings = {
  defaultVisibility: "private",
  defaultFolderId: null,
  aiEnabled: true,
  aiCaptions: true,
  aiChapters: true,
  aiSummary: true,
  aiTranslation: true,
  captionLanguages: null,
  trashRetentionDays: null,
  sourceRetentionDays: null,
  playbackTokenTtlSeconds: 1800,
  defaultMp4Support: null,
  maxResolution: null,
  hevcEnabled: false,
  av1Enabled: false,
  hlsEncryption: false,
  liveLatency: "standard",
  liveDvrWindowSeconds: 600,
  liveRecordingEnabled: true,
  liveReconnectWindowSeconds: 60,
  liveRecordingVisibility: null,
  brandName: null,
  brandAccentColor: "#112233",
  brandLogoUrl: null,
  updatedAt: new Date("2026-12-10T00:00:00Z"),
  instanceDefaults: {
    captionLanguages: ["es", "fr"],
    trashRetentionDays: 30,
    sourceRetentionDays: 0,
    playbackTokenTtlSeconds: 3600,
    liveDvrMaxSeconds: 14_400,
  },
};

describe("parseLanguages", () => {
  it("keeps distinct, trimmed tags in order", () => {
    expect(parseLanguages(" es, fr ,es,, pt-BR ")).toEqual(["es", "fr", "pt-BR"]);
  });
});

describe("Media section", () => {
  it("reads unset defaults as no downloads and the server's resolution", () => {
    expect(mediaValues(settings)).toEqual({
      defaultMp4Support: "none",
      maxResolution: "",
      hevcEnabled: false,
      av1Enabled: false,
      hlsEncryption: false,
    });
    expect(mediaPatch(mediaValues(settings))).toMatchObject({ defaultMp4Support: null, maxResolution: null });
  });

  it("round-trips every resolution and download choice", () => {
    for (const height of [720, 1080, 1440, 2160] as const) {
      const values = mediaValues({ ...settings, maxResolution: height, defaultMp4Support: "audio-only" });
      expect(values.maxResolution).toBe(String(height));
      expect(mediaPatch(values)).toMatchObject({ maxResolution: height, defaultMp4Support: "audio-only" });
    }
    expect(mediaValues({ ...settings, maxResolution: 480 }).maxResolution).toBe("");
  });
});

describe("AI section", () => {
  it("shows the server's languages until the organization chooses its own", () => {
    expect(aiValues(settings)).toMatchObject({ ownLanguages: false, captionLanguages: "es, fr" });
    expect(aiPatch(aiValues(settings)).captionLanguages).toBeNull();
  });

  it("sends the organization's languages, an empty list included", () => {
    expect(aiPatch({ ...aiValues(settings), ownLanguages: true, captionLanguages: "de, it" }).captionLanguages).toEqual(
      ["de", "it"],
    );
    expect(aiPatch({ ...aiValues(settings), ownLanguages: true, captionLanguages: "" }).captionLanguages).toEqual([]);
  });

  it("refuses anything that is not a language tag", () => {
    expect(AiDefaultsSchema.safeParse({ ...aiValues(settings), captionLanguages: "es, Spanish" }).success).toBe(false);
  });
});

describe("trash and token section", () => {
  it("shows empty for the server default and minutes for the token lifetime", () => {
    expect(retentionValues(settings)).toEqual({
      trashRetentionDays: "",
      sourceRetentionDays: "",
      playbackTokenTtlMinutes: "30",
    });
  });

  it("sends null for empty fields and seconds for the token lifetime", () => {
    expect(retentionPatch({ trashRetentionDays: "", sourceRetentionDays: "", playbackTokenTtlMinutes: "15" })).toEqual({
      trashRetentionDays: null,
      sourceRetentionDays: null,
      playbackTokenTtlSeconds: 900,
    });
    expect(retentionPatch({ trashRetentionDays: "7", sourceRetentionDays: "0", playbackTokenTtlMinutes: "" })).toEqual({
      trashRetentionDays: 7,
      sourceRetentionDays: 0,
      playbackTokenTtlSeconds: null,
    });
  });

  it("refuses values out of range", () => {
    expect(
      RetentionDefaultsSchema.safeParse({
        trashRetentionDays: "0",
        sourceRetentionDays: "",
        playbackTokenTtlMinutes: "",
      }).success,
    ).toBe(false);
    expect(
      RetentionDefaultsSchema.safeParse({
        trashRetentionDays: "2.5",
        sourceRetentionDays: "",
        playbackTokenTtlMinutes: "",
      }).success,
    ).toBe(false);
  });
});

describe("live section", () => {
  it("converts the DVR window to minutes and back, and 'same as the stream' to null", () => {
    const values = liveValues(settings);
    expect(values).toMatchObject({ liveDvrWindowMinutes: 10, liveRecordingVisibility: "stream" });
    expect(livePatch(values)).toMatchObject({ liveDvrWindowSeconds: 600, liveRecordingVisibility: null });
    expect(livePatch({ ...values, liveRecordingVisibility: "public" }).liveRecordingVisibility).toBe("public");
  });
});

describe("branding section", () => {
  it("turns empty fields into null", () => {
    const values = brandingValues(settings);
    expect(values).toEqual({ brandName: "", brandAccentColor: "#112233", brandLogoUrl: "" });
    expect(brandingPatch({ ...values, brandName: " Acme " })).toEqual({
      brandName: "Acme",
      brandAccentColor: "#112233",
      brandLogoUrl: null,
    });
  });

  it("takes only #rrggbb colours and https logos", () => {
    expect(BrandingSchema.safeParse({ ...brandingValues(settings), brandAccentColor: "red" }).success).toBe(false);
    expect(BrandingSchema.safeParse({ ...brandingValues(settings), brandLogoUrl: "http://x.dev/l.png" }).success).toBe(
      false,
    );
  });
});
