import type { StaticRenditionName } from "@vidcastx/database/schema/media-schema";
import type { EncodingPreset, Mp4Support } from "@vidcastx/database/schema/video-schema";
import type { ClipSource, TranscodeOutputOptions } from "@vidcastx/queue/types";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import type { OrgDefaults } from "../organization-settings/service";
import { resolveOrgDefaults } from "../organization-settings/service";

/** The downloads one `mp4Support` value asks for (MKT-07). */
export function staticRenditionNamesFor(support: Mp4Support): StaticRenditionName[] {
  switch (support) {
    case "none": {
      return [];
    }
    case "capped-1080p": {
      return ["highest.mp4", "audio.m4a"];
    }
    case "video-only": {
      return ["highest.mp4"];
    }
    case "audio-only": {
      return ["audio.m4a"];
    }
  }
}

/** The video's own media settings; null ones follow the organization's. */
export interface VideoMediaSettings {
  mp4Support: Mp4Support | null;
  maxResolution: number | null;
  encodingPreset: EncodingPreset | null;
  posterTime: number | null;
}

/**
 * What one transcode makes beyond the transcoder's defaults: the video's
 * settings, else its organization's. Only what differs from the defaults is
 * set, so a job for a video nobody configured is the same as before.
 */
export function transcodeOutputFor(video: VideoMediaSettings, media: OrgDefaults["media"]): TranscodeOutputOptions {
  const maxHeight = video.maxResolution ?? media.maxResolution;
  const preset = video.encodingPreset ?? media.encodingPreset;
  const downloads = staticRenditionNamesFor(video.mp4Support ?? media.mp4Support);
  return {
    ...(maxHeight === null ? {} : { maxHeight }),
    ...(preset === "standard" ? {} : { preset }),
    ...(media.codecs.length > 0 ? { codecs: media.codecs } : {}),
    ...(downloads.length > 0 ? { staticRenditions: downloads } : {}),
    ...(media.encrypt ? { encrypt: true } : {}),
    ...(video.posterTime === null ? {} : { posterSeconds: video.posterTime }),
  };
}

/** The parts of a transcode job the dispatcher adds for the media pipeline. */
export interface TranscodeJobMedia {
  output?: TranscodeOutputOptions;
  clip?: ClipSource;
}

/** A clip whose parent's source is still stored is cut from it; once cut, the clip's own source is used. */
async function clipSourceOf(clipOfId: string | null, start: number | null, end: number | null) {
  if (clipOfId === null || start === null || end === null) return undefined;
  const [parent] = await db
    .select({ sourceKey: videos.masterAccessUrl, sourceDeletedAt: videos.sourceDeletedAt })
    .from(videos)
    .where(eq(videos.id, clipOfId));
  if (!parent?.sourceKey || parent.sourceDeletedAt) return undefined;
  return { sourceKey: parent.sourceKey, start, end };
}

/** The media options and clip range of one video's transcode job, read when it is dispatched. */
export async function transcodeJobMedia(videoId: string): Promise<TranscodeJobMedia> {
  const [video] = await db
    .select({
      orgId: videos.orgId,
      mp4Support: videos.mp4Support,
      maxResolution: videos.maxResolution,
      encodingPreset: videos.encodingPreset,
      posterTime: videos.posterTime,
      clipOfId: videos.clipOfId,
      clipStart: videos.clipStart,
      clipEnd: videos.clipEnd,
    })
    .from(videos)
    .where(eq(videos.id, videoId));
  if (!video) return {};
  const output = transcodeOutputFor(video, (await resolveOrgDefaults(video.orgId)).media);
  const clip = await clipSourceOf(video.clipOfId, video.clipStart, video.clipEnd);
  return {
    ...(Object.keys(output).length > 0 ? { output } : {}),
    ...(clip === undefined ? {} : { clip }),
  };
}
