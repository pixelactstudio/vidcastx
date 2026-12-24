import { createFileRoute } from "@tanstack/react-router";

import { PlaylistsPage } from "#app/features/playlists";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/playlists/")({
  head: () => pageHead("Playlists"),
  component: PlaylistsPage,
});
