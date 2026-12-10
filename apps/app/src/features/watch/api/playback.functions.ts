import type { Treaty } from "@elysiajs/eden";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { PlaybackFailure } from "#app/features/watch/utils/playback-load";
import type { publicApi } from "#app/lib/public-api";
import { failureForStatus, PLAYBACK_ID_PATTERN } from "#app/features/watch/utils/playback-load";
import { serverPublicApi } from "#app/lib/public-api.server";

type PlaybackRoute = ReturnType<typeof publicApi.api.v1.playback>;

/** What a watch or embed page shows: the API's allowlisted playback metadata. */
export type PlaybackInfo = Treaty.Data<PlaybackRoute["get"]>;

export type PlaybackLoad = { ok: true; playback: PlaybackInfo } | { ok: false; failure: PlaybackFailure };

const PlaybackInputSchema = z.object({
  playbackId: z.string().regex(PLAYBACK_ID_PATTERN),
  token: z.string().max(4096).optional(),
});

/**
 * Loads a video's public playback metadata on the server, so the page, its
 * title and its social preview render without a client round trip. Signed
 * videos need the `?token=` from the link. Never throws for an unplayable
 * video: the page shows why.
 */
export const loadPlayback = createServerFn({ method: "GET" })
  .validator(PlaybackInputSchema)
  .handler(async ({ data }): Promise<PlaybackLoad> => {
    try {
      const response = await serverPublicApi.api.v1
        .playback({ playbackId: data.playbackId })
        .get({ query: { token: data.token } });
      if (response.data) return { ok: true, playback: response.data };
      const status: unknown = response.error.status;
      if (status !== 404 && status !== 401 && status !== 403) {
        console.error(`playback metadata for ${data.playbackId} answered ${String(status)}`);
      }
      return { ok: false, failure: failureForStatus(status) };
    } catch (error) {
      console.error(`could not reach the API for the playback of ${data.playbackId}`, error);
      return { ok: false, failure: "unavailable" };
    }
  });

