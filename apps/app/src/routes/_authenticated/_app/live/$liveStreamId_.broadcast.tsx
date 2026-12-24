import { createFileRoute } from "@tanstack/react-router";

import { BroadcastPage } from "#app/features/live-streams";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/live/$liveStreamId_/broadcast")({
  head: () => pageHead("Go live"),
  component: BroadcastRoute,
});

function BroadcastRoute() {
  const { liveStreamId } = Route.useParams();
  return <BroadcastPage key={liveStreamId} liveStreamId={liveStreamId} />;
}
