import { createFileRoute } from "@tanstack/react-router";

import { BroadcastPage } from "#app/features/live-streams";

export const Route = createFileRoute("/_authenticated/_app/live/$liveStreamId_/broadcast")({
  head: () => ({ meta: [{ title: "Go live · VidcastX" }] }),
  component: BroadcastRoute,
});

function BroadcastRoute() {
  const { liveStreamId } = Route.useParams();
  return <BroadcastPage key={liveStreamId} liveStreamId={liveStreamId} />;
}
