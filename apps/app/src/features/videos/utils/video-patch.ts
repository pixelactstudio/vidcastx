import type { VideoPatch } from "#app/features/videos/api/video-mutations";
import type { VideoDetailsValues } from "#app/features/videos/validator/video-schema";

interface VideoDetailsSource {
  title: string;
  description: string | null;
  visibility: "private" | "public";
  externalId: string | null;
  passthrough: string | null;
}

/** The form's starting values for a video. */
export function detailsFromVideo(video: VideoDetailsSource): VideoDetailsValues {
  return {
    title: video.title,
    description: video.description ?? "",
    visibility: video.visibility,
    externalId: video.externalId ?? "",
    passthrough: video.passthrough ?? "",
  };
}

/** The new value of an optional text field, or undefined when it did not change. Emptied means `null`. */
function changedText(previous: string | null, next: string): string | null | undefined {
  if (next === (previous ?? "")) return undefined;
  return next === "" ? null : next;
}

/**
 * Only the fields that changed. An emptied description, external ID or passthrough is sent as `null`; the
 * title, description and external ID are trimmed, the passthrough is kept as typed.
 */
export function buildVideoPatch(video: VideoDetailsSource, values: VideoDetailsValues): VideoPatch {
  const patch: VideoPatch = {};
  const title = values.title.trim();
  if (title !== video.title) patch.title = title;
  const description = changedText(video.description, values.description.trim());
  if (description !== undefined) patch.description = description;
  if (values.visibility !== video.visibility) patch.visibility = values.visibility;
  const externalId = changedText(video.externalId, values.externalId.trim());
  if (externalId !== undefined) patch.externalId = externalId;
  const passthrough = changedText(video.passthrough, values.passthrough);
  if (passthrough !== undefined) patch.passthrough = passthrough;
  return patch;
}
