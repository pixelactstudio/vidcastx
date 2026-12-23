import { createFileRoute } from "@tanstack/react-router";

import { PlaylistPage } from "#app/features/playlists";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/playlists/$playlistId")({
  head: () => pageHead("Playlist"),
  component: PlaylistRoute,
});

function PlaylistRoute() {
  const { playlistId } = Route.useParams();
  return <PlaylistPage playlistId={playlistId} />;
}
