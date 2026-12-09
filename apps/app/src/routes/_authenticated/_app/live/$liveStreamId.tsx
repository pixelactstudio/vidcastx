import { createFileRoute } from "@tanstack/react-router";

import { LiveStreamPage } from "#app/features/live-streams";

export const Route = createFileRoute("/_authenticated/_app/live/$liveStreamId")({
  head: () => ({ meta: [{ title: "Live stream · VidcastX" }] }),
  component: LiveStreamRoute,
});

function LiveStreamRoute() {
  const { liveStreamId } = Route.useParams();
  return <LiveStreamPage key={liveStreamId} liveStreamId={liveStreamId} />;
}
