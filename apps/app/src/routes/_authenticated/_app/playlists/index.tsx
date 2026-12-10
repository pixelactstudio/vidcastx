import { createFileRoute } from "@tanstack/react-router";

import { PlaylistsPage } from "#app/features/playlists";

export const Route = createFileRoute("/_authenticated/_app/playlists/")({
  head: () => ({ meta: [{ title: "Playlists · Vidcastx" }] }),
  component: PlaylistsPage,
});
