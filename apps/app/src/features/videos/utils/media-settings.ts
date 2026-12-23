import type { MediaSettingsPatch } from "#app/features/videos/api/video-mutations";
import type { VideoDetail } from "#app/features/videos/types";
import type { MediaSettingsValues } from "#app/features/videos/validator/media-schema";
import { formatClock, parseClock } from "#app/lib/clock";

const MP4_SUPPORT = ["none", "capped-1080p", "video-only", "audio-only"] as const;
const MAX_RESOLUTIONS = [720, 1080, 1440, 2160] as const;
const RESOLUTION_CHOICES = ["720", "1080", "1440", "2160"] as const;

/** The media settings form's values from a video's detail. */
export function mediaSettingsValues(video: VideoDetail): MediaSettingsValues {
  return {
    mp4Support: video.mp4Support ?? "",
    maxResolution: RESOLUTION_CHOICES.find((value) => Number(value) === video.maxResolution) ?? "",
    encodingPreset: video.encodingPreset ?? "",
    posterTime: video.posterTime === null ? "" : formatClock(video.posterTime).replace(/\.000$/, ""),
  };
}

/** What `PATCH /v1/videos/:id` gets from the form: only what changed, and `""` becomes `null` (the default). */
export function mediaSettingsPatch(values: MediaSettingsValues, initial: MediaSettingsValues): MediaSettingsPatch {
  const patch: MediaSettingsPatch = {};
  if (values.mp4Support !== initial.mp4Support) {
    patch.mp4Support = MP4_SUPPORT.find((value) => value === values.mp4Support) ?? null;
  }
  if (values.maxResolution !== initial.maxResolution) {
    patch.maxResolution = MAX_RESOLUTIONS.find((height) => String(height) === values.maxResolution) ?? null;
  }
  if (values.encodingPreset !== initial.encodingPreset) {
    patch.encodingPreset = values.encodingPreset === "" ? null : values.encodingPreset;
  }
  if (values.posterTime !== initial.posterTime) patch.posterTime = parseClock(values.posterTime);
  return patch;
}

/** How a download is named in the list. */
export function downloadLabel(name: VideoDetail["staticRenditions"][number]["name"]): string {
  return name === "audio.m4a" ? "Audio (M4A)" : "Video (MP4)";
}
