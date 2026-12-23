import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { env } from "#app/env";
import { loadPublicPlaylistPage, playlistHead, PublicPlaylistPage } from "#app/features/playlists";

export const Route = createFileRoute("/embed/p/$playbackId")({
  // `v` is the position (from 0) to start at; anything unreadable starts at the first video.
  validateSearch: z.object({ v: z.coerce.number().int().min(0).optional().catch(undefined) }),
  loader: ({ params }) => loadPublicPlaylistPage(params.playbackId),
  head: ({ loaderData }) => playlistHead(loaderData, env.VITE_PRODUCT_NAME, true),
  // Embeds exist to be framed by any site, so say so explicitly for this route only.
  headers: () => ({ "Content-Security-Policy": "frame-ancestors *" }),
  component: PlaylistEmbedRoute,
});

function PlaylistEmbedRoute() {
  const load = Route.useLoaderData();
  const { v } = Route.useSearch();
  return <PublicPlaylistPage load={load} start={v} embed />;
}
