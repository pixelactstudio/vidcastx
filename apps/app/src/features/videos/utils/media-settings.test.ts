import { describe, expect, it } from "vitest";

import { AudioTrackUploadSchema, ClipSchema, MediaSettingsSchema } from "#app/features/videos/validator/media-schema";
import { videoDetail } from "#app/test/fixtures";

import { downloadLabel, mediaSettingsPatch, mediaSettingsValues } from "./media-settings";

describe("media settings", () => {
  it("reads a video that follows every default as empty choices", () => {
    expect(mediaSettingsValues(videoDetail())).toEqual({ mp4Support: "", maxResolution: "", posterTime: "" });
    expect(mediaSettingsPatch(mediaSettingsValues(videoDetail()))).toEqual({
      mp4Support: null,
      maxResolution: null,
      posterTime: null,
    });
  });

  it("round-trips a video's own choices", () => {
    const video = videoDetail({ mp4Support: "capped-1080p", maxResolution: 1440, posterTime: 7.5 });
    expect(mediaSettingsValues(video)).toEqual({
      mp4Support: "capped-1080p",
      maxResolution: "1440",
      posterTime: "7.5",
    });
    expect(mediaSettingsPatch(mediaSettingsValues(video))).toEqual({
      mp4Support: "capped-1080p",
      maxResolution: 1440,
      posterTime: 7.5,
    });
  });

  it("shows a resolution the form has no choice for as the default", () => {
    expect(mediaSettingsValues(videoDetail({ maxResolution: 480 })).maxResolution).toBe("");
  });

  it("accepts seconds or nothing as the poster time", () => {
    const base = { mp4Support: "", maxResolution: "" } as const;
    expect(MediaSettingsSchema.safeParse({ ...base, posterTime: "12.5" }).success).toBe(true);
    expect(MediaSettingsSchema.safeParse({ ...base, posterTime: "" }).success).toBe(true);
    expect(MediaSettingsSchema.safeParse({ ...base, posterTime: "-1" }).success).toBe(false);
  });

  it("names the downloads", () => {
    expect(downloadLabel("audio.m4a")).toBe("Audio (M4A)");
    expect(downloadLabel("highest.mp4")).toBe("Video (MP4)");
  });
});

describe("clip and audio track forms", () => {
  it("wants a clip of at least a second", () => {
    expect(ClipSchema.safeParse({ clipStart: "10", clipEnd: "11", clipTitle: "" }).success).toBe(true);
    expect(ClipSchema.safeParse({ clipStart: "10", clipEnd: "10.5", clipTitle: "" }).success).toBe(false);
    expect(ClipSchema.safeParse({ clipStart: "", clipEnd: "10", clipTitle: "" }).success).toBe(false);
  });

  it("takes an empty or well-formed language code", () => {
    const base = { trackName: "", trackRole: "dub" } as const;
    expect(AudioTrackUploadSchema.safeParse({ ...base, trackLanguage: "" }).success).toBe(true);
    expect(AudioTrackUploadSchema.safeParse({ ...base, trackLanguage: "pt-BR" }).success).toBe(true);
    expect(AudioTrackUploadSchema.safeParse({ ...base, trackLanguage: "Spanish" }).success).toBe(false);
  });
});
