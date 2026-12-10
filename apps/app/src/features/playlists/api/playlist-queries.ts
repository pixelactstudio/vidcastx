import type { Treaty } from "@elysiajs/eden";
import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

const playlists = api.api.v1.playlists;

export type PlaylistSummary = Treaty.Data<(typeof playlists)["get"]>["playlists"][number];
export type PlaylistDetail = Treaty.Data<ReturnType<typeof playlists>["get"]>;
export type PlaylistVideo = PlaylistDetail["videos"][number];
type VideoList = Treaty.Data<typeof api.api.v1.videos.get>;
export type PickableVideo = VideoList["videos"][number];

/** How many of the latest ready videos the "Add videos" dialog offers. */
const PICKER_LIMIT = 100;

/** The organization's playlists; with `videoId`, each says whether it holds that video. */
export function playlistsQueryOptions(orgId: string, videoId?: string) {
  return queryOptions({
    queryKey: [...queryKeys.playlists(orgId), "list", videoId ?? null] as const,
    queryFn: async () => unwrap(await playlists.get({ query: videoId ? { videoId } : {} })).playlists,
  });
}

export function playlistQueryOptions(orgId: string, playlistId: string) {
  return queryOptions({
    queryKey: [...queryKeys.playlists(orgId), playlistId, "detail"] as const,
    queryFn: async () => unwrap(await playlists({ id: playlistId }).get()),
  });
}

/** The latest ready videos, newest first, to add to a playlist. */
export function pickableVideosQueryOptions(orgId: string, enabled: boolean) {
  return queryOptions({
    queryKey: [...queryKeys.playlists(orgId), "pickable"] as const,
    queryFn: async () =>
      unwrap(await api.api.v1.videos.get({ query: { status: "ready", limit: PICKER_LIMIT, page: 1 } })).videos,
    enabled,
  });
}
