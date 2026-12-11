import type { VideoPatch } from "#app/features/videos/api/video-mutations";
import type { VideoDetailsValues } from "#app/features/videos/validator/video-schema";
import {
  metadataToText,
  parseMetadataText,
  parseTagsText,
  tagsToText,
  toLocalInputValue,
} from "#app/features/videos/utils/labels";

type AudioDescription = "included" | "not_needed";

interface VideoDetailsSource {
  title: string;
  description: string | null;
  visibility: "private" | "public";
  externalId: string | null;
  passthrough: string | null;
  tags: string[];
  metadata: Record<string, string>;
  audioDescription: AudioDescription | null;
  scheduledAt: Date | null;
}

/** The form's starting values for a video. */
export function detailsFromVideo(video: VideoDetailsSource): VideoDetailsValues {
  return {
    title: video.title,
    description: video.description ?? "",
    visibility: video.visibility,
    externalId: video.externalId ?? "",
    passthrough: video.passthrough ?? "",
    tags: tagsToText(video.tags),
    metadata: metadataToText(video.metadata),
    audioDescription: video.audioDescription ?? "",
    scheduledAt: toLocalInputValue(video.scheduledAt),
  };
}

/** The new value of an optional text field, or undefined when it did not change. Emptied means `null`. */
function changedText(previous: string | null, next: string): string | null | undefined {
  if (next === (previous ?? "")) return undefined;
  return next === "" ? null : next;
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function sameRecord(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/** The labels part of the patch: tags, metadata and audio description that changed. */
function labelChanges(video: VideoDetailsSource, values: VideoDetailsValues): VideoPatch {
  const patch: VideoPatch = {};
  const tags = parseTagsText(values.tags);
  if (tags.ok && !sameList(tags.value, video.tags)) patch.tags = tags.value;
  const metadata = parseMetadataText(values.metadata);
  if (metadata.ok && !sameRecord(metadata.value, video.metadata)) patch.metadata = metadata.value;
  const audioDescription = values.audioDescription === "" ? null : values.audioDescription;
  if (audioDescription !== video.audioDescription) patch.audioDescription = audioDescription;
  return patch;
}

/** The schedule part: a new time, or `null` to clear it. Unchanged when the minute is the same. */
function scheduleChange(video: VideoDetailsSource, values: VideoDetailsValues): VideoPatch {
  if (values.scheduledAt === toLocalInputValue(video.scheduledAt)) return {};
  return { scheduledAt: values.scheduledAt === "" ? null : new Date(values.scheduledAt) };
}

/**
 * Only the fields that changed. An emptied description, external ID or passthrough is sent as `null`; the
 * title, description and external ID are trimmed, the passthrough is kept as typed.
 */
export function buildVideoPatch(video: VideoDetailsSource, values: VideoDetailsValues): VideoPatch {
  const patch: VideoPatch = { ...labelChanges(video, values), ...scheduleChange(video, values) };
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
