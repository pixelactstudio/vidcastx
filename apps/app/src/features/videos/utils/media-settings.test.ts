import { describe, expect, it } from "vitest";

import { AudioTrackUploadSchema, ClipSchema, MediaSettingsSchema } from "#app/features/videos/validator/media-schema";
import { videoDetail } from "#app/test/fixtures";

import { downloadLabel, mediaSettingsPatch, mediaSettingsValues } from "./media-settings";

describe("media settings", () => {
  it("reads a video that follows every default as empty choices, and saves nothing", () => {
    const values = mediaSettingsValues(videoDetail());
    expect(values).toEqual({ mp4Support: "", maxResolution: "", encodingPreset: "", posterTime: "" });
    expect(mediaSettingsPatch(values, values)).toEqual({});
  });

  it("sends only what changed, and a choice taken back as null", () => {
    const video = videoDetail({
      mp4Support: "capped-1080p",
      maxResolution: 1440,
      encodingPreset: "high",
      posterTime: 14,
    });
    const initial = mediaSettingsValues(video);
    expect(initial).toEqual({
      mp4Support: "capped-1080p",
      maxResolution: "1440",
      encodingPreset: "high",
      posterTime: "0:14",
    });
    expect(mediaSettingsPatch({ ...initial, mp4Support: "", posterTime: "1:02.5" }, initial)).toEqual({
      mp4Support: null,
      posterTime: 62.5,
    });
    expect(mediaSettingsPatch({ ...initial, maxResolution: "720", posterTime: "" }, initial)).toEqual({
      maxResolution: 720,
      posterTime: null,
    });
  });

  it("shows a resolution the form has no choice for as the default", () => {
    expect(mediaSettingsValues(videoDetail({ maxResolution: 480 })).maxResolution).toBe("");
  });

  it("accepts a time or nothing as the poster time", () => {
    const values = mediaSettingsValues(videoDetail());
    expect(MediaSettingsSchema.safeParse({ ...values, posterTime: "0:12.5" }).success).toBe(true);
    expect(MediaSettingsSchema.safeParse({ ...values, posterTime: "" }).success).toBe(true);
    expect(MediaSettingsSchema.safeParse({ ...values, posterTime: "soon" }).success).toBe(false);
  });

  it("names the downloads", () => {
    expect(downloadLabel("audio.m4a")).toBe("Audio (M4A)");
    expect(downloadLabel("highest.mp4")).toBe("Video (MP4)");
  });
});

describe("clip and audio track forms", () => {
  it("wants a clip of at least a second", () => {
    expect(ClipSchema.safeParse({ clipStart: 10, clipEnd: 11, clipTitle: "" }).success).toBe(true);
    expect(ClipSchema.safeParse({ clipStart: 10, clipEnd: 10.5, clipTitle: "" }).success).toBe(false);
  });

  it("takes an empty or well-formed language code", () => {
    const base = { trackName: "", trackRole: "dub" } as const;
    expect(AudioTrackUploadSchema.safeParse({ ...base, trackLanguage: "" }).success).toBe(true);
    expect(AudioTrackUploadSchema.safeParse({ ...base, trackLanguage: "pt-BR" }).success).toBe(true);
    expect(AudioTrackUploadSchema.safeParse({ ...base, trackLanguage: "Spanish" }).success).toBe(false);
  });
});
