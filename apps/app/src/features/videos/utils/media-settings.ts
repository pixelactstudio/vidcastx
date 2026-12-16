import type { MediaSettingsPatch } from "#app/features/videos/api/video-mutations";
import type { VideoDetail } from "#app/features/videos/types";
import type { MediaSettingsValues } from "#app/features/videos/validator/media-schema";

const MP4_SUPPORT = ["none", "capped-1080p", "audio-only"] as const;
const MAX_RESOLUTIONS = [720, 1080, 1440, 2160] as const;
const RESOLUTION_CHOICES = ["720", "1080", "1440", "2160"] as const;

/** The media settings form's values from a video's detail. */
export function mediaSettingsValues(video: VideoDetail): MediaSettingsValues {
  return {
    mp4Support: video.mp4Support ?? "",
    maxResolution: RESOLUTION_CHOICES.find((value) => Number(value) === video.maxResolution) ?? "",
    posterTime: video.posterTime === null ? "" : String(video.posterTime),
  };
}

/** What `PATCH /v1/videos/:id` gets from the form: `""` becomes `null` (the default). */
export function mediaSettingsPatch(values: MediaSettingsValues): MediaSettingsPatch {
  const posterTime = values.posterTime.trim();
  return {
    mp4Support: MP4_SUPPORT.find((value) => value === values.mp4Support) ?? null,
    maxResolution: MAX_RESOLUTIONS.find((height) => String(height) === values.maxResolution) ?? null,
    posterTime: posterTime === "" ? null : Number(posterTime),
  };
}

/** How a download is named in the list. */
export function downloadLabel(name: VideoDetail["staticRenditions"][number]["name"]): string {
  return name === "audio.m4a" ? "Audio (M4A)" : "Video (MP4)";
}
