import type { Treaty } from "@elysiajs/eden";
import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";

import {
  HEALTH_POLL_MS,
  LIST_POLL_MS,
  SESSIONS_POLL_MS,
  STREAM_POLL_MS,
  pollUnlessFailed,
} from "#app/features/live-streams/utils/live-status";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

const liveStreams = api.api.v1["live-streams"];
type LiveStreamItem = ReturnType<typeof liveStreams>;

/** A live stream as the list and the detail return it, with its viewers and latest session: never its key. */
export type LiveStream = Treaty.Data<LiveStreamItem["get"]>;
/** A new stream, or one whose key was just reset: the only times the key is visible. */
export type LiveStreamWithKey = Treaty.Data<(typeof liveStreams)["post"]>;
export type LiveSession = Treaty.Data<LiveStreamItem["sessions"]["get"]>["sessions"][number];

/** How long the dashboard's preview token lives: long enough for a broadcast. */
const PREVIEW_TOKEN_TTL_SECONDS = 4 * 60 * 60;
/** The sessions table shows the latest ones first, and older ones on request up to what the API returns at once. */
export const SESSIONS_PAGE = 20;
export const SESSIONS_MAX = 100;
/** The list shows up to this many streams (the API caps an organization's streams anyway). */
const LIST_LIMIT = 100;

export function liveStreamsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.liveStreams(orgId), "list"] as const,
    queryFn: async () => unwrap(await liveStreams.get({ query: { limit: LIST_LIMIT } })),
    refetchInterval: LIST_POLL_MS,
  });
}

/** What narrows and orders the list of streams; unset fields are left out of the request. */
interface LiveStreamListFilters {
  /** `state`: live first, then reconnecting, connected and the rest. */
  sort?: "newest" | "state";
  /** Only streams with an encoder. */
  live?: boolean;
  status?: LiveStream["status"];
  /** Text in the name. */
  q?: string;
}

const LIVE_PAGE = 25;

/** The organization's streams a page at a time, sorted and filtered by the API. */
export function liveStreamListQueryOptions(orgId: string, filters: LiveStreamListFilters) {
  return infiniteQueryOptions({
    queryKey: [...queryKeys.liveStreams(orgId), "pages", filters] as const,
    queryFn: async ({ pageParam }) =>
      unwrap(
        await liveStreams.get({
          query: { ...filters, limit: LIVE_PAGE, ...(pageParam === null ? {} : { cursor: pageParam }) },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
    refetchInterval: pollUnlessFailed(LIST_POLL_MS),
  });
}

/** This server's limits on stream settings (the longest DVR window); they change only with a restart. */
export function liveLimitsQueryOptions(orgId: string, enabled: boolean) {
  return queryOptions({
    queryKey: [...queryKeys.liveStreams(orgId), "limits"] as const,
    queryFn: async () => unwrap(await liveStreams.limits.get()),
    enabled,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function liveStreamQueryOptions(orgId: string, liveStreamId: string) {
  return queryOptions({
    queryKey: [...queryKeys.liveStreams(orgId), liveStreamId, "detail"] as const,
    queryFn: async () => unwrap(await liveStreams({ id: liveStreamId }).get()),
    // An encoder can connect at any moment: keep the status current.
    refetchInterval: pollUnlessFailed(STREAM_POLL_MS),
  });
}

export function liveSessionsQueryOptions(orgId: string, liveStreamId: string, limit: number = SESSIONS_PAGE) {
  return queryOptions({
    queryKey: [...queryKeys.liveStreams(orgId), liveStreamId, "sessions", limit] as const,
    queryFn: async () => unwrap(await liveStreams({ id: liveStreamId }).sessions.get({ query: { limit } })).sessions,
    // Keep the rows on screen while the longer list loads.
    placeholderData: keepPreviousData,
    refetchInterval: pollUnlessFailed(SESSIONS_POLL_MS),
  });
}

export function liveHealthQueryOptions(orgId: string, liveStreamId: string, enabled: boolean) {
  return queryOptions({
    queryKey: [...queryKeys.liveStreams(orgId), liveStreamId, "health"] as const,
    queryFn: async () => unwrap(await liveStreams({ id: liveStreamId }).health.get()),
    enabled,
    refetchInterval: HEALTH_POLL_MS,
  });
}

/** The bytes of the upload speed test: 1 MB, enough to get past TCP's slow start on a usable connection. */
const SPEED_TEST_BYTES = 1024 * 1024;

/** The browser's upload speed to the API in bits per second, timed over one small file. */
export function uploadSpeedQueryOptions(orgId: string, liveStreamId: string) {
  return queryOptions({
    queryKey: [...queryKeys.liveStreams(orgId), liveStreamId, "upload-speed"] as const,
    queryFn: async () => {
      const file = new File([new Uint8Array(SPEED_TEST_BYTES)], "speed-test.bin");
      const startedAt = performance.now();
      unwrap(await liveStreams({ id: liveStreamId })["upload-test"].post({ file }));
      return (SPEED_TEST_BYTES * 8 * 1000) / Math.max(1, performance.now() - startedAt);
    },
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  });
}

/** A short-lived JWT for previewing a `signed` (private) stream. */
export function livePlaybackTokenQueryOptions(orgId: string, liveStreamId: string, enabled: boolean) {
  return queryOptions({
    queryKey: [...queryKeys.liveStreams(orgId), liveStreamId, "playback-token"] as const,
    queryFn: async () =>
      unwrap(await liveStreams({ id: liveStreamId })["playback-token"].post({ ttlSeconds: PREVIEW_TOKEN_TTL_SECONDS })),
    enabled,
    // Ask again well before the token expires; never reuse one across sessions.
    staleTime: (PREVIEW_TOKEN_TTL_SECONDS * 1000) / 2,
    gcTime: 0,
  });
}
