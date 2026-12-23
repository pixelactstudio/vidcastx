import { describe, expect, it } from "vitest";

import type { OrganizationSettings } from "./organization-defaults";
import { defaultsSummary } from "./defaults-summary";
import {
  AiDefaultsSchema,
  BrandingSchema,
  PlaybackRestrictionsSchema,
  RetentionDefaultsSchema,
  ViewerPagesSchema,
} from "../validator/organization-defaults-schema";
import {
  aiPatch,
  aiValues,
  videoPatch,
  videoValues,
  brandingPatch,
  brandingValues,
  livePatch,
  liveValues,
  mediaPatch,
  mediaValues,
  restrictionsPatch,
  restrictionsValues,
  retentionPatch,
  retentionValues,
  viewerPagesPatch,
  viewerPagesValues,
} from "./organization-defaults";

const settings: OrganizationSettings = {
  defaultVisibility: "private",
  defaultFolderId: null,
  requireReview: false,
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
  liveCaptionsEnabled: false,
  encodingPreset: null,
  brandName: null,
  brandAccentColor: "#112233",
  showViewCount: true,
  brandLogoUrl: null,
  requireTwoFactor: false,
  brandPlayerColor: null,
  watchPageEnabled: true,
  embedEnabled: true,
  embedDomains: ["example.com", "*.acme.io"],
  ipAllowList: null,
  ipDenyList: ["203.0.113.0/24"],
  updatedAt: new Date("2026-12-10T00:00:00Z"),
  instanceDefaults: {
    captionLanguages: ["es", "fr"],
    trashRetentionDays: 30,
    sourceRetentionDays: 0,
    playbackTokenTtlSeconds: 3600,
    liveDvrMaxSeconds: 14_400,
  },
};

describe("Media section", () => {
  it("reads unset defaults as no downloads and the server's resolution", () => {
    expect(mediaValues(settings)).toEqual({
      defaultMp4Support: "none",
      maxResolution: "",
      encodingPreset: "standard",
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
    expect(aiValues(settings)).toMatchObject({ ownLanguages: false, captionLanguages: ["es", "fr"] });
    expect(aiPatch(aiValues(settings)).captionLanguages).toBeNull();
  });

  it("sends the organization's languages, an empty list included", () => {
    expect(
      aiPatch({ ...aiValues(settings), ownLanguages: true, captionLanguages: ["de", "it"] }).captionLanguages,
    ).toEqual(["de", "it"]);
    expect(aiPatch({ ...aiValues(settings), ownLanguages: true, captionLanguages: [] }).captionLanguages).toEqual([]);
  });

  it("refuses anything that is not a language tag", () => {
    expect(AiDefaultsSchema.safeParse({ ...aiValues(settings), captionLanguages: ["es", "Spanish"] }).success).toBe(
      false,
    );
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
    expect(values).toEqual({ brandName: "", brandAccentColor: "#112233", brandPlayerColor: "", brandLogoUrl: "" });
    expect(brandingPatch({ ...values, brandName: " Acme ", brandPlayerColor: "#abcdef" })).toEqual({
      brandName: "Acme",
      brandAccentColor: "#112233",
      brandPlayerColor: "#abcdef",
      brandLogoUrl: null,
    });
  });

  it("takes only #rrggbb colours and https logos", () => {
    expect(BrandingSchema.safeParse({ ...brandingValues(settings), brandAccentColor: "red" }).success).toBe(false);
    expect(BrandingSchema.safeParse({ ...brandingValues(settings), brandPlayerColor: "#12345" }).success).toBe(false);
    expect(BrandingSchema.safeParse({ ...brandingValues(settings), brandLogoUrl: "http://x.dev/l.png" }).success).toBe(
      false,
    );
  });
});

describe("video section", () => {
  it("carries the review requirement both ways", () => {
    expect(videoValues({ ...settings, requireReview: true })).toMatchObject({ requireReview: true });
    expect(videoPatch({ defaultVisibility: "public", defaultFolderId: null, requireReview: true })).toEqual({
      defaultVisibility: "public",
      defaultFolderId: null,
      requireReview: true,
    });
  });
});

describe("watch page and embeds section", () => {
  it("shows the domains one per line and stores an empty list as null", () => {
    const values = viewerPagesValues(settings);
    expect(values).toEqual({
      watchPageEnabled: true,
      showViewCount: true,
      embedEnabled: true,
      embedDomains: "example.com\n*.acme.io",
    });
    expect(viewerPagesPatch({ ...values, embedEnabled: false })).toEqual({
      watchPageEnabled: true,
      showViewCount: true,
      embedEnabled: false,
      embedDomains: ["example.com", "*.acme.io"],
    });
    expect(viewerPagesPatch({ ...values, embedDomains: " \n " }).embedDomains).toBeNull();
  });

  it("refuses a URL where a host name belongs", () => {
    expect(ViewerPagesSchema.safeParse({ ...viewerPagesValues(settings), embedDomains: "https://x.dev" }).success).toBe(
      false,
    );
  });
});

describe("playback restrictions section", () => {
  it("round-trips the address lists", () => {
    const values = restrictionsValues(settings);
    expect(values).toEqual({ ipAllowList: "", ipDenyList: "203.0.113.0/24" });
    expect(restrictionsPatch({ ipAllowList: "10.0.0.0/8, 192.168.1.1", ipDenyList: "" })).toEqual({
      ipAllowList: ["10.0.0.0/8", "192.168.1.1"],
      ipDenyList: null,
    });
  });

  it("refuses an entry that is not an address", () => {
    expect(PlaybackRestrictionsSchema.safeParse({ ipAllowList: "office wifi", ipDenyList: "" }).success).toBe(false);
  });
});

describe("defaultsSummary", () => {
  it("says each default in words, with the server's value where none is set", () => {
    const summary = defaultsSummary(settings, "Library, no folder");

    expect(summary["new-videos"]).toContainEqual({ label: "Visibility", value: "Private" });
    expect(summary.ai).toContainEqual({ label: "Makes", value: "Transcript and captions, chapters, summary" });
    expect(summary.ai).toContainEqual({ label: "Translates captions into", value: "Spanish, French" });
    expect(summary.retention).toContainEqual({ label: "Original files", value: "Kept forever" });
    expect(summary.retention).toContainEqual({ label: "Playback tokens", value: "Last 30 minutes" });
    expect(summary.live).toContainEqual({ label: "Viewers can go back", value: "10 minutes" });
  });

  it("starts the list of what AI makes with a capital, whatever comes first", () => {
    const summary = defaultsSummary({ ...settings, aiCaptions: false, aiSummary: false }, "Talks");

    expect(summary.ai).toContainEqual({ label: "Makes", value: "Chapters" });
    expect(summary["new-videos"]).toContainEqual({ label: "Folder", value: "Talks" });
  });
});
