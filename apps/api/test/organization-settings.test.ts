import type { OrganizationSettingsRow } from "@server/modules/v1/organization-settings/service";
import { orgStages } from "@server/ai/org-stages";
import { defaultsFromRow } from "@server/modules/v1/organization-settings/service";
import { describe, expect, it } from "vitest";

const instance = {
  captionLanguages: ["es", "fr"],
  trashRetentionDays: 30,
  sourceRetentionDays: 0,
  playbackTokenTtlSeconds: 3600,
  liveDvrMaxSeconds: 4 * 3600,
};

/** A row as the table's column defaults create it. */
const row = (overrides: Partial<OrganizationSettingsRow> = {}): OrganizationSettingsRow => ({
  orgId: "org_test",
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
  playbackTokenTtlSeconds: null,
  defaultMp4Support: null,
  maxResolution: null,
  encodingPreset: null,
  hevcEnabled: false,
  av1Enabled: false,
  hlsEncryption: false,
  liveLatency: "standard",
  liveDvrWindowSeconds: 0,
  liveRecordingEnabled: true,
  liveReconnectWindowSeconds: 60,
  liveRecordingVisibility: null,
  liveCaptionsEnabled: false,
  requireReview: false,
  brandName: null,
  brandAccentColor: null,
  brandLogoUrl: null,
  requireTwoFactor: false,
  brandPlayerColor: null,
  watchPageEnabled: true,
  embedEnabled: true,
  showViewCount: true,
  embedDomains: null,
  ipAllowList: null,
  ipDenyList: null,
  videoRetentionDays: null,
  legalHoldAt: null,
  watermarkText: null,
  watermarkPosition: "bottom-right",
  watermarkOpacity: 60,
  createdAt: new Date("2026-12-10T00:00:00Z"),
  updatedAt: new Date("2026-12-10T00:00:00Z"),
  ...overrides,
});

describe("defaultsFromRow", () => {
  it("makes nothing beyond the H.264 ladder unless the organization asks (R2 media pipeline)", () => {
    expect(defaultsFromRow(row(), instance).media).toEqual({
      mp4Support: "none",
      maxResolution: null,
      encodingPreset: "standard",
      encodingPreset: null,
      codecs: [],
      encrypt: false,
    });
    const media = defaultsFromRow(
      row({
        defaultMp4Support: "audio-only",
        maxResolution: 2160,
        hevcEnabled: true,
        av1Enabled: true,
        hlsEncryption: true,
      }),
      instance,
    ).media;
    expect(media).toEqual({
      mp4Support: "audio-only",
      maxResolution: 2160,
      encodingPreset: "standard",
      codecs: ["hevc", "av1"],
      encrypt: true,
    });
  });

  it("falls back to the instance's defaults where the organization set none", () => {
    const defaults = defaultsFromRow(row(), instance);
    expect(defaults.video).toEqual({ visibility: "private", folderId: null });
    expect(defaults.ai.captionLanguages).toEqual(["es", "fr"]);
    expect(defaults.trashRetentionDays).toBe(30);
    expect(defaults.playbackTokenTtlSeconds).toBe(3600);
    expect(defaults.live).toEqual({
      visibility: "private",
      folderId: null,
      latency: "standard",
      dvrWindowSeconds: 0,
      recordingEnabled: true,
      reconnectWindowSeconds: 60,
      recordingVisibility: null,
      captions: false,
    });
    expect(defaults.requireReview).toBe(false);
  });

  it("carries the review requirement", () => {
    expect(defaultsFromRow(row({ requireReview: true }), instance).requireReview).toBe(true);
  });

  it("uses the organization's own values, an empty language list included", () => {
    const defaults = defaultsFromRow(
      row({
        defaultVisibility: "public",
        defaultFolderId: "fld_1",
        captionLanguages: [],
        trashRetentionDays: 7,
        playbackTokenTtlSeconds: 600,
        liveLatency: "low",
        liveRecordingVisibility: "private",
        brandName: "Acme",
      }),
      instance,
    );
    expect(defaults.video).toEqual({ visibility: "public", folderId: "fld_1" });
    expect(defaults.live).toMatchObject({ visibility: "public", folderId: "fld_1", latency: "low" });
    expect(defaults.live.recordingVisibility).toBe("private");
    expect(defaults.ai.captionLanguages).toEqual([]);
    expect(defaults.trashRetentionDays).toBe(7);
    expect(defaults.playbackTokenTtlSeconds).toBe(600);
    expect(defaults.branding).toEqual({ name: "Acme", accentColor: null, logoUrl: null });
  });

  it("caps the DVR default at the instance's current limit", () => {
    const defaults = defaultsFromRow(row({ liveDvrWindowSeconds: 7200 }), { ...instance, liveDvrMaxSeconds: 600 });
    expect(defaults.live.dvrWindowSeconds).toBe(600);
  });
});

describe("orgStages", () => {
  const everything = {
    transcription: true,
    insights: true,
    embeddings: true,
    translation: true,
    autoTranslation: true,
    tags: true,
    extraction: true,
  };
  const ai = defaultsFromRow(row(), instance).ai;
  const none = { tags: false, extraction: null };

  it("runs every stage the providers allow when the organization keeps the defaults", () => {
    expect(orgStages(everything, ai, none)).toEqual(["transcribe", "generate_metadata", "embed", "translate"]);
  });

  it("runs nothing with AI or captions off, or without speech-to-text", () => {
    expect(orgStages(everything, { ...ai, enabled: false }, none)).toEqual([]);
    expect(orgStages(everything, { ...ai, captions: false }, none)).toEqual([]);
    expect(orgStages({ ...everything, transcription: false }, ai, none)).toEqual([]);
  });

  it("skips the LLM stage only when chapters and summary are both off", () => {
    expect(orgStages(everything, { ...ai, chapters: false }, none)).toContain("generate_metadata");
    expect(orgStages(everything, { ...ai, summary: false }, none)).toContain("generate_metadata");
    expect(orgStages(everything, { ...ai, chapters: false, summary: false }, none)).toEqual([
      "transcribe",
      "embed",
      "translate",
    ]);
  });

  it("translates only with translation on, an LLM and at least one language", () => {
    expect(orgStages(everything, { ...ai, translation: false }, none)).not.toContain("translate");
    expect(orgStages(everything, { ...ai, captionLanguages: [] }, none)).not.toContain("translate");
    expect(orgStages({ ...everything, translation: false, insights: false }, ai, none)).toEqual([
      "transcribe",
      "embed",
    ]);
  });

  it("adds tags and the extraction only when the organization turned them on", () => {
    const extraction = { prompt: "Who speaks?", schema: { type: "boolean" as const } };
    expect(orgStages(everything, ai, { tags: true, extraction })).toEqual([
      "transcribe",
      "generate_metadata",
      "generate_tags",
      "extract",
      "embed",
      "translate",
    ]);
    expect(orgStages({ ...everything, tags: false, extraction: false }, ai, { tags: true, extraction })).toEqual(
      orgStages(everything, ai, none),
    );
  });
});
