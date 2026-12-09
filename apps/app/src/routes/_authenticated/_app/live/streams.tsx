import { createFileRoute } from "@tanstack/react-router";

import { LiveStreamsPage } from "#app/features/live-streams";

export const Route = createFileRoute("/_authenticated/_app/live/streams")({
  head: () => ({ meta: [{ title: "Live streams · VidcastX" }] }),
  component: LiveStreamsPage,
});
