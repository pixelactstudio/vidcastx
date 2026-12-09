import { queryOptions } from "@tanstack/react-query";

import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { pollWhileProcessing } from "#app/features/videos/utils/video-status";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** How long to ask a playback token to live: long enough for a viewing session. */
const PLAYBACK_TOKEN_TTL_SECONDS = 4 * 60 * 60;

const AI_POLL_INTERVAL_MS = 4000;

export function videoQueryOptions(orgId: string, videoId: string) {
  return queryOptions({
    queryKey: [...queryKeys.videos(orgId), videoId, "detail"] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).get()),
    refetchInterval: (query) => {
      const status: VideoStatus | undefined = query.state.data?.status;
      return pollWhileProcessing(status ? [status] : undefined);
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
    gcTime: 0,
  });
}

export function trashQueryOptions(orgId: string, page: number, limit: number) {
  return queryOptions({
    queryKey: [...queryKeys.library(orgId), "trash", { page, limit }] as const,
    queryFn: async () => unwrap(await api.api.v1.videos.get({ query: { trashed: true, page, limit } })),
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
