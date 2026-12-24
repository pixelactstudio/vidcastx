import type { Treaty } from "@elysiajs/eden";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { MemberCheck, PlaybackFailure } from "#app/features/watch/utils/playback-load";
import type { publicApi } from "#app/lib/public-api";
import { fetchMemberToken, fetchPlayback, fetchSettings } from "#app/features/watch/api/playback-fetch.server";
import { gatedFailure, PLAYBACK_ID_PATTERN } from "#app/features/watch/utils/playback-load";

type PlaybackRoute = ReturnType<typeof publicApi.api.v1.playback>;

/** What a watch or embed page shows: the API's allowlisted playback metadata. */
export type PlaybackInfo = Treaty.Data<PlaybackRoute["get"]>;

/** How a video's pages behave: who may watch, whether each page exists, the embed's sites, branding. */
export type PlaybackPageSettings = Treaty.Data<PlaybackRoute["page"]["get"]>;

export type PlaybackLoad = { ok: true; playback: PlaybackInfo } | { ok: false; failure: PlaybackFailure };

/** Everything the watch and embed pages render from. */
export interface ViewerPage {
  playbackId: string;
  load: PlaybackLoad;
  /** Null when the settings could not be read: the page then behaves as before they existed. */
  settings: PlaybackPageSettings | null;
  /** The token the player uses: the link's, or one minted for a signed-in member. */
  token: string | undefined;
}

const PlaybackInputSchema = z.object({
  playbackId: z.string().regex(PLAYBACK_ID_PATTERN),
  token: z.string().max(4096).optional(),
});

const SettingsInputSchema = z.object({ playbackId: z.string().regex(PLAYBACK_ID_PATTERN) });

/**
 * Loads a video's public playback metadata on the server, so the page, its
 * title and its social preview render without a client round trip. Signed
 * videos need the `?token=` from the link. Never throws for an unplayable
 * video: the page shows why.
 */
export const loadPlayback = createServerFn({ method: "GET" })
  .validator(PlaybackInputSchema)
  .handler(({ data }): Promise<PlaybackLoad> => fetchPlayback(data.playbackId, data.token));

/** A video's page settings (oEmbed asks whether the watch page and embed exist). Null when unknown. */
export const loadPlaybackSettings = createServerFn({ method: "GET" })
  .validator(SettingsInputSchema)
  .handler(({ data }): Promise<PlaybackPageSettings | null | "missing"> => fetchSettings(data.playbackId));

/**
 * What a watch or embed page renders: the page settings, then the metadata with the link's token,
 * or with a token minted for a signed-in member of a members-only video's organization. A private
 * video that turns the viewer away says how to get in (password, sign in) when there is a way.
 */
export const loadViewerPage = createServerFn({ method: "GET" })
  .validator(PlaybackInputSchema)
  .handler(async ({ data }): Promise<ViewerPage> => {
    const { playbackId } = data;
    let token = data.token;
    const found = await fetchSettings(playbackId);
    // A private video still being processed has no page settings to give; its metadata says so.
    const settings = found === "missing" ? null : found;

    let member: MemberCheck | undefined;
    if (!token && settings?.access === "members") {
      const minted = await fetchMemberToken(playbackId);
      if (minted && "token" in minted) token = minted.token;
      else if (minted) member = minted.check;
    }

    const load = await fetchPlayback(playbackId, token);
    if (load.ok) return { playbackId, load, settings, token };
    const failure = gatedFailure(load.failure, settings?.access, member);
    return { playbackId, load: { ok: false, failure }, settings, token };
  });
