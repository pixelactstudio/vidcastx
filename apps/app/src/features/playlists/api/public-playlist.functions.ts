import type { Treaty } from "@elysiajs/eden";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { publicApi } from "#app/lib/public-api";
import { PLAYLIST_PLAYBACK_ID_PATTERN } from "#app/features/playlists/utils/playlist-order";
import { serverPublicApi } from "#app/lib/public-api.server";

type PublicPlaylistRoute = ReturnType<typeof publicApi.api.v1.playback.playlists>;

/** A public playlist as anyone sees it: its public, ready videos in order. */
export type PublicPlaylist = Treaty.Data<PublicPlaylistRoute["get"]>;
export type PublicPlaylistLoad = { ok: true; playlist: PublicPlaylist } | { ok: false };

const PlaylistInputSchema = z.object({ playbackId: z.string().regex(PLAYLIST_PLAYBACK_ID_PATTERN) });

/** Loads a public playlist on the server, so the page and its preview render without a round trip. */
export const loadPublicPlaylist = createServerFn({ method: "GET" })
  .validator(PlaylistInputSchema)
  .handler(async ({ data }): Promise<PublicPlaylistLoad> => {
    try {
      const response = await serverPublicApi().api.v1.playback.playlists({ playbackId: data.playbackId }).get();
      if (response.data) return { ok: true, playlist: response.data };
      const status: unknown = response.error.status;
      if (status !== 404) console.error(`playlist ${data.playbackId} answered ${String(status)}`);
      return { ok: false };
    } catch (error) {
      console.error(`could not load playlist ${data.playbackId}`, error);
      return { ok: false };
    }
  });
