import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { env } from "#app/env";
import { loadPublicPlaylistPage, playlistHead, PublicPlaylistPage } from "#app/features/playlists";
import { themeColorMeta } from "#app/lib/viewer-theme";

export const Route = createFileRoute("/p/$playbackId")({
  // `v` is the position (from 0) to start at; anything unreadable starts at the first video.
  validateSearch: z.object({ v: z.coerce.number().int().min(0).optional().catch(undefined) }),
  loader: ({ params }) => loadPublicPlaylistPage(params.playbackId),
  head: ({ loaderData }) => {
    const { meta } = playlistHead(loaderData, env.VITE_PRODUCT_NAME);
    return { meta: [...meta, themeColorMeta(loaderData?.ok ? loaderData.playlist.branding.accentColor : null)] };
  },
  component: PlaylistRoute,
});

function PlaylistRoute() {
  const load = Route.useLoaderData();
  const { v } = Route.useSearch();
  return <PublicPlaylistPage load={load} start={v} />;
}
