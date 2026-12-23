import type { Treaty } from "@elysiajs/eden";

import type { api } from "#app/lib/api";

type VideoItem = ReturnType<typeof api.api.v1.videos>;

/** A video as `GET /v1/videos/:id` returns it. */
export type VideoDetail = Treaty.Data<VideoItem["get"]>;
/** Status of an AI run and what it produced. */
export type VideoInsights = Treaty.Data<VideoItem["insights"]["get"]>;
/** One caption track of a video, as `GET /v1/videos/:id/captions` lists it. */
export type CaptionTrack = Treaty.Data<VideoItem["captions"]["get"]>["captions"][number];
/** A signed share link as `GET /v1/videos/:id/share-links` lists it (never its token). */
export type ShareLink = Treaty.Data<VideoItem["share-links"]["get"]>["shareLinks"][number];
/** One of a video's playback IDs, as `GET /v1/videos/:id/playback-ids` lists it. */
export type PlaybackIdItem = Treaty.Data<VideoItem["playback-ids"]["get"]>["playbackIds"][number];
/** One audio track of a video, as `GET /v1/videos/:id/audio-tracks` lists it. */
export type AudioTrack = Treaty.Data<VideoItem["audio-tracks"]["get"]>["audioTracks"][number];
/** One download of a video, as its detail lists it. */
export type StaticRendition = VideoDetail["staticRenditions"][number];
/** Who may watch a video and where, as `GET /v1/videos/:id/viewer-settings` returns it. */
export type VideoViewerSettings = Treaty.Data<VideoItem["viewer-settings"]["get"]>;
/** What `PATCH /v1/videos/:id/viewer-settings` takes. */
export type VideoViewerSettingsPatch = NonNullable<Parameters<VideoItem["viewer-settings"]["patch"]>[0]>;
/** One call to action of a video. */
export type VideoCallToAction = VideoViewerSettings["callsToAction"][number];
/** A signed link right after it was made: the only moment its token is known. */
export interface MintedLink {
  token: string;
  playbackId: string;
  expiresAt: Date | string;
}
