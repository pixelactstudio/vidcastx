import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { loadPublicPlaylistPage, playlistHead, PublicPlaylistPage } from "#app/features/playlists";

export const Route = createFileRoute("/p/$playbackId")({
  // `v` is the position (from 0) to start at; anything unreadable starts at the first video.
  validateSearch: z.object({ v: z.coerce.number().int().min(0).optional().catch(undefined) }),
  loader: ({ params }) => loadPublicPlaylistPage(params.playbackId),
  head: ({ loaderData }) => playlistHead(loaderData),
  component: PlaylistRoute,
});

function PlaylistRoute() {
  const load = Route.useLoaderData();
  const { v } = Route.useSearch();
  return <PublicPlaylistPage load={load} start={v} />;
}
