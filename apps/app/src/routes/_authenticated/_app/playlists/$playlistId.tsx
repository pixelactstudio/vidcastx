import { createFileRoute } from "@tanstack/react-router";

import { PlaylistPage } from "#app/features/playlists";

export const Route = createFileRoute("/_authenticated/_app/playlists/$playlistId")({
  head: () => ({ meta: [{ title: "Playlist · Vidcastx" }] }),
  component: PlaylistRoute,
});

function PlaylistRoute() {
  const { playlistId } = Route.useParams();
  return <PlaylistPage playlistId={playlistId} />;
}
