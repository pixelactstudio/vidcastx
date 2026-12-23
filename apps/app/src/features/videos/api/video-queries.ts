import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { pollWhileProcessing, STATUS_POLL_INTERVAL_MS } from "#app/features/videos/utils/video-status";
import { api } from "#app/lib/api";
import { ApiError, unwrap } from "#app/lib/api-error";
import { publicApi } from "#app/lib/public-api";
import { queryKeys } from "#app/lib/query-keys";
import { parseStoryboard } from "#app/lib/storyboard";

/** How long to ask a playback token to live: long enough for a viewing session. */
const PLAYBACK_TOKEN_TTL_SECONDS = 4 * 60 * 60;

const AI_POLL_INTERVAL_MS = 4000;

export function videoQueryOptions(orgId: string, videoId: string) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "detail"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).get()),
    // A video that is not there will not be there on the next try either.
    retry: (failures, error) => failures < 3 && !(error instanceof ApiError && error.status === 404),
    refetchInterval: (query) => {
      const status: VideoStatus | undefined = query.state.data?.status;
      // A replacement on its way (MKT-44) swaps in when it is ready, so keep asking meanwhile.
      const replacement: VideoStatus | undefined = query.state.data?.replacement?.status;
      return pollWhileProcessing([status, replacement].filter((value): value is VideoStatus => value !== undefined));
    },
  });
}

export function insightsQueryOptions(orgId: string, videoId: string) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "insights"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).insights.get()),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "pending" || status === "processing" ? AI_POLL_INTERVAL_MS : false;
    },
  });
}

export function transcriptQueryOptions(orgId: string, videoId: string, enabled: boolean) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "transcript"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).transcript.get()),
    enabled,
    retry: false,
  });
}

/** A short-lived JWT for playing a `signed` (private) video. */
export function playbackTokenQueryOptions(orgId: string, videoId: string, enabled: boolean) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "playback-token"] as const,
    queryFn: async () =>
      unwrap(
        await api.api.v1.videos({ id: videoId })["playback-token"].post({ ttlSeconds: PLAYBACK_TOKEN_TTL_SECONDS }),
      ),
    enabled,
    // Ask again well before the token expires; never reuse one across sessions.
    staleTime: (PLAYBACK_TOKEN_TTL_SECONDS * 1000) / 2,
    // Renew on a timer, not on every return to the tab. The player keeps its place when the
    // token changes, so a renewal never interrupts the video.
    refetchInterval: (PLAYBACK_TOKEN_TTL_SECONDS * 1000) / 2,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
}

/** How long preview frames are reused: well inside the lifetime of their presigned addresses. */
const STORYBOARD_STALE_MS = 10 * 60 * 1000;

/** The preview frames of a ready video; a signed one needs a playback token. */
export function storyboardQueryOptions(
  orgId: string,
  video: { id: string; playbackId: string },
  token: string | undefined,
  enabled: boolean,
) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), video.id, "storyboard"] as const,
    queryFn: async () => {
      const playback = publicApi.api.v1.playback({ playbackId: video.playbackId });
      const response = await playback["storyboard.vtt"].get({ query: token ? { token } : {} });
      // Videos transcoded before storyboards existed have none: nothing to preview, not a failure.
      return response.error?.status === 404 ? [] : parseStoryboard(unwrap(response));
    },
    enabled,
    retry: false,
    staleTime: STORYBOARD_STALE_MS,
    refetchOnWindowFocus: false,
  });
}

/** What the transcoder said about the video's last run, newest last; refreshed while it runs. */
export function transcodeLogQueryOptions(orgId: string, videoId: string, running: boolean) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "transcode-log"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId })["transcode-log"].get()).lines,
    refetchInterval: running ? STATUS_POLL_INTERVAL_MS : false,
  });
}

/** Filters of `GET /v1/videos` the UI uses; unset ones are left out of the request. */
export interface VideoListFilters {
  page: number;
  limit: number;
  status?: VideoStatus | undefined;
  createdAfter?: string | undefined;
  createdBefore?: string | undefined;
  /** Text in the title, external ID or a tag, or a video ID. */
  q?: string | undefined;
  /** Text in the title alone. */
  title?: string | undefined;
  /** Exactly this external ID. */
  externalId?: string | undefined;
  folderId?: string | undefined;
  type?: "on-demand" | "live" | undefined;
  tag?: string | undefined;
  captions?: "none" | "auto" | "reviewed" | undefined;
  accessibility?: "complete" | "incomplete" | undefined;
  audioDescription?: "not_stated" | "not_needed" | "included" | undefined;
  review?: "pending" | "approved" | "changes_requested" | undefined;
}

function listQuery(filters: VideoListFilters) {
  return {
    page: filters.page,
    limit: filters.limit,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.createdAfter ? { createdAfter: filters.createdAfter } : {}),
    ...(filters.createdBefore ? { createdBefore: filters.createdBefore } : {}),
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.title ? { title: filters.title } : {}),
    ...(filters.externalId ? { externalId: filters.externalId } : {}),
    ...(filters.folderId ? { folderId: filters.folderId } : {}),
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.tag ? { tag: filters.tag } : {}),
    ...(filters.captions ? { captions: filters.captions } : {}),
    ...(filters.accessibility ? { accessibility: filters.accessibility } : {}),
    ...(filters.audioDescription ? { audioDescription: filters.audioDescription } : {}),
    ...(filters.review ? { review: filters.review } : {}),
  };
}

/** The tags in use across the organization, most used first. */
export function videoTagsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.library(orgId), "tags"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos.tags.get()).tags,
  });
}

/** One page of the organization's videos, newest first, across every folder. */
export function videoListQueryOptions(orgId: string, filters: VideoListFilters) {
  return queryOptions({
    // Under the library key, so every change to videos (upload, move, trash) refreshes it.
    queryKey: [...queryKeys.library(orgId), "videos", filters] as const,
    queryFn: async () => unwrap(await api.api.v1.videos.get({ query: listQuery(filters) })),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => pollWhileProcessing(query.state.data?.videos.map((video) => video.status)),
  });
}

/** How many videos the organization has, optionally only those in one status. */
export function videoCountQueryOptions(orgId: string, status?: VideoStatus) {
  return queryOptions({
    queryKey: [...queryKeys.library(orgId), "count", status ?? "all"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos.get({ query: listQuery({ page: 1, limit: 1, status }) })).total,
  });
}

export function trashQueryOptions(orgId: string, page: number, limit: number) {
  return queryOptions({
    queryKey: [...queryKeys.library(orgId), "trash", { page, limit }] as const,
    queryFn: async () => unwrap(await api.api.v1.videos.get({ query: { trashed: true, page, limit } })),
  });
}

/** Who may watch the video and where, and its calls to action. */
export function viewerSettingsQueryOptions(orgId: string, videoId: string) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "viewer-settings"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId })["viewer-settings"].get()),
  });
}

/** `poll` refreshes the list while translations are running, so each new track shows up. */
export function captionsQueryOptions(orgId: string, videoId: string, poll = false) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "captions"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).captions.get()),
    refetchInterval: poll ? AI_POLL_INTERVAL_MS : false,
  });
}

/** A caption track's cues, for the editor. */
export function captionCuesQueryOptions(orgId: string, videoId: string, language: string) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "captions", language, "cues"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).captions({ language }).cues.get()),
    // The editor owns the cues while it is open; never refetch under the person typing.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });
}

/** A video's review status and history. */
export function reviewQueryOptions(orgId: string, videoId: string) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "review"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).review.get()),
  });
}

/** The video's signed share links that have not expired, newest first. */
export function shareLinksQueryOptions(orgId: string, videoId: string, enabled = true) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "share-links"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId })["share-links"].get()).shareLinks,
    enabled,
  });
}

/** The video's own playback ID first, then its extra ones. */
export function playbackIdsQueryOptions(orgId: string, videoId: string) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "playback-ids"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId })["playback-ids"].get()).playbackIds,
  });
}

const AUDIO_TRACK_POLL_INTERVAL_MS = 4000;

/** The audio tracks of a video: the uploaded file's, then the added ones (TX-30, MKT-09). */
export function audioTracksQueryOptions(orgId: string, videoId: string) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "audio-tracks"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId })["audio-tracks"].get()).audioTracks,
    refetchInterval: (query) =>
      query.state.data?.some((track) => track.status === "preparing") ? AUDIO_TRACK_POLL_INTERVAL_MS : false,
  });
}
