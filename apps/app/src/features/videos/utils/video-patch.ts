import type { VideoPatch } from "#app/features/videos/api/video-mutations";
import type { VideoDetailsValues } from "#app/features/videos/validator/video-schema";

interface VideoDetailsSource {
  title: string;
  description: string | null;
  visibility: "private" | "public";
}

/** The form's starting values for a video. */
export function detailsFromVideo(video: VideoDetailsSource): VideoDetailsValues {
  return { title: video.title, description: video.description ?? "", visibility: video.visibility };
}

/**
 * Only the fields that changed. An emptied description is sent as `null`;
 * the title is trimmed.
 */
export function buildVideoPatch(video: VideoDetailsSource, values: VideoDetailsValues): VideoPatch {
  const patch: VideoPatch = {};
  const title = values.title.trim();
  if (title !== video.title) patch.title = title;
  const description = values.description.trim();
  if (description !== (video.description ?? "")) patch.description = description === "" ? null : description;
  if (values.visibility !== video.visibility) patch.visibility = values.visibility;
  return patch;
}
